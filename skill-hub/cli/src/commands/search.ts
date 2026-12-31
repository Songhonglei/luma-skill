import { taskMatch, taskTerms } from '../services/task-search'
import { SkillHubClient } from '../clients/skillhub-client'
import { ConfigStore } from '../stores/config-store'
import { CredentialsStore } from '../stores/credentials-store'
import { resolveRegistry, resolveToken } from '../services/registry-service'

export interface SearchCommandOptions {
  task?: boolean
  registry?: string
  token?: string
  limit?: number
  json?: boolean
}

export async function searchCommand(query: string, options: SearchCommandOptions): Promise<string> {
  const terms = options.task ? taskTerms(query) : undefined
  const configStore = new ConfigStore()
  const credentialsStore = new CredentialsStore()
  const registry = resolveRegistry(options, process.env, await configStore.read())
  const token = resolveToken(options, process.env, registry, await credentialsStore.getToken(registry))
  const client = new SkillHubClient(registry, token)
  const result = await client.search(terms?.join(' ') ?? query ?? '', options.limit ?? 20)
  if (terms) {
    const items = result.items.map(item => taskMatch(item, terms))
    if (options.json) return JSON.stringify({ ok: true, items, total: result.total, terms })
    if (!items.length) return 'No skills found. Try fewer keywords.'
    return items.map(item => {
      const reason = item.matchedTerms.length ? 'Matched: ' + item.matchedTerms.join(', ') : 'Registry index match'
      return [item.namespace + '/' + item.slug, item.latestVersion ?? '-', item.summary ?? '', reason].join('  ')
    }).join('\n')
  }
  if (options.json) {
    return JSON.stringify({ ok: true, items: result.items, total: result.total })
  }
  if (result.items.length === 0) return 'No skills found.'
  return result.items
    .map(item => `${item.namespace}/${item.slug}  ${item.latestVersion ?? '-'}  ${item.summary ?? ''}`)
    .join('\n')
}
