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
    throw new CliError('Set --registry or SKILLHUB_REGISTRY to your Luma Skill Hub URL.', EXIT.usage)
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

export function resolveToken(
  args: { token?: string | undefined },
  env: NodeJS.ProcessEnv,
  storedToken?: string | undefined
): string | undefined {
  return args.token || env.SKILLHUB_TOKEN || storedToken
}

function normalizeRegistry(registry: string): string {
  return registry.replace(/\/+$/, '')
}
