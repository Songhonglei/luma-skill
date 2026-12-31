import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import type { components } from '@/api/generated/schema'

type Schema = components['schemas']
export type DefaultChange = Schema['DefaultTeamChange']
export type HandoverResource = Schema['HandoverResource']
export type HandoverResult = Schema['HandoverResult']

const teamPath = (slug: string) => '/api/v1/admin/namespaces/' + encodeURIComponent(slug) + '/default-team'
const handoverPath = (owner: string) => '/api/v1/admin/users/' + encodeURIComponent(owner) + '/handover'

export const operations = {
  preview: (slug: string, signal: AbortSignal) =>
    fetchJson<Schema['DefaultTeamPreview']>(teamPath(slug), { signal }),
  apply: async (slug: string, body: DefaultChange) =>
    fetchJson<Schema['DefaultTeamPreview']>(teamPath(slug), {
      method: 'PUT', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    }),
  impact: (owner: string, page: number, signal: AbortSignal) =>
    fetchJson<Schema['PageResponseImpactItem']>('/api/v1/admin/users/' + encodeURIComponent(owner) + '/offboarding/items?page=' + page, { signal }),
  resources: (owner: string, page: number, signal: AbortSignal) =>
    fetchJson<Schema['PageResponseHandoverResource']>(handoverPath(owner) + '?page=' + page, { signal }),
  submit: async (owner: string, body: Schema['HandoverBatch']) =>
    fetchJson<HandoverResult[]>(handoverPath(owner), {
      method: 'POST', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    }),
}
