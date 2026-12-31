import { CredentialsStore } from '../stores/credentials-store'
import { resolveToken } from '../services/registry-service'
import { CliError } from '../shared/errors'
import { EXIT } from '../shared/constants'
import {
  confirmUpgradeRows,
  upgradeSelectionId,
  executeSkillUpgradePlan,
  planSkillUpgrades,
  type UpgradeExecutionResult,
  type UpgradePlan
} from '../services/upgrade-service'

export interface UpgradeCommandOptions {
  reportInstall?: boolean | undefined
  namespace?: string | undefined
  agent?: string[] | undefined
  dir?: string | undefined
  registry?: string | undefined
  token?: string | undefined
  all?: boolean | undefined
  select?: string[] | undefined
  check?: boolean | undefined
  force?: boolean | undefined
  json?: boolean | undefined
}

export async function upgradeCommand(coordinates: string[], options: UpgradeCommandOptions): Promise<string> {
  if (options.token && !options.registry?.trim()) {
    throw new CliError('Pass --registry with --token to limit the upgrade to one instance.', EXIT.usage)
  }
  if (options.all && (!options.registry?.trim() || coordinates.length || (!options.check && !options.select?.length))) {
    throw new CliError('Use --all with --registry and either --check or --select, without coordinates.', EXIT.usage)
  }
  if ((options.all && options.force) || (options.select && (options.check || options.force || !options.select.length))) {
    throw new CliError('Cannot combine confirmation with --check or --force. Preview again without --force.', EXIT.usage)
  }
  const credentials = new CredentialsStore()
  const tokenForRegistry = async (registry: string): Promise<string | undefined> =>
    resolveToken(options, process.env, registry, await credentials.getToken(registry))

  const preview = await planSkillUpgrades({
    all: options.all,
    coordinates,
    namespace: options.namespace,
    registry: options.registry,
    agents: options.agent,
    dir: options.dir,
    force: Boolean(options.force),
    tokenForRegistry
  })
  const plan = options.select ? confirmUpgradeRows(preview, options.select) : preview
  if (plan.blocked > 0) {
    const output = renderUpgradePlan(plan, {
      check: Boolean(options.check),
      executed: false
    }, Boolean(options.json))
    process.stdout.write(`${output}\n`)
    throw new CliError('upgrade plan contains blocked skills', EXIT.validation, {
      blocked: plan.items.filter(item => item.action === 'blocked').map(item => ({
        coordinate: item.coordinate,
        reason: item.reason
      }))
    })
  }
  if (options.check) return renderUpgradePlan(plan, { check: true, executed: false }, Boolean(options.json))

  const result = await executeSkillUpgradePlan(plan, { tokenForRegistry, reportInstall: Boolean(options.reportInstall) })
  const output = renderUpgradeResult(plan, result, Boolean(options.json))
  if (result.failed > 0) {
    process.stdout.write(`${output}\n`)
    const firstFailure = result.items.find(item => item.action === 'failed')
    throw new CliError('one or more skills failed to upgrade', firstFailure?.exitCode ?? EXIT.generic, {
      failed: result.items.filter(item => item.action === 'failed')
    })
  }
  return output
}

function renderUpgradePlan(
  plan: UpgradePlan,
  state: { check: boolean; executed: boolean },
  json: boolean
): string {
  if (json) {
    return JSON.stringify({
      ok: plan.blocked === 0,
      check: state.check,
      summary: { upgrades: plan.upgrades, unchanged: plan.unchanged, blocked: plan.blocked },
      items: plan.items.map(item => ({
        coordinate: item.coordinate,
        registry: item.registry,
        selectionId: upgradeSelectionId(item),
        changelog: item.resolved?.changelog,
        currentVersion: item.currentVersion,
        remoteVersion: item.remoteVersion,
        action: item.action === 'upgrade' && state.executed ? 'upgraded' : item.action,
        reason: item.reason,
        changedFiles: item.changedFiles,
        targets: item.targets
      }))
    })
  }

  const heading = state.executed ? 'Upgrade result' : 'Upgrade plan'
  return [
    `${heading}: ${plan.upgrades} upgrade, ${plan.unchanged} unchanged, ${plan.blocked} blocked`,
    ...plan.items.map(item => {
      const action = item.action === 'upgrade' && state.executed ? 'upgraded' : item.action
      const versions = item.remoteVersion ? ` ${item.currentVersion} -> ${item.remoteVersion}` : ''
      const reason = item.reason ? ` (${item.reason})` : ''
      const id = upgradeSelectionId(item)
      const notes = item.resolved?.changelog
      return [
        `${action.padEnd(10)} ${item.coordinate}${versions}  ${item.registry}${reason}`,
        ...item.targets.map(target => `  ${target.agent} · ${target.dir}`),
        ...(notes ? [`  Notes: ${notes.replace(/\p{Cc}/gu, ' ')}`] : []),
        ...item.changedFiles.map(file => `  Modified: ${file}`),
        ...(id ? [`  --select ${id}`] : [])
      ].join('\n')
    })
  ].join('\n')
}

export function renderUpgradeResult(plan: UpgradePlan, result: UpgradeExecutionResult, json: boolean): string {
  // Execution returns one row per plan position, in order. Coordinates can repeat at different versions.
  const items = plan.items.map((item, index) => ({
    coordinate: item.coordinate,
    registry: item.registry,
    currentVersion: item.currentVersion,
    remoteVersion: item.remoteVersion,
    action: result.items[index]?.action ?? item.action,
    reason: result.items[index]?.reason ?? item.reason,
    warnings: result.items[index]?.warnings,
    changedFiles: item.changedFiles,
    targets: item.targets
  }))

  if (json) {
    return JSON.stringify({
      ok: result.failed === 0,
      check: false,
      summary: {
        upgraded: result.upgraded,
        unchanged: result.unchanged,
        failed: result.failed,
        notAttempted: result.notAttempted
      },
      items
    })
  }

  return [
    `Upgrade result: ${result.upgraded} upgraded, ${result.unchanged} unchanged, ${result.failed} failed, ${result.notAttempted} not attempted`,
    ...items.map(item => {
      const versions = item.remoteVersion ? ` ${item.currentVersion} -> ${item.remoteVersion}` : ''
      const reason = item.reason ? ` (${item.reason})` : ''
      const warnings = item.warnings?.length ? ` [warning: ${item.warnings.join('; ')}]` : ''
      return `${item.action.padEnd(13)} ${item.coordinate}${versions}  ${item.targets.map(target => target.dir).join(', ')}${reason}${warnings}`
    })
  ].join('\n')
}
