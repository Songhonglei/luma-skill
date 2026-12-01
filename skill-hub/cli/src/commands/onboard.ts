import { ConfigStore } from '../stores/config-store'
import { resolveRegistry, validateRegistryConnection } from '../services/registry-service'
import { EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'
import { printResult } from '../shared/output'
import { computeStrictIsTTY } from '../shared/tty'

interface OnboardOptions {
  registry?: string
  json?: boolean
}

export async function onboardCommand(options: OnboardOptions): Promise<string> {
  const configStore = new ConfigStore()
  const json = Boolean(options.json)
  let address = options.registry

  if (address === undefined) {
    if (!computeStrictIsTTY({
      stdinIsTTY: process.stdin.isTTY === true,
      stdoutIsTTY: process.stdout.isTTY === true,
      json
    })) {
      throw new CliError('Provide a Luma Skill Hub URL with --registry.', EXIT.usage, {
        next: 'skillhub onboard --registry http://127.0.0.1:18080'
      })
    }

    const config = await configStore.read()
    let initial = 'http://127.0.0.1:18080'
    try {
      initial = resolveRegistry({}, process.env, config)
    } catch (error) {
      if (!(error instanceof CliError)) throw error
    }

    const prompts = await import('prompts')
    const answer = await prompts.default({
      type: 'text',
      name: 'registry',
      message: 'Luma Skill Hub URL',
      initial,
      validate: value => {
        try {
          resolveRegistry({ registry: value }, {}, {})
          return true
        } catch (error) {
          if (error instanceof CliError) return error.message
          throw error
        }
      }
    })
    if (typeof answer.registry !== 'string') {
      throw new CliError('Setup canceled.', EXIT.usage)
    }
    address = answer.registry
  }

  const registry = resolveRegistry({ registry: address }, {}, {})
  await validateRegistryConnection(registry)
  try {
    await configStore.setRegistry(registry)
  } catch {
    throw new CliError('Could not save the registry configuration.', EXIT.filesystem, {
      path: configStore.path,
      next: 'check that config.json is valid and writable, then rerun skillhub onboard'
    })
  }

  const envRegistry = process.env.SKILLHUB_REGISTRY?.trim().replace(/\/+$/, '')
  const environmentOverride = Boolean(envRegistry && envRegistry !== registry)
  if (json) return printResult({ ok: true, registry, environmentOverride }, true)

  return [
    `Saved Luma Skill Hub: ${registry}`,
    ...(environmentOverride ? ['Unset SKILLHUB_REGISTRY to use the saved address.'] : []),
    'Try: skillhub search',
    'For restricted skills: skillhub login'
  ].join('\n')
}
