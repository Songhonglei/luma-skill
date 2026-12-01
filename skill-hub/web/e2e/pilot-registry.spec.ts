import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type APIResponse, type Page } from '@playwright/test'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { fileURLToPath } from 'node:url'
import type { SitePresentationResponse } from '../src/api/site-presentation'
import { setEnglishLocale } from './helpers/auth-fixtures'
import { csrfHeaders } from './helpers/csrf'
import { createFreshSession, loginWithCredentials, type TestCredentials } from './helpers/session'
import { E2eTestDataBuilder, type SeededSkill } from './helpers/test-data-builder'

type Envelope<T> = { code: number; data: T }

async function data<T>(response: Pick<APIResponse, 'ok' | 'status' | 'json'>): Promise<T> {
  expect(response.ok(), `HTTP ${response.status()}`).toBeTruthy()
  const result = await response.json() as Envelope<T>
  expect(result.code).toBe(0)
  return result.data
}

function digest(payload: Buffer) {
  return createHash('sha256').update(payload).digest('hex')
}

const fixtureEnv = process.env.PLAYWRIGHT_PILOT_ENV_FILE
const fixtureUsername = process.env.PLAYWRIGHT_PILOT_ADMIN_USERNAME
const fixturePassword = process.env.PLAYWRIGHT_PILOT_ADMIN_PASSWORD
const inventoryPath = process.env.PLAYWRIGHT_PILOT_INVENTORY
const restoreCheck = process.env.PLAYWRIGHT_PILOT_VERIFY_ONLY === '1'
test.skip(!(fixtureEnv || (fixtureUsername && fixturePassword)) || !process.env.PLAYWRIGHT_BASE_URL,
  'Requires a dedicated pilot environment')

function pilotAdmin() {
  if (fixtureUsername && fixturePassword) return { username: fixtureUsername, password: fixturePassword }
  const env = readFileSync(fixtureEnv!, 'utf8')
  const username = env.match(/^BOOTSTRAP_ADMIN_USERNAME=(.+)$/m)?.[1]
  const password = env.match(/^BOOTSTRAP_ADMIN_PASSWORD=(.+)$/m)?.[1]
  if (!username || !password) throw new Error('Missing pilot administrator configuration')
  return { username, password }
}

async function openManagement(page: Page, coordinate: string) {
  await page.goto(`/space/${coordinate}`)
  await page.getByRole('button', { name: 'Manage skill', exact: true }).click()
  return page.getByRole('dialog', { name: 'Manage skill', exact: true })
}

interface RecordedPilot {
  coordinate: string
  skillId: number
  versions: Array<{ version: string; sha256: string; reviewId: number }>
  revocationId: number
  author: TestCredentials
  outsider: TestCredentials
}

