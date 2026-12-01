import { EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'

export function resolveRegistry(
  args: { registry?: string | undefined },
  env: NodeJS.ProcessEnv,
  config: { registry?: string | undefined }
): string {
  const registry = [args.registry, env.SKILLHUB_REGISTRY, config.registry]
    .find(value => value?.trim())?.trim()
  if (!registry) {
    throw new CliError('Set --registry or SKILLHUB_REGISTRY to your Luma Skill Hub URL.', EXIT.usage, {
      next: 'run skillhub onboard to check and save your instance address'
    })
  }

  let address: URL
  try {
    address = new URL(registry)
  } catch {
    throw new CliError('Registry must be an absolute HTTP or HTTPS URL.', EXIT.usage)
  }

  if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password || address.search || address.hash) {
    throw new CliError('Registry must be an HTTP or HTTPS URL without credentials, a query, or a fragment.', EXIT.usage)
  }
  if (address.hostname.replace(/\.+$/, '') === 'skill.xfyun.cn') {
    throw new CliError('Set --registry or SKILLHUB_REGISTRY to your own Luma Skill Hub URL.', EXIT.usage)
  }
  return normalizeRegistry(registry)
}

export async function validateRegistryConnection(registry: string): Promise<void> {
  const next = 'check the instance URL, including its path prefix if it has one'
  const signal = AbortSignal.timeout(5000)
  let response: Response
  try {
    response = await fetch(`${registry}/api/v1/auth/methods`, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal
    })
  } catch {
    throw new CliError('Could not reach the Luma instance.', EXIT.network, { registry, next })
  }

  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    throw new CliError('The instance redirected the connection check.', EXIT.validation, {
      registry,
      next: 'use the final URL of the instance, including HTTPS and any path prefix'
    })
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new CliError(`Instance check returned HTTP ${response.status}.`, EXIT.network, { registry, next })
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (signal.aborted) {
    throw new CliError('The Luma instance took too long to respond.', EXIT.network, { registry, next })
  }
  if (!body || typeof body !== 'object' || !('code' in body) || body.code !== 0 ||
      !('data' in body) || !Array.isArray(body.data)) {
    throw new CliError('The URL did not return Luma authentication metadata.', EXIT.validation, { registry, next })
  }
}

export function resolveToken(
  args: { token?: string | undefined },
  env: NodeJS.ProcessEnv,
  registry: string,
  storedToken?: string | undefined
): string | undefined {
  const environmentRegistry = normalizeRegistry(env.SKILLHUB_REGISTRY?.trim() ?? '')
  const environmentToken = environmentRegistry && environmentRegistry === normalizeRegistry(registry)
    ? env.SKILLHUB_TOKEN
    : undefined
  return args.token || environmentToken || storedToken
}

function normalizeRegistry(registry: string): string {
  return registry.replace(/\/+$/, '')
}
