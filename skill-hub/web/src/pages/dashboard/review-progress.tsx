import { skillLabel } from '@/shared/lib/skill-label'
import { SkillTransferPanel } from '@/features/skill-transfer/skill-transfer-panel'
import type { TransferFilters } from '@/features/skill-transfer/skill-transfer-api'
import { RegistryPersonalWork } from '@/features/registry/registry-actions'
import { reviewResubmitSearch } from '@/features/review/review-progress-actions'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronDown, ChevronUp, RotateCcw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ReviewProgress } from '@/api/types'
import { ReviewAttemptTimeline } from '@/features/review/review-attempt-timeline'
import { ReviewList, ReviewListRow } from '@/features/review/review-list'
import { useMyReviewAttempts, useMyReviewProgress } from '@/features/review/use-my-review-progress'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { Pagination } from '@/shared/components/pagination'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { cn } from '@/shared/lib/utils'
import { EmptyState } from '@/shared/components/empty-state'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Card, CardContent } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select'
import { TableCell, TableRow } from '@/shared/ui/table'

type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
type ReviewSubjectFilter = 'SKILL_VERSION' | 'SUITE_VERSION' | 'SKILL_TRANSFER' | 'NAMESPACE_TRANSFER'
const PAGE_SIZE = 20

export function ReviewProgressPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const search = useSearch({ from: '/dashboard/review-progress' })
  const [queryInput, setQueryInput] = useState(search.q ?? '')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [appliedQuery, setAppliedQuery] = useState(search.q)
  if (appliedQuery !== search.q) {
    setAppliedQuery(search.q)
    setQueryInput(search.q ?? '')
  }
  const skillTransferOnly = search.type === 'SKILL_TRANSFER'
  const namespaceTransferOnly = search.type === 'NAMESPACE_TRANSFER'
  const transfersOnly = skillTransferOnly || namespaceTransferOnly
  const showTransfers = !search.type || skillTransferOnly
  const showNamespaceTransfers = !search.type || namespaceTransferOnly
  const transferFilters: TransferFilters = { q: search.q, status: search.status }
  const progressQuery = useMyReviewProgress({
    subjectType: search.type === 'SKILL_VERSION' || search.type === 'SUITE_VERSION' ? search.type : undefined,
    status: search.status,
    q: search.q,
    page: search.page ?? 0,
    size: PAGE_SIZE,
  }, !transfersOnly)

  const page = search.page ?? 0
  const hasFilters = Boolean(search.q || search.type || search.status)
  const totalPages = progressQuery.data
    ? Math.ceil(progressQuery.data.total / progressQuery.data.size)
    : 0

  function updateSearch(next: {
    subjectType?: ReviewSubjectFilter | null
    status?: ReviewStatus | null
    q?: string
    page?: number
  }) {
    void navigate({
      to: '/dashboard/review-progress',
      search: {
        type: next.subjectType === null ? undefined : next.subjectType ?? search.type,
        status: next.status === null ? undefined : next.status ?? search.status,
        q: next.q ?? search.q,
        page: next.page ?? 0,
      },
      replace: true,
    })
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    updateSearch({ q: queryInput.trim(), page: 0 })
  }

  const emptyResults = (
    <div className="rounded-xl border border-dashed border-border/70">
      <EmptyState
        title={t(page > 0 ? 'reviewCenter.pageEmpty' : hasFilters ? 'reviewProgress.noMatches' : 'reviewProgress.emptyTitle')}
        description={page === 0 && !hasFilters ? t('reviewProgress.emptyDescription') : undefined}
        action={page > 0 ? (
          <Button variant="outline" size="sm" onClick={() => updateSearch({ page: 0 })}>{t('reviewCenter.firstPage')}</Button>
        ) : hasFilters ? (
          <Button variant="outline" size="sm" onClick={() => {
            setQueryInput('')
            updateSearch({ q: '', status: null, subjectType: null })
          }}>{t('list.clearFilters')}</Button>
        ) : undefined}
      />
    </div>
  )

  return (
    <div className="space-y-8 animate-fade-up">
      <DashboardPageHeader
        title={t('reviewProgress.title')}
      />

      <Card className="border-border/70">
        <CardContent className="space-y-4 p-3 sm:p-5 md:p-6">
          <h2 className="text-sm font-semibold">{t('reviewProgress.statusSummary')}</h2>
          <div className="flex flex-wrap items-end gap-2 sm:gap-3">
            <form data-analytics-id="review.progress.search" className="flex w-full min-w-0 gap-2 sm:flex-1" onSubmit={submitSearch}>
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={queryInput}
                  onChange={(event) => setQueryInput(event.target.value)}
                  placeholder={t('reviewProgress.searchPlaceholder')}
                  className="pl-9"
                  aria-label={t('reviewProgress.searchLabel')}
                />
              </div>
              <Button type="submit" variant="outline">{t('reviewProgress.searchAction')}</Button>
            </form>
            <div className="min-w-0 flex-1 sm:w-44 sm:flex-none">
              <Select
                value={search.type ?? 'ALL'}
                onValueChange={(value) => updateSearch({
                  subjectType: value === 'ALL' ? null : value as ReviewSubjectFilter,
                  page: 0,
                })}
              >
                <SelectTrigger data-analytics-id="review.progress.type.interact" aria-label={t('reviewProgress.typeFilter')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem data-analytics-id="review.progress.type" value="ALL">{t('reviewProgress.typeAll')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.type" value="SKILL_VERSION">{t('reviewProgress.typeSkill')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.type" value="SUITE_VERSION">{t('reviewProgress.typeSuite')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.type" value="SKILL_TRANSFER">{t('reviewProgress.typeTransfer')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.type" value="NAMESPACE_TRANSFER">{t('namespaceTransfer.requests')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 flex-1 sm:w-44 sm:flex-none">
              <Select
                value={search.status ?? 'ALL'}
                onValueChange={(value) => updateSearch({
                  status: value === 'ALL' ? null : value as ReviewStatus,
                  page: 0,
                })}
              >
                <SelectTrigger data-analytics-id="review.progress.status.interact" aria-label={t('reviewProgress.statusFilter')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem data-analytics-id="review.progress.status" value="ALL">{t('reviewProgress.statusAll')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.status" value="PENDING">{t('reviewProgress.statusPending')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.status" value="APPROVED">{t('reviewProgress.statusApproved')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.status" value="REJECTED">{t('reviewProgress.statusRejected')}</SelectItem>
                  <SelectItem data-analytics-id="review.progress.status" value="CANCELLED">{t('reviewCenter.status.CANCELLED')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!transfersOnly && progressQuery.data ? (
            <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label={t('reviewProgress.statusFilter')}>
              {([
                ['PENDING', progressQuery.data.statusCounts.pending, 'statusPending'],
                ['APPROVED', progressQuery.data.statusCounts.approved, 'statusApproved'],
                ['REJECTED', progressQuery.data.statusCounts.rejected, 'statusRejected'],
              ] as const).map(([status, count, labelKey]) => (
                <button data-analytics-id="review.progress.status"
                  key={status}
                  type="button"
                  aria-pressed={search.status === status}
                  onClick={() => updateSearch({
                    status: search.status === status ? null : status,
                    page: 0,
                  })}
                  className={cn(
                    'rounded-lg border border-border bg-background px-2 py-1.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring sm:px-3 sm:py-2',
                    search.status === status && 'border-primary/40 bg-primary/5',
                  )}
                >
                  <span className="mr-1.5 inline text-sm font-semibold tabular-nums text-foreground">{count}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`reviewProgress.${labelKey}`)}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          {!search.type && <RegistryPersonalWork status={search.status} q={search.q} />}
          {!transfersOnly && (progressQuery.isLoading ? (
            <div className="space-y-3" aria-label={t('reviewProgress.loading')}>
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-28 animate-shimmer rounded-xl" />
              ))}
            </div>
          ) : progressQuery.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 p-4 text-sm text-destructive">
              <p>{t('reviewProgress.error')}</p>
              <Button type="button" variant="outline" onClick={() => void progressQuery.refetch()}>{t('reviewCenter.retry')}</Button>
            </div>
          ) : progressQuery.data?.items.length ? (
            <ReviewList reviewer>
              {progressQuery.data.items.map((item) => (
                <ProgressItem
                  key={`${item.subjectType ?? 'SKILL_VERSION'}:${item.subjectId ?? item.skillId}:${item.skillVersion}`}
                  item={item}
                  expanded={expandedId === item.latestReviewTaskId}
                  onToggle={() => setExpandedId((current) => (
                    current === item.latestReviewTaskId ? null : item.latestReviewTaskId
                  ))}
                  locale={i18n.language}
                />
              ))}
            </ReviewList>
          ) : (
            showTransfers ? null : emptyResults
          ))}

          {showTransfers && <SkillTransferPanel view="OUTGOING" filters={transferFilters} selectedId={search.transfer}
            fallback={skillTransferOnly ? emptyResults : undefined} />}
          {(showNamespaceTransfers || search.namespaceTransfer) && <SkillTransferPanel space view="OUTGOING" filters={transferFilters}
            selectedId={search.namespaceTransfer}
            fallback={namespaceTransferOnly ? emptyResults : progressQuery.isSuccess && !progressQuery.data.items.length ?
              <p className="text-sm text-muted-foreground">{t('namespaceTransfer.empty')}</p> : undefined} />}

          {!transfersOnly && totalPages > 1 ? (
            <Pagination analyticsId="review.progress.paginate"
              page={page}
              totalPages={totalPages}
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

function ProgressItem({
  item,
  expanded,
  onToggle,
  locale,
}: {
  item: ReviewProgress
  expanded: boolean
  onToggle: () => void
  locale: string
}) {
  const { t } = useTranslation()
  const attemptsQuery = useMyReviewAttempts(expanded ? item.latestReviewTaskId : null)
  const status = item.latestStatus
  const isSuite = item.subjectType === 'SUITE_VERSION'
  const isMetadata = item.subjectType === 'SKILL_METADATA'
  const slug = item.subjectSlug || item.skillSlug || ''

  return (
    <>
      <ReviewListRow
        matter={t(isMetadata ? 'review.metadataChange' : isSuite ? 'reviewCenter.kind.SUITE_PUBLISH' : 'reviewCenter.kind.SKILL_VERSION')}
        status={status}
        person={item.latestReviewerName || item.latestReviewedAt ? <>
          {item.latestReviewerName || '—'}
          {item.latestReviewedAt && <p className="mt-1 text-xs text-muted-foreground">
            {t('reviewProgress.latestReviewed', { time: formatLocalDateTime(item.latestReviewedAt, locale) })}
          </p>}
        </> : undefined}
        content={<>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {isSuite ? <Link data-analytics-id="suite.workspace.open"
              to="/dashboard/suites/$namespace/$slug"
              params={{ namespace: item.namespace, slug }} search={{ version: item.skillVersion }}
              className="break-all font-semibold text-foreground underline-offset-4 hover:underline"
            >@{item.namespace}/{slug}</Link> : <Link data-analytics-id="skill.detail.open"
              to="/space/$namespace/$slug"
              params={{ namespace: item.namespace, slug }}
              search={{ returnTo: '/dashboard/review-progress' }}
              className="break-all font-semibold text-foreground underline-offset-4 hover:underline"
            >
              {skillLabel(item.namespace, slug)}
            </Link>}
            {!isMetadata && <span className="text-xs text-muted-foreground">v{item.skillVersion}</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{t('reviewProgress.latestSubmitted', { time: formatLocalDateTime(item.latestSubmittedAt, locale) })}</span>
            <span>{t('reviewProgress.attemptCount', { count: item.attemptCount })}</span>
          </div>
          {item.latestReviewComment ? (
            <p className="mt-1 line-clamp-2 text-sm text-foreground/85">{item.latestReviewComment}</p>
          ) : null}
        </>}
        actions={<>
          {(status === 'REJECTED' || status === 'CANCELLED') && !isSuite ? (
            <Link data-analytics-id="skill.resubmit.open"
              to="/dashboard/publish"
              search={reviewResubmitSearch(item)}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-2')}
            >
              <RotateCcw className="h-4 w-4" />
              {t('reviewProgress.resubmit')}
            </Link>
          ) : null}
          {(status === 'REJECTED' || status === 'CANCELLED') && isSuite ? <Link data-analytics-id="suite.workspace.open"
            to="/dashboard/suites/$namespace/$slug" params={{ namespace: item.namespace, slug }}
            search={{ version: item.skillVersion }} className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >{t('suite.view')}</Link> : null}
          <Button data-analytics-id="review.history.toggle"
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggle}
            aria-expanded={expanded}
            className="gap-2"
          >
            {t('reviewProgress.history')}
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </>}
      />
      {expanded ? (
        <TableRow className="bg-muted/30 hover:bg-muted/30"><TableCell colSpan={5} className="px-4 py-4 md:px-5">
          {attemptsQuery.isLoading ? (
            <div className="h-16 animate-shimmer rounded-lg" />
          ) : attemptsQuery.isError ? (
            <p className="text-sm text-destructive">{t('reviewProgress.historyError')}</p>
          ) : (
            <ReviewAttemptTimeline attempts={attemptsQuery.data ?? []} locale={locale} />
          )}
        </TableCell></TableRow>
      ) : null}
    </>
  )
}
