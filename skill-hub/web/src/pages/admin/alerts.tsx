import { skillLabel } from '@/shared/lib/skill-label'
import { useQuery } from '@tanstack/react-query'
import { UserHandover } from '@/features/admin/user-handover'
import { UserRoundX, CalendarClock, Clock3, Hourglass, RefreshCw, ScanLine, UserX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchJson } from '@/api/client'
import type { components, paths } from '@/api/generated/schema'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { EmptyState } from '@/shared/components/empty-state'
import { Pagination } from '@/shared/components/pagination'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

type AlertCategory = paths['/api/v1/admin/alerts/{category}']['get']['parameters']['path']['category']
type AlertSummary = components['schemas']['AdminAlertSummaryResponse']
type AlertPage = components['schemas']['PageResponseAdminAlertResponse']

const METRICS = [
  { category: 'WAITING_OVER_DAY', count: 'waitingOverDay', icon: Clock3 },
  { category: 'WITHOUT_REVIEWER', count: 'withoutReviewer', icon: UserX },
  { category: 'SCAN_FAILED', count: 'scanFailed', icon: ScanLine },
  { category: 'SCAN_TIMEOUT', count: 'scanTimeout', icon: Hourglass },
  { category: 'INACTIVE_OWNER', count: 'inactiveOwner', icon: UserRoundX },
  { category: 'OVERDUE_HANDOVER', count: 'overdueHandover', icon: CalendarClock },
] as const satisfies ReadonlyArray<{ category: AlertCategory; count: keyof AlertSummary; icon: typeof Clock3 }>

const PAGE_SIZE = 20
const REFRESH_MINUTES = 5
const refreshOptions = {
  refetchInterval: REFRESH_MINUTES * 60_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always',
  refetchOnMount: 'always',
  meta: { skipGlobalErrorHandler: true },
} as const