test('publishes, scans, approves, downloads and revokes global publication', async ({ browser, page }, testInfo) => {
  test.skip(restoreCheck, 'Readback mode')
  const adminContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const outsider = await outsiderContext.newPage()
  const adminBuilder = new E2eTestDataBuilder(admin, testInfo)
  const authorBuilder = new E2eTestDataBuilder(page, testInfo)

  try {
    await setEnglishLocale(page)
    await loginWithCredentials(admin, pilotAdmin())
    const authorCredentials = await createFreshSession(page, testInfo)
    const outsiderCredentials = await createFreshSession(outsider, testInfo)
    await adminBuilder.init()
    const team = await adminBuilder.createNamespace('pilot-registry')
    const author = await data<{ userId: string }>(await page.request.get('/api/v1/auth/me'))
    await adminBuilder.addNamespaceMember(team.slug, author.userId, 'ADMIN')
    const slug = team.slug
    const coordinate = `${team.slug}/${slug}`
    const records: RecordedPilot['versions'] = []
    let skillId = 0

    for (const version of ['1.0.0', '1.0.1']) {
      const packagePath = authorBuilder.createSkillPackageFile({
        name: slug,
        version,
        description: 'Review a fictional release checklist.',
        readmeBody: `# Pilot checklist\n\nVersion ${version}\n`,
      })
      const search = new URLSearchParams({ namespace: team.slug, visibility: 'NAMESPACE_ONLY' })
      if (version !== '1.0.0') search.set('updateSkill', slug)
      await page.goto(`/dashboard/publish?${search}`)
      await page.locator('input[type="file"][accept*=".zip"]').setInputFiles(packagePath)
      await expect(page.locator('#skill-short-description')).toBeVisible()
      await page.locator('#skill-short-description').fill('Review a fictional release checklist.')
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText(`@${coordinate}@${version}`)
      const responsePromise = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/publish'))
      await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
      const uploaded = await data<SeededSkill>(await responsePromise)
      expect(uploaded.version).toBe(version)
      skillId = uploaded.skillId

      const reviewId = await adminBuilder.waitForPendingReview(team.slug, slug, version)
      const task = await data<{ skillVersionId: number }>(await admin.request.get(`/api/web/reviews/${reviewId}`))
      const download = `/api/v1/skills/${coordinate}/versions/${version}/download`
      expect([400, 403, 404]).toContain((await page.request.get(download)).status())
      expect([403, 404]).toContain((await outsider.request.post(`/api/web/reviews/${reviewId}/approve`, {
        headers: await csrfHeaders(outsider),
        data: {},
      })).status())
      await expect.poll(async () => {
        const audits = await data<Array<{ verdict: string }>>(await admin.request.get(
          `/api/v1/skills/${skillId}/versions/${task.skillVersionId}/security-audit`,
        ))
        return audits.some(audit => audit.verdict === 'SAFE')
      }, { timeout: 90_000 }).toBe(true)
      await adminBuilder.approveReview(reviewId)
      await adminBuilder.waitForVersionStatus(team.slug, slug, version, 'PUBLISHED')
      const downloaded = await page.request.get(download)
      expect(downloaded.ok()).toBe(true)
      const payload = await downloaded.body()
      const downloadedPath = testInfo.outputPath(`skill-${version}.zip`)
      mkdirSync(testInfo.outputDir, { recursive: true })
      writeFileSync(downloadedPath, payload)
      for (const file of ['README.md', 'SKILL.md']) {
        expect(execFileSync('unzip', ['-p', downloadedPath, file])).toEqual(execFileSync('unzip', ['-p', packagePath, file]))
      }
      expect((await outsider.request.get(download)).status()).toBe(403)
      records.push({ version, reviewId, sha256: digest(payload) })
    }

    const historicalUrl = `/space/${coordinate}?version=1.0.0`
    await setEnglishLocale(outsider)
    await outsiderContext.grantPermissions(['clipboard-read', 'clipboard-write'])
    await outsider.goto(historicalUrl)
    await expect(outsider.getByRole('heading', { name: 'Access Denied', exact: false })).toBeVisible()
    await expect(outsider.getByRole('link', { name: 'Contact support' })).toHaveCount(0)
    await outsider.getByRole('button', { name: 'Copy access request' }).click()
    await expect.poll(() => outsider.evaluate(() => navigator.clipboard.readText())).toContain(historicalUrl)

    const presentationEndpoint = '/api/v1/admin/system-config/presentation'
    const presentation = await data<SitePresentationResponse>(await admin.request.get(presentationEndpoint))
    const supportUrl = 'https://support.example.test/requests'
    const updatedPresentation = await data<SitePresentationResponse>(await admin.request.put(presentationEndpoint, {
      headers: await csrfHeaders(admin),
      data: { ...presentation, settings: { ...presentation.settings, links: { ...presentation.settings.links, accessSupport: supportUrl } } },
    }))
    try {
      await outsider.reload()
      await expect(outsider.getByRole('link', { name: 'Contact support' })).toHaveAttribute('href', supportUrl)
      await expect(outsider.getByRole('button', { name: 'Copy access request' })).toBeVisible()
    } finally {
      await data(await admin.request.put(presentationEndpoint, {
        headers: await csrfHeaders(admin), data: { version: updatedPresentation.version, settings: presentation.settings },
      }))
    }

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(historicalUrl)
    await page.getByRole('button', { name: 'Copy Agent install prompt' }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`@${coordinate} version 1.0.0`)
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Copy CLI install command' }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`skillhub install @${coordinate} --version 1.0.0`)

    const reviewTexts = Array.from({ length: 6 }, (_, index) => `Pilot review ${index + 1}`)
    for (const reviewText of reviewTexts) {
      const reviewerContext = await browser.newContext()
      try {
        const reviewer = await reviewerContext.newPage()
        await createFreshSession(reviewer, testInfo)
        const identity = await data<{ userId: string }>(await reviewer.request.get('/api/v1/auth/me'))
        await adminBuilder.addNamespaceMember(team.slug, identity.userId, 'MEMBER')
        await data(await reviewer.request.put(`/api/web/skills/${skillId}/reviews/me`, {
          headers: await csrfHeaders(reviewer), data: { score: 5, reviewText },
        }))
      } finally {
        await reviewerContext.close()
      }
    }
    await page.goto(`/space/${coordinate}`)
    const reviewRows = page.getByText(/^Pilot review [1-6]$/)
    await expect(reviewRows).toHaveCount(5)
    const more = page.getByRole('button', { name: 'View more', exact: true })
    const expandedReviewRequest = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.pathname.endsWith(`/skills/${skillId}/reviews`) && Number(url.searchParams.get('size')) > 5
    })
    await more.click()
    expect((await expandedReviewRequest).ok()).toBe(true)
    await expect(reviewRows).toHaveCount(6)
    await expect(more).toHaveCount(0)

    let management = await openManagement(page, coordinate)
    let toggle = management.getByRole('switch', { name: 'Promote to global', exact: true })
    await expect(toggle).not.toBeChecked()
    await toggle.click()
    const promotionResponse = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/promotions'))
    await page.getByRole('dialog', { name: 'Submit promotion request' }).getByRole('button', { name: 'Confirm', exact: true }).click()
    const promotion = await data<{ id: number }>(await promotionResponse)
    await expect(management.getByText('Enable pending review', { exact: true })).toBeVisible()
    await expect(toggle).not.toBeChecked()
    await data(await admin.request.post(`/api/web/promotions/${promotion.id}/approve`, {
      headers: await csrfHeaders(admin), data: { comment: 'Approve isolated test fixture' },
    }))

    management = await openManagement(page, coordinate)
    toggle = management.getByRole('switch', { name: 'Promote to global', exact: true })
    await expect(toggle).toBeChecked()
    await expect(management.locator('#global-promotion-status')).toContainText('v1.0.1')
    await toggle.click()
    const revokeDialog = page.getByRole('dialog', { name: 'Confirm global revocation' })
    const revocationResponse = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/promotion-revocations'))
    await revokeDialog.getByRole('button', { name: 'Confirm', exact: true }).click()
    const revocation = await data<{ id: number }>(await revocationResponse)
    await expect(management.getByText('Disable pending review', { exact: true })).toBeVisible()
    await expect(toggle).toBeChecked()
    await data(await admin.request.post(`/api/web/promotion-revocations/${revocation.id}/approve`, {
      headers: await csrfHeaders(admin), data: { comment: 'Revoke only this disposable test fixture' },
    }))
    management = await openManagement(page, coordinate)
    await expect(management.getByRole('switch', { name: 'Promote to global', exact: true })).not.toBeChecked()
    await expect(management.getByText('Off', { exact: true })).toBeVisible()
    expect([400, 404]).toContain((await page.request.get(`/api/web/skills/global/${slug}`)).status())
    const retained = await page.request.get(`/api/v1/skills/${coordinate}/versions/1.0.0/download`)
    expect(retained.ok()).toBe(true)
    expect(digest(await retained.body())).toBe(records[0].sha256)

    if (inventoryPath) {
      const inventory: RecordedPilot = {
        coordinate,
        skillId,
        versions: records,
        revocationId: revocation.id,
        author: authorCredentials,
        outsider: outsiderCredentials,
      }
      writeFileSync(inventoryPath, JSON.stringify(inventory), { mode: 0o600, flag: 'wx' })
    }
  } finally {
    await authorBuilder.cleanup()
    // The isolated team and its versions are used by the restore readback.
    await outsiderContext.close()
    await adminContext.close()
  }
})

