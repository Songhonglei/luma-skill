import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import type { components } from '@/api/generated/schema'
import type { Transfer, TransferDecision, TransferFilters, TransferView } from './skill-transfer-api'

type NamespaceTransfer = components['schemas']['NamespaceTransferEntry']

const path = '/api/v1/me/namespace-transfers'

function toPanelEntry(entry: NamespaceTransfer): Transfer & { spaceName?: string } {
  return {
    id: entry.id,
    namespace: entry.namespace,
    spaceName: entry.spaceName,
    originalOwnerName: entry.originalOwnerName,
    recipientName: entry.recipientName,
    requesterName: entry.requesterName,
    recovery: entry.recovery,
    status: entry.status === 'PENDING' ? 'AWAITING_RECIPIENT' : entry.status,
    expiresAt: entry.expiresAt,
    actions: entry.actions,
  }
}

export const namespaceTransferApi = {
  list: async (page: number, view: TransferView, filters: TransferFilters) => {
    const params = new URLSearchParams({ page: String(page), view })
    if (filters.q) params.set('q', filters.q)
    if (filters.status && filters.status !== 'ALL') params.set('status', filters.status)
    if (filters.namespace && filters.namespace !== 'ALL') params.set('namespace', filters.namespace)
    return (await fetchJson<NamespaceTransfer[]>(`${path}?${params}`)).map(toPanelEntry)
  },
  get: async (id: number, view: TransferView) => toPanelEntry(
    await fetchJson<NamespaceTransfer>(`${path}/${id}?view=${view}`),
  ),
  decide: async (id: number, action: TransferDecision) => toPanelEntry(
    await fetchJson<NamespaceTransfer>(`${path}/${id}/decision`, {
      method: 'POST', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ decision: action }),
    }),
  ),
}
