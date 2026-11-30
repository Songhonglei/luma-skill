import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import type { components } from '@/api/generated/schema'

export type Transfer = components['schemas']['SkillTransferEntry']
export type TransferCandidate = components['schemas']['SkillTransferCandidate']
export type TransferDecision = NonNullable<Transfer['actions']>[number]

export type TransferView = 'OUTGOING' | 'INCOMING'
export interface TransferFilters {
  q?: string
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ALL'
  namespace?: string
}

const transfersPath = '/api/v1/me/skill-transfers'

export const skillTransferApi = {
  candidates: (skillId: number, q: string) => fetchJson<components['schemas']['SkillTransferCandidateSearch']>(
    `${transfersPath}/skills/${skillId}/candidates?${new URLSearchParams({ q })}`,
  ),
  submit: async (skillId: number, request: components['schemas']['SubmitSkillTransferRequest']) => fetchJson<Transfer>(
    `${transfersPath}/skills/${skillId}`, {
      method: 'POST', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(request),
    },
  ),
  list: (page: number, view: TransferView, filters: TransferFilters) => {
    const params = new URLSearchParams({ page: String(page), view })
    if (filters.q) params.set('q', filters.q)
    if (filters.status && filters.status !== 'ALL') params.set('status', filters.status)
    if (filters.namespace && filters.namespace !== 'ALL') params.set('namespace', filters.namespace)
    return fetchJson<Transfer[]>(`${transfersPath}?${params}`)
  },
  get: (id: number, view: TransferView) => fetchJson<Transfer>(`${transfersPath}/${id}?view=${view}`),
  decide: async (id: number, decision: TransferDecision) => fetchJson<Transfer>(
    `${transfersPath}/${id}/decision`, {
      method: 'POST', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ decision }),
    },
  ),
}
