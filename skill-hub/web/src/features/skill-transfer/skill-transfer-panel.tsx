import { skillLabel } from '@/shared/lib/skill-label'
import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ReviewList, ReviewListRow } from '@/features/review/review-list'
import { useAuth } from '@/features/auth/use-auth'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { namespaceTransferApi } from './namespace-transfer-api'
import { skillTransferApi, type Transfer, type TransferDecision, type TransferFilters, type TransferView } from './skill-transfer-api'

type TransferRow = Transfer & { spaceName?: string }

const transferReviewStatus = {
  AWAITING_OWNER: 'PENDING',
  AWAITING_RECIPIENT: 'PENDING',
  ACCEPTED: 'APPROVED',
  DECLINED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'CANCELLED',
} as const satisfies Record<NonNullable<Transfer['status']>, string>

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
  const [decision, setDecision] = useState<{ transfer: TransferRow; action: TransferDecision } | null>(null)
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
  const visible: TransferRow[] = selected.data ? [selected.data, ...entries.filter(item => item.id !== selected.data?.id)] : entries
  if (!user) return null
  if (!visible.length && !selectedId && page === 0 && !transfers.isError) {
    return transfers.isLoading ? <p role="status" className="text-sm text-muted-foreground">{t('skillTransfer.loading')}</p> : fallback ?? null
  }
  const Container = view === 'INCOMING' ? Card : 'section'
  const actionsForView = (entry: Transfer) => entry.actions?.filter(action => view === 'OUTGOING' ? action === 'CANCEL' : action !== 'CANCEL') ?? []

  return (
    <Container className={view === 'INCOMING' ? "space-y-3 p-4" : "space-y-3"}>
      {(transfers.error || selected.error) && <p role="alert" className="text-sm text-destructive">{(selected.error || transfers.error)?.message}</p>}
      {selected.isLoading && <p role="status" className="text-sm text-muted-foreground">{t('skillTransfer.loading')}</p>}
      {visible.length > 0 && (
        <ReviewList reviewer={view === 'OUTGOING'} label={t(space ? 'namespaceTransfer.requests' : 'skillTransfer.requests')}>
          {visible.map(entry => {
            const actions = actionsForView(entry)
            const otherParty = view === 'INCOMING'
              ? entry.requesterName || entry.originalOwnerName
              : entry.status === 'AWAITING_OWNER' ? entry.originalOwnerName : entry.recipientName

            return (
              <ReviewListRow key={entry.id}
                matter={t(space ? 'namespaceTransfer.requests' : 'skillTransfer.requests')}
                status={entry.status ? transferReviewStatus[entry.status] : undefined}
                person={otherParty}
                content={<>
                  <p className="font-medium">{entry.spaceName ?? entry.skillName ?? entry.namespace}</p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">{skillLabel(entry.namespace, entry.slug)}</p>
                  {entry.visibility && <p className="mt-1 text-xs text-muted-foreground">{t(`skillVisibility.${entry.visibility}`)}</p>}
                  {(entry.recovery || (entry.requesterName && entry.requesterName !== entry.originalOwnerName)) && <p className="mt-1 text-xs text-muted-foreground">{t('skillTransfer.recoveryRequest', { owner: entry.originalOwnerName })}</p>}
                  {actions.length > 0 && entry.expiresAt && <p className="mt-1 text-xs text-muted-foreground">
                    {t('skillTransfer.expires', { date: formatLocalDateTime(entry.expiresAt, i18n.language) })}
                  </p>}
                </>}
                actions={<>
                  {entry.status === 'ACCEPTED' && entry.namespace && entry.slug && (
                    <Link to="/space/$namespace/$slug" params={{ namespace: entry.namespace, slug: entry.slug }}
                      className="text-sm text-primary hover:underline">{t('skillTransfer.openSkill')}</Link>
                  )}
                  {actions.map(action => (
                    <Button key={action} size="sm" variant={action === 'ACCEPT' || action === 'APPROVE' ? 'default' : 'outline'}
                      onClick={() => { update.reset(); setDecision({ transfer: entry, action }) }}>
                      {t(space ? `namespaceTransfer.action.${action}` : `skillTransfer.action.${action}`)}
                    </Button>
                  ))}
                </>}
              />
            )
          })}
        </ReviewList>
      )}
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
