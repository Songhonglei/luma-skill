import { afterEach, expect, test } from 'bun:test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runCli } from '../helpers/run-cli'
import { createTempHome } from '../helpers/temp-env'

let server: ReturnType<typeof Bun.serve> | undefined
let directories: Awaited<ReturnType<typeof createTempHome>> | undefined

afterEach(async () => {
  await server?.stop(true)
  server = undefined
  if (directories) {
    await rm(directories.home, { recursive: true, force: true })
    await rm(directories.cwd, { recursive: true, force: true })
    directories = undefined
  }
})

async function createState() {
  directories = await createTempHome()
  const { home } = directories
  const env = { HOME: home, USERPROFILE: home }
  const state = join(home, '.skillhub')
  const configPath = join(state, 'config.json')
  const credentialsPath = join(state, 'credentials.json')
  const config = { registry: 'https://old.example.com', defaultAgent: 'codex' }
  const credentials = JSON.stringify({ tokens: { [config.registry]: 'sk_test_old_instance' } })
  await mkdir(state)
  await writeFile(configPath, JSON.stringify(config))
  await writeFile(credentialsPath, credentials)

  return { env, configPath, credentialsPath, config, credentials }
}

test('checks the prefixed instance anonymously and saves it for later commands', async () => {
  const { env, configPath, credentialsPath, config, credentials } = await createState()
  let authorization: string | null | undefined
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/skills/api/v1/auth/methods') {
        authorization = request.headers.get('Authorization')
        return Response.json({ code: 0, data: [] })
      }
      if (pathname === '/skills/api/cli/v1/skills/search') {
        return Response.json({ code: 0, data: { items: [], total: 0 } })
      }
      return new Response(null, { status: 404 })
    }
  })
  const registry = `${server.url.origin}/skills`
  const result = await runCli(
    ['onboard', '--registry', `${registry}/`, '--json'],
    { ...env, SKILLHUB_TOKEN: 'sk_test_env', SKILLHUB_REGISTRY: config.registry }
  )
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe('')
  expect(JSON.parse(result.stdout)).toEqual({ ok: true, registry, environmentOverride: true })
  expect(authorization).toBeNull()
  expect(JSON.parse(await readFile(configPath, 'utf8'))).toEqual({ ...config, registry })
  expect(await readFile(credentialsPath, 'utf8')).toBe(credentials)

  const search = await runCli(['search', '--json'], env)
  expect(search.exitCode).toBe(0)
  expect(JSON.parse(search.stdout)).toEqual({ ok: true, items: [], total: 0 })
})

test('keeps the existing configuration if the URL serves HTML or redirects', async () => {
  const { env, configPath, config } = await createState()
  let followedRedirect = false
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname.startsWith('/redirect/')) {
        return new Response(null, { status: 302, headers: { Location: '/destination' } })
      }
      if (pathname === '/destination') followedRedirect = true
      return new Response('<html>Example</html>', { headers: { 'Content-Type': 'text/html' } })
    }
  })
  for (const path of ['', '/redirect']) {
    const result = await runCli(['onboard', '--registry', `${server.url.origin}${path}`, '--json'], env)
    expect(result.exitCode).toBe(6)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr).ok).toBe(false)
    expect(JSON.parse(await readFile(configPath, 'utf8'))).toEqual(config)
  }
  expect(followedRedirect).toBe(false)
})

test('requires an explicit address in automation and rejects invalid or retired URLs', async () => {
  const { env, configPath, config } = await createState()
  for (const options of [[], ['--registry', '123'], ['--registry', 'https://SKILL.XFYUN.CN./']]) {
    const result = await runCli(['onboard', '--json', ...options], { ...env, SKILLHUB_REGISTRY: config.registry })
    expect(result.exitCode).toBe(5)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr).ok).toBe(false)
  }
  expect(JSON.parse(await readFile(configPath, 'utf8'))).toEqual(config)
})
