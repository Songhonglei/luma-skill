import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useAuth } from '@/features/auth/use-auth'
import { Pagination } from '@/shared/components/pagination'
import { operations } from './team-operations'
import type { useOffboardingSummary } from './use-admin-users'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'

export function OffboardingPreview({ owner, summary }: { owner: string; summary: ReturnType<typeof useOffboardingSummary> }) {
  const { t } = useTranslation()
  const { data, isPending, isError, refetch } = summary
  return (
    <div className="space-y-3 text-sm">
      <p>{t('adminUsers.offboarding.notice')}</p>
      {isPending ? <p role="status">{t('adminUsers.offboarding.loading')}</p> : isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-destructive">
          {t('adminUsers.offboarding.error')}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>{t('adminUsers.offboarding.retry')}</Button>
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-muted p-3">
          {(['skills', 'ownedSpaces', 'pendingReviews', 'pendingTransfers'] as const).map(key => (
            <div key={key} className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">{t(`adminUsers.offboarding.${key}`)}</dt>
              <dd className="font-semibold tabular-nums">{data[key] ?? '—'}</dd>
            </div>
          ))}
        </dl>
      )}
      {data && (data.skills || data.ownedSpaces || data.pendingReviews || data.pendingTransfers) ? (
        <ImpactDetails owner={owner} />
      ) : null}
    </div>
  )
}

function ImpactDetails({ owner }: { owner: string }) {
  const { t } = useTranslation()
  const { user, hasRole } = useAuth()
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState(false)
  const allowed = !!user && hasRole('SUPER_ADMIN')
  const query = useQuery({
    queryKey: ['offboarding-items', user?.userId, owner, page],
    queryFn: ({ signal }) => operations.impact(owner, page, signal),
    enabled: allowed && open, retry: false, gcTime: 0, staleTime: 0,
    meta: { skipGlobalErrorHandler: true },
  })
  if (!allowed) return null
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-primary">{t('adminUsers.offboarding.details')}</summary>
    {open && <div className="mt-2 max-h-[35vh] space-y-2 overflow-auto">
      {query.isError ? <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>{t('adminUsers.offboarding.retry')}</Button>
        : query.isPending ? <p role="status">{t('adminUsers.offboarding.loading')}</p> : <>
          <p className="text-xs text-muted-foreground">{t('adminUsers.offboarding.guide')}</p>
          {!query.data.items?.length && <p>{t('adminUsers.offboarding.empty')}</p>}
          {query.data.items?.map(item => <div key={item.kind + '-' + item.id} className="flex gap-3 border-b py-1 text-xs">
            <span className="shrink-0">{t('adminUsers.offboarding.types.' + item.kind)}</span>
            {item.kind === 'REVIEW' && item.id
              ? <Link className="break-all text-primary" to="/dashboard/reviews/$id" params={{ id: String(item.id) }} target="_blank" rel="noopener noreferrer">{item.target}</Link>
              : <span className="break-all">{item.target}</span>}
            {item.contact && <span className="ml-auto break-all text-muted-foreground">{item.contact}</span>}
          </div>)}
          <Pagination page={page} totalPages={Math.ceil((query.data.total ?? 0) / (query.data.size || 10))} onPageChange={setPage} />
        </>}
    </div>}
  </details>
}
