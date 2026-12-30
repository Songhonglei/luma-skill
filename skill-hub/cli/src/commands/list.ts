import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { lstat } from 'node:fs/promises'
import { ConfigStore } from '../stores/config-store'
import { InventoryStore, type InventoryItem, type InventoryTarget } from '../stores/inventory-store'
import { resolveRegistry } from '../services/registry-service'
import { inspectTargets, matchesTargetFilters } from '../services/upgrade-service'

export interface ListCommandOptions {
  agent?: string[] | undefined
  dir?: string | undefined
  registry?: string | undefined
  json?: boolean | undefined
}

type FileStatus = {
  status: 'ok' | 'missing' | 'modified' | 'unverified'
  changedFiles?: string[]
  reason?: string
}

async function inspectInstallation(item: InventoryItem, target: InventoryTarget): Promise<FileStatus> {
  try {
    const directory = await lstat(target.installDir)
    if (!directory.isDirectory()) return { status: 'unverified', reason: 'installation is not a directory' }
    const entry = target.installationState === 'disabled' ? 'SKILL.md.disabled' : 'SKILL.md'
    const file = await lstat(join(target.installDir, entry))
    if (!file.isFile() || !target.installationState) {
      return { status: 'unverified', reason: 'invalid or ambiguous skill entry' }
    }
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? { status: 'missing' }
      : { status: 'unverified', reason: 'cannot access the skill directory or entry' }
  }

  try {
    const inspection = await inspectTargets(item, [target])
    const conflict = inspection.hardConflicts[0]
    if (conflict) return { status: 'unverified', reason: conflict }
    if (inspection.baselineMissing) {
      return { status: 'unverified', reason: 'installed metadata has no file baseline' }
    }
    if (!inspection.metadataCurrent) {
      return { status: 'unverified', reason: 'installed metadata does not match the inventory record' }
    }
    if (inspection.changedFiles.length) return { status: 'modified', changedFiles: inspection.changedFiles }
    return { status: 'ok' }
  } catch {
    return { status: 'unverified', reason: 'local files could not be inspected' }
  }
}

function legacyAgentHint(target: InventoryTarget): string | undefined {
  const root = resolve(target.rootDir)
  if (target.agent === 'github-copilot' && /[\\/]\.github-copilot[\\/]skills$/.test(root)) {
    return 'Legacy Copilot location. Reinstall in .github/skills (project) or ~/.copilot/skills (user).'
  }
  if (target.agent === 'opencode' && root === join(homedir(), '.opencode', 'skills')) {
    return 'Legacy OpenCode user location. Reinstall in ~/.config/opencode/skills.'
  }
  if (target.agent === 'windsurf' && root === join(homedir(), '.windsurf', 'skills')) {
    return 'Legacy Windsurf user location. Reinstall in ~/.codeium/windsurf/skills.'
  }
}

export async function listCommand(options: ListCommandOptions): Promise<string> {
  const configStore = new ConfigStore()
  const registry = resolveRegistry(options, process.env, await configStore.read())
  const store = new InventoryStore()
  const inventory = await store.read()

  // Flatten targets
  type FlatTarget = FileStatus & {
    namespace: string
    slug: string
    version: string
    agent: string
    installDir: string
    installedAt: string
    migrationHint?: string
  }
  const flat: FlatTarget[] = []

  for (const item of inventory.items) {
    if (item.registry !== registry) continue
    for (const target of item.targets) {
      if (!matchesTargetFilters(target, options.agent, options.dir)) continue

      const inspection = await inspectInstallation(item, target)
      const migrationHint = legacyAgentHint(target)
      flat.push({
        namespace: item.namespace,
        slug: item.slug,
        version: target.version,
        agent: target.agent,
        installDir: target.installDir,
        installedAt: target.installedAt,
        ...inspection,
        ...(migrationHint ? { migrationHint } : {})
      })
    }
  }

  if (options.json) {
    return JSON.stringify({ ok: true, items: flat })
  }

  if (flat.length === 0) return 'No skills installed.'

  return flat.map(t =>
    `${t.namespace}/${t.slug}@${t.version}  ${t.agent}  ${t.installDir}  ${t.installedAt}  ${t.status}` +
    (t.status === 'modified' && t.changedFiles?.length
      ? ` [local changes: ${t.changedFiles.length} file${t.changedFiles.length === 1 ? '' : 's'}]`
      : t.status === 'unverified' && t.reason ? ` (${t.reason})` : '') +
    (t.migrationHint ? `  ${t.migrationHint}` : '')
  ).join('\n')
}