export function AdminAlertsPage() {
  const { t, i18n } = useTranslation()
  const [category, setCategory] = useState<AlertCategory>('WAITING_OVER_DAY')
  const [page, setPage] = useState(0)
  const summary = useQuery({
    ...refreshOptions,
    queryKey: ['admin-alerts', 'summary'],
    queryFn: ({ signal }) => fetchJson<AlertSummary>('/api/v1/admin/alerts', { signal }),
  })
  const detail = useQuery({
    ...refreshOptions,
    queryKey: ['admin-alerts', category, page],
    queryFn: ({ signal }) => fetchJson<AlertPage>(
      `/api/v1/admin/alerts/${category}?page=${page}&size=${PAGE_SIZE}`,
      { signal },
    ),
  })
  const ownership = category === 'INACTIVE_OWNER' || category === 'OVERDUE_HANDOVER'
  const personLabel = t(ownership ? 'adminAlerts.owner' : 'adminAlerts.submitter')
  const detailTitle = t(`adminAlerts.categories.${category}.title`)
  const timeLabel = t(`adminAlerts.categories.${category}.timeLabel`, { defaultValue: t('adminAlerts.submittedAt') })
  const timeout = summary.data?.scanTimeoutSeconds
  const description = category === 'SCAN_TIMEOUT' && timeout
    ? t('adminAlerts.timeoutHelp', {
        duration: timeout % 60 === 0
          ? t('adminAlerts.minutes', { count: timeout / 60 })
          : t('adminAlerts.seconds', { count: timeout }),
      })
    : t(`adminAlerts.categories.${category}.description`)
  const rows = detail.data?.items ?? []
  const totalPages = Math.ceil((detail.data?.total ?? 0) / PAGE_SIZE)
  const lastRefresh = Math.min(summary.dataUpdatedAt, detail.dataUpdatedAt)
  const refreshing = summary.isFetching || detail.isFetching

  // An alert can be resolved while an administrator is viewing the last page.
  useEffect(() => {
    const lastPage = Math.max(0, totalPages - 1)
    if (detail.isSuccess && page > lastPage) setPage(lastPage)
  }, [detail.isSuccess, page, totalPages])

  async function refresh() {
    await Promise.all([summary.refetch(), detail.refetch()])
  }

  return (
    <div className="space-y-5">
      <DashboardPageHeader title={t('adminAlerts.title')} actions={
        <Button
          data-analytics-id="admin.alerts.refresh"
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refresh()}
          disabled={refreshing}
        >
          <RefreshCw aria-hidden="true" className={cn('size-4', refreshing && 'motion-safe:animate-spin')} />
          {t('adminAlerts.refresh')}
        </Button>
      } />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <p>{t('adminAlerts.refreshInterval', { minutes: REFRESH_MINUTES })}</p>
        {lastRefresh > 0 && (
          <p>
            {t('adminAlerts.lastRefresh', {
              time: new Intl.DateTimeFormat(i18n.language, { timeStyle: 'medium' }).format(lastRefresh),
            })}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {METRICS.map(({ category: metric, count, icon: Icon }) => {
          const value = summary.data?.[count]
          const selected = category === metric
          return (
            <Button
              key={metric}
              data-analytics-id="admin.alerts.category.select"
              aria-pressed={selected}
              aria-controls="admin-alert-details"
              variant="outline"
              className={cn(
                'h-auto min-w-0 flex-col items-start gap-2 whitespace-normal px-2.5 py-3 text-left sm:p-4',
                selected && 'border-primary bg-primary/5',
              )}
              onClick={() => { setCategory(metric); setPage(0) }}
            >
              <span className="flex items-center gap-2">
                <Icon aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
                {t(`adminAlerts.categories.${metric}.title`)}
              </span>
              <span className={cn('text-2xl font-semibold tabular-nums', !!value && 'text-destructive')}>
                {value ?? '—'}
              </span>
            </Button>
          )
        })}
      </div>
      {summary.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {t(summary.isRefetchError ? 'adminAlerts.summaryRefreshError' : 'adminAlerts.summaryError')}
          <Button data-analytics-id="admin.alerts.summary.retry" variant="outline" size="sm" onClick={() => void refresh()}>
            {t('adminAlerts.retry')}
          </Button>
        </div>
      )}

      <Card id="admin-alert-details" aria-labelledby="admin-alert-details-title">
        <div className="space-y-1 p-4">
          <h2 id="admin-alert-details-title" className="font-semibold">{detailTitle}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {detail.isPending ? (
          <p role="status" className="p-4 text-sm text-muted-foreground">{t('adminAlerts.loading')}</p>
        ) : detail.isError ? (
          <div role="alert"><EmptyState title={t('adminAlerts.detailError')} action={
            <Button data-analytics-id="admin.alerts.detail.retry" variant="outline" size="sm" onClick={() => void refresh()}>
              {t('adminAlerts.retry')}
            </Button>
          } /></div>
        ) : rows.length === 0 ? (
          <EmptyState title={t('adminAlerts.empty')} />
        ) : (
          <Table className="border-t max-sm:block" aria-labelledby="admin-alert-details-title">
            <TableHeader className="max-sm:sr-only">
              <TableRow>
                <TableHead scope="col">{t('adminAlerts.item')}</TableHead>
                <TableHead scope="col">{personLabel}</TableHead>
                <TableHead scope="col">{t('adminAlerts.contact')}</TableHead>
                <TableHead scope="col">{timeLabel}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="max-sm:block">
              {rows.map(row => (
                <TableRow key={row.subjectType + "-" + row.id} className="max-sm:grid max-sm:grid-cols-2 max-sm:px-3 max-sm:py-2">
                  <TableCell className="break-words max-sm:col-span-2 max-sm:px-1 max-sm:py-1.5 sm:max-w-72">
                    <div className="font-medium">{row.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.subjectType === 'SUITE_VERSION' && row.slug ? `@${row.namespace}/${row.slug}` : skillLabel(row.namespace, row.slug)}{row.subjectType !== 'SKILL_METADATA' && row.version ? ` · v${row.version}` : ''}
                      {row.subjectType === 'SUITE_VERSION' && ` · ${t('adminAlerts.suite')}`}
                      {row.subjectType === 'SKILL_METADATA' && ` · ${t('adminAlerts.metadata')}`}
                    </div>
                  </TableCell>
                  <TableCell className="break-words max-sm:px-1 max-sm:py-1.5 sm:max-w-48">
                    <span aria-hidden="true" className="block text-xs text-muted-foreground sm:hidden">{personLabel}</span>
                    {row.submitter ?? '—'}
                  </TableCell>
                  <TableCell className="break-words max-sm:px-1 max-sm:py-1.5 sm:max-w-48">
                    <span aria-hidden="true" className="block text-xs text-muted-foreground sm:hidden">{t('adminAlerts.contact')}</span>
                    {row.ownerId && <UserHandover owner={row.ownerId} name={row.submitter ?? row.ownerId} />}
                    {row.contactName && <div className="font-medium">{row.contactName}</div>}
                    {row.contactRole && <div className={row.contactName ? 'text-xs text-muted-foreground' : undefined}>
                      {t(`adminAlerts.roles.${row.contactRole}`)}
                    </div>}
                  </TableCell>
                  <TableCell className="text-muted-foreground max-sm:col-span-2 max-sm:px-1 max-sm:py-1.5 sm:whitespace-nowrap">
                    <span aria-hidden="true" className="mr-2 text-xs sm:hidden">{timeLabel}</span>
                    {row.occurredAt ? formatLocalDateTime(row.occurredAt, i18n.language) : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {detail.isSuccess && (
          <Pagination analyticsId="admin.alerts.page" className="px-4" page={page}
            totalPages={totalPages} onPageChange={setPage} />
        )}
      </Card>
    </div>
  )
}