test('reads back restored accounts, versions, reviews, downloads and access rules', async ({ browser, page }) => {
  test.skip(!restoreCheck || !inventoryPath, 'Requires readback mode and a pilot inventory')
  const inventory = JSON.parse(readFileSync(inventoryPath!, 'utf8')) as RecordedPilot
  const adminContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  try {
    const admin = await adminContext.newPage()
    const outsider = await outsiderContext.newPage()
    await loginWithCredentials(admin, pilotAdmin())
    await loginWithCredentials(page, inventory.author)
    await loginWithCredentials(outsider, inventory.outsider)

    const builder = new E2eTestDataBuilder(page)
    const [namespace, slug] = inventory.coordinate.split('/')
    for (const version of inventory.versions) {
      await builder.waitForVersionStatus(namespace, slug, version.version, 'PUBLISHED')
      const download = `/api/v1/skills/${inventory.coordinate}/versions/${version.version}/download`
      const payload = await page.request.get(download)
      expect(payload.ok()).toBe(true)
      expect(digest(await payload.body())).toBe(version.sha256)
      expect((await outsider.request.get(download)).status()).toBe(403)

      const reviewAudit = await data<{ total: number }>(await admin.request.get('/api/v1/admin/audit-logs', {
        params: { action: 'REVIEW_APPROVE', resourceId: String(version.reviewId) },
      }))
      expect(reviewAudit.total).toBeGreaterThan(0)
    }
    const revocation = await data<{ status: string }>(await admin.request.get(
      `/api/web/promotion-revocations/${inventory.revocationId}`,
    ))
    expect(revocation.status).toBe('APPROVED')
    const reviews = await data<{ total: number }>(await page.request.get(`/api/web/skills/${inventory.skillId}/reviews`))
    expect(reviews.total).toBe(6)
  } finally {
    await outsiderContext.close()
    await adminContext.close()
  }
})

