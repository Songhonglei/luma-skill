import { test, expect } from 'bun:test'
import { reportInstallation } from '../../src/services/install-receipt'

test('install reporting is credential-bound, has unique ids and sends no paths', async () => {
  const rows: string[] = []
  const send = (async (url: string, init: RequestInit) => {
    expect(url).toBe('https://example.test/hub/api/cli/v1/install-receipts')
    expect(init.redirect).toBe('error')
    rows.push(String(init.body))
    return Response.json({ code: 0 })
  }) as unknown as typeof fetch
  expect(await reportInstallation('https://example.test/hub', undefined, 1, 1, send)).toContain('skipped')
  expect(rows).toHaveLength(0)
  expect(await reportInstallation('https://example.test/hub/', 'test', 12, 2, send)).toBeUndefined()
  expect(new Set(rows).size).toBe(2)
  for (const row of rows) expect(Object.keys(JSON.parse(row)).sort()).toEqual(['eventId', 'versionId'])
  expect(await reportInstallation('https://example.test', 'test', 1, 1, (async () => { throw new Error() }) as unknown as typeof fetch)).toContain('saved')
})
