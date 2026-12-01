import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/use-auth'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { namespaceTransferApi } from './namespace-transfer-api'
import { skillTransferApi, type Transfer, type TransferDecision, type TransferFilters, type TransferView } from './skill-transfer-api'

interface SkillTransferPanelProps {
  view: TransferView
  space?: boolean
  filters: TransferFilters
  selectedId?: number
  fallback?: ReactNode
}

export function SkillTransferPanel(props: SkillTransferPanelProps) {
  return <TransferResults key={JSON.stringify(props.filters)} {...props} />
}

function TransferResults({ view, space, filters, selectedId, fallback }: SkillTransferPanelProps) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const client = useQueryClient()
  const [page, setPage] = useState(0)
  const [decision, setDecision] = useState<{ transfer: Transfer & { spaceName?: string }; action: TransferDecision } | null>(null)
  const api = space ? namespaceTransferApi : skillTransferApi
  const queryKey = [space ? 'namespace-transfers' : 'skill-transfers', user?.userId] as const
  const transfers = useQuery({
    queryKey: [...queryKey, 'list', view, filters, page],
    queryFn: () => api.list(page, view, filters),
    enabled: !!user,
    meta: { skipGlobalErrorHandler: true },
  })
  const selected = useQuery({
    queryKey: [...queryKey, 'detail', view, selectedId],
    queryFn: () => api.get(selectedId!, view),
    enabled: !!user && !!selectedId,
    retry: false,
    meta: { skipGlobalErrorHandler: true },
  })
  const update = useMutation({
    mutationFn: ({ id, action }: { id: number; action: TransferDecision }) => api.decide(id, action),
    onSuccess: (entry) => {
      setDecision(null)
      if (entry.id) client.setQueryData([...queryKey, 'detail', view, entry.id], entry)
      void client.invalidateQueries({ queryKey })
      void client.invalidateQueries({ queryKey: [space ? 'namespaces' : 'skills'] })
      void client.invalidateQueries({ queryKey: ['reviews'] })
    },
    meta: { skipGlobalErrorHandler: true },
  })
  const entries = (transfers.data ?? []).slice(0, 20)
  const visible = selected.data ? [selected.data, ...entries.filter(item => item.id !== selected.data?.id)] : entries
  if (!user) return null
  if (!visible.length && !selectedId && page === 0 && !transfers.isError) {
    return transfers.isLoading ? <p role="status" className="text-sm text-muted-foreground">{t('skillTransfer.loading')}</p> : fallback ?? null
  }
  const Container = view === 'INCOMING' ? Card : 'section'
  const actionsForView = (entry: Transfer) => entry.actions?.filter(action => view === 'OUTGOING' ? action === 'CANCEL' : action !== 'CANCEL') ?? []

  return (
    <Container className={view === 'INCOMING' ? "space-y-3 p-4" : "space-y-3"}>
      <h2 className="text-sm font-semibold">{t(space ? 'namespaceTransfer.requests' : 'skillTransfer.requests')}</h2>
      {(transfers.error || selected.error) && <p role="alert" className="text-sm text-destructive">{(selected.error || transfers.error)?.message}</p>}
      {selected.isLoading && <p role="status" className="text-sm text-muted-foreground">{t('skillTransfer.loading')}</p>}
      <div className="divide-y">
        {visible.map(entry => (
          <div key={entry.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium">{'spaceName' in entry ? String(entry.spaceName ?? entry.namespace) : entry.skillName}</p>
                <p className="break-all text-xs text-muted-foreground">@{entry.namespace}{entry.slug ? `/${entry.slug}` : ''}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {entry.visibility && <span className="text-muted-foreground">{t(`skillVisibility.${entry.visibility}`)}</span>}
                <span className="rounded-full bg-muted px-2 py-1">{t(`skillTransfer.status.${entry.status}`)}</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t('skillTransfer.people', { from: entry.originalOwnerName, to: entry.recipientName })}</p>
            {entry.recovery && <p className="text-xs text-muted-foreground">{t('skillTransfer.recoveryRequest', { actor: entry.requesterName })}</p>}
            {actionsForView(entry).length > 0 && entry.expiresAt && <p className="text-xs text-muted-foreground">{t('skillTransfer.expires', { date: formatLocalDateTime(entry.expiresAt, i18n.language) })}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {entry.status === 'ACCEPTED' && entry.namespace && entry.slug && (
                <Link to="/space/$namespace/$slug" params={{ namespace: entry.namespace, slug: entry.slug }}
                  className="text-sm text-primary hover:underline">{t('skillTransfer.openSkill')}</Link>
              )}
              {actionsForView(entry).map(action => (
                <Button key={action} size="sm" variant={action === 'ACCEPT' || action === 'APPROVE' ? 'default' : 'outline'}
                  onClick={() => { update.reset(); setDecision({ transfer: entry, action }) }}>
                  {t(space ? `namespaceTransfer.action.${action}` : `skillTransfer.action.${action}`)}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {(page > 0 || (transfers.data?.length ?? 0) > 20) && <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={page <= 0 || transfers.isFetching} onClick={() => setPage(page - 1)}>{t('pagination.prev')}</Button>
        <Button size="sm" variant="outline" disabled={(transfers.data?.length ?? 0) <= 20 || transfers.isFetching} onClick={() => setPage(page + 1)}>{t('pagination.next')}</Button>
      </div>}
      {decision && (
        <ConfirmDialog
          open
          onOpenChange={open => { if (!open && !update.isPending) setDecision(null) }}
          closeOnConfirm={false}
          title={t(space ? `namespaceTransfer.action.${decision.action}` : `skillTransfer.action.${decision.action}`)}
          description={<>
            <span className="block">{t(space ? `namespaceTransfer.confirm.${decision.action}` : `skillTransfer.confirm.${decision.action}`, { skill: decision.transfer.skillName, space: decision.transfer.spaceName })}</span>
            {update.error && <span role="alert" className="mt-2 block text-destructive">{update.error.message}</span>}
          </>}
          onConfirm={async () => { if (decision.transfer.id) await update.mutateAsync({ id: decision.transfer.id, action: decision.action }).catch(() => undefined) }}
        />
      )}
    </Container>
  )
}