async function submitPilotPackage(page: Page) {
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  const response = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/publish'))
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  return data<SeededSkill>(await response)
}

test('recovers from package validation and reviewer rejection', async ({ browser, page }, testInfo) => {
  test.skip(restoreCheck, 'Readback mode')
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const adminBuilder = new E2eTestDataBuilder(admin, testInfo)
  const authorBuilder = new E2eTestDataBuilder(page, testInfo)
  const title = 'Team checklist review'
  const summary = 'Review fixture checklists before assigning tasks.'
  const rejection = 'Add an example of the checklist output before resubmitting.'

  try {
    await setEnglishLocale(page)
    await loginWithCredentials(admin, pilotAdmin())
    await createFreshSession(page, testInfo)
    const team = await adminBuilder.createNamespace('pilot-rejection')
    const author = await data<{ userId: string }>(await page.request.get('/api/v1/auth/me'))
    await adminBuilder.addNamespaceMember(team.slug, author.userId, 'ADMIN')
    const packagePath = authorBuilder.createSkillPackageFile({ name: team.slug, version: '1.0.0' })
    const revisedPackage = authorBuilder.createSkillPackageFile({
      name: team.slug, version: '1.0.0', readmeBody: '# Example output\n\n- [x] Checklist reviewed.\n',
    })
    const query = new URLSearchParams({ namespace: team.slug, visibility: 'NAMESPACE_ONLY' })
    await page.goto(`/dashboard/publish?${query}`)
    const input = page.locator('input[type="file"][accept*=".zip"]')
    const shortDescription = page.locator('#skill-short-description')
    const displayName = page.locator('#skill-display-name')
    await input.setInputFiles(packagePath)
    await shortDescription.fill(summary)
    await displayName.fill(title)
    const rejectedPreview = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/package-preview'))
    await input.setInputFiles({
      name: 'missing-skill.zip', mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ 'README.md': strToU8('# Missing instructions') })),
    })
    expect((await rejectedPreview).status()).toBe(400)
    await expect(page.getByRole('alert').filter({ hasText: 'SKILL.md is missing from the ZIP root. Add it and select the package again.' })).toBeVisible()
    await input.setInputFiles(packagePath)
    await expect(shortDescription).toHaveValue(summary)
    await expect(displayName).toHaveValue(title)
    const submission = await submitPilotPackage(page)
    const firstReview = await adminBuilder.waitForPendingReview(team.slug, team.slug, '1.0.0')
    await data(await admin.request.post(`/api/web/reviews/${firstReview}/reject`, {
      headers: await csrfHeaders(admin), data: { comment: rejection },
    }))
    await authorBuilder.waitForVersionStatus(team.slug, team.slug, '1.0.0', 'REJECTED')

    await page.goto('/dashboard/review-progress')
    const application = page.getByRole('article').filter({ hasText: `@${team.slug}/${team.slug}` })
    await expect(application).toContainText(rejection)
    await application.getByRole('link', { name: 'Edit and resubmit' }).click()
    await expect(shortDescription).toHaveValue(summary)
    await expect(displayName).toHaveValue(title)
    await input.setInputFiles(revisedPackage)
    await expect(shortDescription).toHaveValue(summary)
    const corrected = await submitPilotPackage(page)
    expect(corrected.skillId).toBe(submission.skillId)
    expect(corrected.version).toBe('1.0.0')
    const review = await adminBuilder.waitForPendingReview(team.slug, team.slug, '1.0.0')
    await adminBuilder.approveReview(review)
    await authorBuilder.waitForVersionStatus(team.slug, team.slug, '1.0.0', 'PUBLISHED')
    const skill = await data<{ visibility: string }>(await page.request.get(`/api/web/skills/${team.slug}/${team.slug}`))
    expect(skill.visibility).toBe('NAMESPACE_ONLY')
    const download = await page.request.get(`/api/v1/skills/${team.slug}/${team.slug}/versions/1.0.0/download`)
    expect(download.ok()).toBe(true)
    expect(strFromU8(unzipSync(await download.body())['README.md'])).toContain('Checklist reviewed.')
  } finally {
    await authorBuilder.cleanup()
    await adminContext.close()
  }
})

test('recovers from a scanner timeout on the same submitted version', async ({ browser, page }, testInfo) => {
  const project = process.env.PLAYWRIGHT_PILOT_TIMEOUT_PROJECT
  const composeEnv = process.env.PLAYWRIGHT_PILOT_COMPOSE_ENV_FILE
  test.skip(!project || !composeEnv, 'Requires the dedicated scanner timeout rehearsal')
  const compose = (...args: string[]) => execFileSync(
    fileURLToPath(new URL('../../scripts/pilot-compose.sh', import.meta.url)),
    [project!, composeEnv!, ...args], { stdio: 'pipe', timeout: 15_000 },
  )
  const signalScanner = (signal: 'STOP' | 'CONT') =>
    compose('kill', '-s', signal, 'skill-scanner')
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const adminBuilder = new E2eTestDataBuilder(admin, testInfo)
  const authorBuilder = new E2eTestDataBuilder(page, testInfo)
  let paused = false

  try {
    await setEnglishLocale(page)
    await loginWithCredentials(admin, pilotAdmin())
    await createFreshSession(page, testInfo)
    const team = await adminBuilder.createNamespace('pilot-scan-timeout')
    const author = await data<{ userId: string }>(await page.request.get('/api/v1/auth/me'))
    await adminBuilder.addNamespaceMember(team.slug, author.userId, 'ADMIN')
    const packagePath = authorBuilder.createSkillPackageFile({ name: team.slug, version: '1.0.0' })
    const query = new URLSearchParams({ namespace: team.slug, visibility: 'NAMESPACE_ONLY' })
    await page.goto(`/dashboard/publish?${query}`)
    await page.locator('input[type="file"][accept*=".zip"]').setInputFiles(packagePath)
    await page.locator('#skill-short-description').fill('Verify a fictional checklist before publication.')

    signalScanner('STOP')
    paused = true
    const submission = await submitPilotPackage(page)
    const failedId = await authorBuilder.waitForVersionStatus(team.slug, team.slug, '1.0.0', 'SCAN_FAILED')
    await page.goto(`/space/${team.slug}/${team.slug}`)
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Security', exact: true }).click()
    const reason = page.getByRole('dialog').getByText(/Security scanner did not recover before the configured timeout/)
    await expect(reason).toBeVisible()
    await page.keyboard.press('Escape')

    signalScanner('CONT')
    paused = false
    await expect.poll(() => {
      try {
        compose('exec', '-T', 'server', 'curl', '-fsS', '--max-time', '2', 'http://skill-scanner:8000/health')
        return true
      } catch {
        return false
      }
    }, { message: 'The server can reach the scanner after it resumes', timeout: 30_000 }).toBe(true)
    const management = await openManagement(page, `${team.slug}/${team.slug}`)
    const retry = page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().includes(`/skills/${submission.skillId}/versions/${failedId}/security-audit/retry`))
    await management.getByRole('button', { name: 'Retry scan', exact: true }).click()
    await data(await retry)
    const reviewId = await adminBuilder.waitForPendingReview(team.slug, team.slug, '1.0.0')
    await adminBuilder.approveReview(reviewId)
    expect(await authorBuilder.waitForVersionStatus(team.slug, team.slug, '1.0.0', 'PUBLISHED')).toBe(failedId)
  } finally {
    if (paused) signalScanner('CONT')
    await authorBuilder.cleanup()
    await adminContext.close()
  }
})

test('transfers space ownership only after the recipient accepts', async ({ browser, page: sender }, testInfo) => {
  const recipientContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  const recipient = await recipientContext.newPage()
  const outsider = await outsiderContext.newPage()

  try {
    await loginWithCredentials(sender, pilotAdmin())
    await setEnglishLocale(sender)
    const recipientCredentials = await createFreshSession(recipient, testInfo)
    await setEnglishLocale(recipient)
    await createFreshSession(outsider, testInfo)
    const configPath = '/api/v1/admin/system-config/registry-mode'
    const mode = await data<{ mode: string | null }>(await sender.request.get('/api/v1/registry-mode'))
    if (mode.mode !== 'ADVANCED') {
      const preview = await data<{ fingerprint: string }>(await sender.request.get(configPath + '/preview?target=ADVANCED'))
      await data(await sender.request.put(configPath, {
        headers: await csrfHeaders(sender),
        data: { target: 'ADVANCED', fingerprint: preview.fingerprint, spaceContent: 'RETAIN' },
      }))
    }
    const builder = new E2eTestDataBuilder(sender, testInfo)
    await builder.init()
    const team = await builder.createNamespace('pilot-space-transfer')
    const ownerAccount = await data<{ userId: string }>(await sender.request.get('/api/v1/auth/me'))
    const member = await data<{ userId: string }>(await recipient.request.get('/api/v1/auth/me'))
    await builder.addNamespaceMember(team.slug, member.userId, 'MEMBER')
    const path = `/api/v1/namespaces/${team.slug}`
    await data(await outsider.request.post(`${path}/join-requests`, { headers: await csrfHeaders(outsider) }))
    const requestsBefore = await data(await sender.request.get(`${path}/join-requests`))
    const roles = async (page: Page) => {
      const result = await data<{ items: Array<{ userId: string; role: string }> }>(await page.request.get(`${path}/members`))
      return Object.fromEntries(result.items.map(item => [item.userId, item.role]))
    }

    await sender.goto(`/dashboard/namespaces/${team.slug}/members`)
    await sender.getByRole('button', { name: 'Transfer Ownership', exact: true }).click()
    const dialog = sender.getByRole('dialog')
    await dialog.getByRole('combobox').click()
    await sender.getByRole('option', { name: recipientCredentials.username, exact: false }).click()
    await dialog.locator('#transfer-confirm-slug').fill(team.slug)
    await dialog.getByRole('button', { name: 'Send request' }).click()
    await dialog.getByRole('link', { name: 'View my request' }).click()
    await expect(sender).toHaveURL(/review-progress/)
    const id = new URL(sender.url()).searchParams.get('namespaceTransfer')
    expect(id).toMatch(/^\d+$/)
    const detail = `/api/v1/me/namespace-transfers/${id}`
    const record = (page: Page) => page.locator('div.space-y-2.py-3')
      .filter({ has: page.getByText(`@${team.slug}`, { exact: true }) })
    await expect(record(sender).getByText('Awaiting acceptance', { exact: true })).toBeVisible()
    expect(await roles(sender)).toEqual({ [ownerAccount.userId]: 'OWNER', [member.userId]: 'MEMBER' })
    expect((await outsider.request.get(detail)).status()).toBe(404)
    expect((await sender.request.post(`${path}/transfer-ownership`, {
      headers: await csrfHeaders(sender), data: { newOwnerId: member.userId },
    })).status()).toBe(409)

    await recipient.goto(`/dashboard/reviews?namespaceTransfer=${id}`)
    await record(recipient).getByRole('button', { name: 'Accept', exact: true }).click()
    await recipient.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(record(recipient).getByText('Transferred', { exact: true })).toBeVisible()
    await sender.reload()
    await expect(record(sender).getByText('Transferred', { exact: true })).toBeVisible()
    expect(await roles(recipient)).toEqual({ [ownerAccount.userId]: 'ADMIN', [member.userId]: 'OWNER' })
    expect(await data(await recipient.request.get(`${path}/join-requests`))).toEqual(requestsBefore)
    expect(await data(await recipient.request.post(detail + '/decision', {
      headers: await csrfHeaders(recipient), data: { decision: 'ACCEPT' },
    }))).toMatchObject({ status: 'ACCEPTED' })
  } finally {
    await recipientContext.close()
    await outsiderContext.close()
  }
})
