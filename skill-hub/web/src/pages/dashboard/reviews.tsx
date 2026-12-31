import { skillLabel } from '@/shared/lib/skill-label'
import { SkillTransferPanel } from '@/features/skill-transfer/skill-transfer-panel'
import { RegistryContributionWork } from '@/features/registry/registry-actions'
import { useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { useBatchReview, isBatchReviewTask } from '@/features/review/batch-review'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useMyNamespaces } from '@/shared/hooks/use-namespace-queries'
import { canManageNamespaceReviews } from '@/features/review/review-paths'
import { ReviewCenterFilterForm } from '@/features/review/review-center-filter-form'
import { DEFAULT_REVIEW_FILTERS, parseReviewCenterFilters, reviewCenterSearch, type ReviewCenterFilters } from '@/features/review/review-center-filters'
import { useReviewScopes } from '@/features/review/use-review-scopes'
import { useReviewList } from '@/features/review/use-review-list'
import { SkillAvatar } from '@/features/skill/skill-avatar'
import type { ReviewTask } from '@/api/types'
import { useAuth } from '@/features/auth/use-auth'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { Pagination } from '@/shared/components/pagination'
import { EmptyState } from '@/shared/components/empty-state'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { ReviewList, ReviewListRow } from '@/features/review/review-list'
import { ReviewResultsPanel } from '@/features/review/review-results-panel'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { ProfileReviewTable } from './profile-review-table'

const PAGE_SIZE = 20

export function reviewTaskKind(review: ReviewTask): string {
  if (review.reviewKind) return review.reviewKind
  if (review.subjectType === 'SUITE_VERSION') return 'SUITE_PUBLISH'
  if (review.subjectType === 'SKILL_METADATA') return review.requestedVisibility ? 'VISIBILITY_CHANGE' : 'AVATAR_CHANGE'
  return 'SKILL_VERSION'
}

/** One authorized queue, regardless of submission source or namespace entry point. */
export function ReviewsPage() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const search = useSearch({ from: '/dashboard/reviews' })
  const { hasRole, user } = useAuth()
  const namespacesQuery = useMyNamespaces()
  const namespaces = namespacesQuery.data ?? []
  const routeFilters = parseReviewCenterFilters(search)
  const canFilterQueue = hasRole('SKILL_ADMIN') || hasRole('SUPER_ADMIN') ||
    namespaces.some(ns => ns.type === 'TEAM' && canManageNamespaceReviews(ns.currentUserRole))
  if (!canFilterQueue || routeFilters.reviewKind.endsWith('_TRANSFER')) routeFilters.originType = 'ALL'
  if (!canFilterQueue || !['ALL', 'FIRST_PUBLISH', 'VERSION_UPDATE'].includes(routeFilters.reviewKind)) routeFilters.scanStatus = 'ALL'
  const [applied, setApplied] = useState<ReviewCenterFilters>(routeFilters)
  const [page, setPage] = useState(search.page ?? 0)
  const { q: routeQ, status: routeStatus, namespace: routeNamespace, reviewKind: routeKind, originType: routeOrigin, scanStatus: routeScan, sortDirection: routeSort } = routeFilters
  const routePage = search.page ?? 0
  const batch = useBatchReview(JSON.stringify([user?.userId, routeFilters, search.snapshotId, search.reviewView, search.memberQ]))

  useEffect(() => {
    const next = { q: routeQ, status: routeStatus, namespace: routeNamespace, reviewKind: routeKind, originType: routeOrigin, scanStatus: routeScan, sortDirection: routeSort }
    setApplied(next)
    setPage(routePage)
  }, [routeQ, routeStatus, routeNamespace, routeKind, routeOrigin, routeScan, routeSort, routePage])

  const isUserAdmin = hasRole('USER_ADMIN') || hasRole('SUPER_ADMIN')
  const canReviewSkills = canFilterQueue
  const profileMode = isUserAdmin && search.type === 'profile' && !search.transfer && !search.namespaceTransfer
  const skillTransferOnly = applied.reviewKind === 'SKILL_TRANSFER'
  const namespaceTransferOnly = applied.reviewKind === 'NAMESPACE_TRANSFER'
  const transferOnly = skillTransferOnly || namespaceTransferOnly
  const unfilteredSource = applied.originType === 'ALL' && applied.scanStatus === 'ALL'
  const showTransfers = skillTransferOnly || (unfilteredSource && applied.reviewKind === 'ALL')
  const showNamespaceTransfers = namespaceTransferOnly || (unfilteredSource && applied.reviewKind === 'ALL')
  const scopes = useReviewScopes(canReviewSkills && !profileMode)
  const scope = scopes.data?.find((item) => item.slug === applied.namespace)
  const scopePending = !scopes.data || (applied.namespace !== 'ALL' && !scope)
  const canQuery = canReviewSkills && !profileMode && !transferOnly && !scopePending
  const query = useReviewList(applied.status, applied.namespace === 'ALL' ? undefined : scope?.id,
    page, PAGE_SIZE, applied.sortDirection, canQuery,
    { q: applied.q.trim(), reviewKind: applied.reviewKind,
      ...(applied.originType === 'GROUPED' ? { groupByOrigin: true } : { originType: applied.originType }),
      ...(applied.scanStatus === 'ALL' ? {} : { scanStatus: applied.scanStatus }) })
  const options = [...new Map([...namespaces, ...(scopes.data ?? [])]
    .map(item => [item.slug, { value: item.slug, label: item.displayName || item.slug }])).values()]
  const selectedPersonalScope = applied.namespace !== 'ALL' && namespaces.some(item => item.slug === applied.namespace) && !scope
  const showSkillQueue = canReviewSkills && !transferOnly && (!scopes.data || !selectedPersonalScope)

  const applyNow = (filters: ReviewCenterFilters, nextPage = 0) => {
    const normalized = { ...filters, q: filters.q.trim() }
    setApplied(normalized)
    setPage(nextPage)
    void navigate({ to: '/dashboard/reviews', search: reviewCenterSearch(normalized, nextPage) })
    // A repeated query or reset must refresh the same key rather than silently reuse a stale result.
    if (canQuery && JSON.stringify(normalized) === JSON.stringify(applied) && nextPage === page) {
      void query.refetch()
    }
  }
  const apply = (filters: ReviewCenterFilters, nextPage = 0) => {
    if (JSON.stringify(filters) !== JSON.stringify(applied)) batch.guardFilter(() => applyNow(filters, nextPage))
    else applyNow(filters, nextPage)
  }
  const scrollKey = ['reviews', 'scroll', user?.userId, routeFilters, search.reviewView, search.snapshotId, search.memberQ, page]
  const restoreScroll = () => {
    const top = queryClient.getQueryData<number>(scrollKey)
    if (top !== undefined && document.getElementById('review-results')) {
      queryClient.removeQueries({ queryKey: scrollKey, exact: true })
      window.scrollTo({ top, behavior: 'instant' })
    }
  }
  useEffect(() => {
    if (query.data && !query.isFetching) restoreScroll()
  })
  const openReview = (review: ReviewTask) => {
    queryClient.setQueryData(scrollKey, window.scrollY)
    void navigate({ to: '/dashboard/reviews/$id', params: { id: String(review.id) }, search: reviewCenterSearch(applied, page) })
  }
  const formatDate = (value: string) => formatLocalDateTime(value, i18n.language)
  const renderObject = (review: ReviewTask) => {
    const slug = review.subjectSlug || review.skillSlug || ''
    const name = review.displayName || slug
    return <div className="flex min-w-0 gap-3">
      <SkillAvatar name={name} seed={`${review.namespace}/${slug}`} size="h-8 w-8 text-xs" />
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold">{name || t('reviewCenter.unknownObject')}</p>
        <p className="mt-1 break-all text-xs text-muted-foreground">{review.subjectType === 'SUITE_VERSION' ? `@${review.namespace}/${slug}` : skillLabel(review.namespace, slug)}</p>
        <p className="mt-1 break-words text-xs text-muted-foreground">{t(review.subjectType === 'SUITE_VERSION' ? 'suite.resourceTypeSuite' : 'suite.resourceTypeSkill')}{review.version ? ` · ${review.version}` : ''}</p>
      </div>
    </div>
  }
  const renderMatter = (review: ReviewTask) => {
    const kind = reviewTaskKind(review)
    return t(kind === 'AVATAR_CHANGE' && review.avatarRemoval ? 'reviewCenter.kind.AVATAR_REMOVAL' : `reviewCenter.kind.${kind}`)
  }

  return <div className="space-y-4 sm:space-y-6">
    <DashboardPageHeader title={t('reviewCenter.title')}
      actions={isUserAdmin ? <Link to="/dashboard/reviews" search={profileMode ? {} : { type: 'profile' }} className={buttonVariants({ variant: 'outline' })}>{t(profileMode ? 'reviewCenter.skillQueue' : 'reviewCenter.profileQueue')}</Link> : null} />
    {profileMode ? <ProfileReviewTable /> : <div className="space-y-4 sm:space-y-6">
      <ReviewCenterFilterForm value={applied} namespaces={options} namespaceLoading={!options.length && (scopes.isLoading || namespacesQuery.isLoading)}
        kinds={canReviewSkills ? undefined : ['ALL', 'SKILL_TRANSFER', 'NAMESPACE_TRANSFER']} onChange={apply} onReset={() => apply({ ...DEFAULT_REVIEW_FILTERS })} />
      {(showTransfers || search.transfer) && <SkillTransferPanel view="INCOMING" selectedId={search.transfer}
        filters={{ q: applied.q, status: applied.status, namespace: applied.namespace }}
        fallback={skillTransferOnly ? <Card><EmptyState title={t('reviewCenter.empty')} /></Card> : undefined} />}
      {(showNamespaceTransfers || search.namespaceTransfer) && <SkillTransferPanel space view="INCOMING" selectedId={search.namespaceTransfer}
        filters={{ q: applied.q, status: applied.status, namespace: applied.namespace }}
        fallback={namespaceTransferOnly || !showSkillQueue ? <Card><EmptyState title={t('namespaceTransfer.empty')} /></Card> : undefined} />}
      {unfilteredSource && applied.reviewKind === 'ALL' && (applied.status === 'ALL' || applied.status === 'PENDING') &&
        <RegistryContributionWork q={applied.q} namespace={applied.namespace} />}
      {showSkillQueue && scopes.isError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><p className="text-destructive">{t('reviewCenter.scopeFailed')}</p><Button type="button" size="sm" variant="outline" onClick={() => void scopes.refetch()}>{t('reviewCenter.retry')}</Button></div>}
      {batch.dialogs}
      {showSkillQueue && <ReviewResultsPanel selected={batch.selected.length > 0} busy={query.isFetching} header={batch.toolbar ?? <>
          <h2 className="text-sm font-medium">{query.isLoading || scopePending ? t('reviewCenter.loading') : query.isError ? t('reviewCenter.results') : t('reviewCenter.resultsCount', { count: query.data?.totalElements ?? 0 })}</h2>
          <Select value={applied.sortDirection} onValueChange={(sortDirection) => apply({ ...applied, sortDirection: sortDirection === 'ASC' ? 'ASC' : 'DESC' })}>
            <SelectTrigger aria-label={t('reviewCenter.sortLabel')} className="h-9 w-36 border-0 bg-transparent text-xs shadow-none"><SelectValue /></SelectTrigger>
            <SelectContent className="min-w-0 w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-trigger-width)]"><SelectItem value="DESC">{t('reviewCenter.newest')}</SelectItem><SelectItem value="ASC">{t('reviewCenter.oldest')}</SelectItem></SelectContent>
          </Select>
        </>}>
        {!scopes.isLoading && !scopes.isError && applied.namespace !== 'ALL' && !scope ? <Card className="space-y-3 p-6" role="alert"><p>{t('reviewCenter.scopeFailed')}</p><Button type="button" variant="outline" onClick={() => void scopes.refetch()}>{t('reviewCenter.retry')}</Button></Card>
          : scopes.isError ? null : query.isError ? <Card className="space-y-3 p-6" role="alert"><p>{t('reviewCenter.loadFailed')}</p><Button type="button" variant="outline" onClick={() => void query.refetch()}>{t('reviewCenter.retry')}</Button></Card>
            : query.isLoading || scopePending ? <div className="space-y-3" aria-label={t('reviewCenter.loading')}>{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-20 animate-shimmer rounded-lg" />)}</div>
              : !query.data?.items.length ? <EmptyState
                  title={t(query.data?.totalElements && page > 0 ? 'reviewCenter.pageEmpty' : 'reviewCenter.empty')}
                  action={<Button type="button" size="sm" variant="outline" onClick={() => query.data?.totalElements && page > 0 ? apply(applied, 0) : apply({ ...DEFAULT_REVIEW_FILTERS })}>{t(query.data?.totalElements && page > 0 ? 'reviewCenter.firstPage' : 'reviewCenter.filters.reset')}</Button>}
                />
                : <>
                  <ReviewList selection={
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      aria-label={t('reviewBatch.selectPage')}
                      disabled={batch.busy || !query.data.items.some(isBatchReviewTask)}
                      checked={query.data.items.some(isBatchReviewTask) && query.data.items.filter(isBatchReviewTask)
                        .every(task => batch.selected.some(item => item.id === task.id))}
                      ref={input => {
                        if (input) input.indeterminate = query.data.items.some(task => batch.selected.some(item => item.id === task.id))
                          && !query.data.items.filter(isBatchReviewTask).every(task => batch.selected.some(item => item.id === task.id))
                      }}
                      onChange={() => batch.selectPage(query.data.items)}
                    />
                  }>
                    {query.data.items.map((review, index, rows) => <Fragment key={review.id}>
                      {applied.originType === 'GROUPED' && (!index || rows[index - 1].originType !== review.originType) &&
                        <tr><th colSpan={5} className="bg-muted/50 px-3 py-2 text-left text-xs">{t(`reviewCenter.origin.${review.originType || 'USER'}`)}</th></tr>}
                      <ReviewListRow
                        selected={batch.selected.some(item => item.id === review.id)}
                        selection={batch.checkbox(review)}
                        matter={renderMatter(review)}
                        status={review.status}
                        person={<>
                          {review.submittedByName || review.submittedBy || '—'}
                          <p className="mt-1 text-xs text-muted-foreground">{formatDate(review.submittedAt)}</p>
                        </>}
                        content={<>
                          {renderObject(review)}
                          {review.summary && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{review.summary}</p>}
                          {applied.originType === 'ALL' && <p className="mt-1 text-xs text-muted-foreground">{t(`reviewCenter.origin.${review.originType || 'USER'}`)}</p>}
                          {review.decisionMethod && <p className="mt-1 text-xs text-muted-foreground">
                            {t(`review.decisionMethod.${review.decisionMethod}`)}
                          </p>}
                        </>}
                        actions={<Button data-analytics-id="review.detail.open" variant="ghost" size="icon"
                          title={t('reviewCenter.open')} aria-label={t('reviewCenter.open')} onClick={() => openReview(review)}>
                          <Eye className="h-4 w-4" />
                        </Button>}
                      />
                    </Fragment>)}
                  </ReviewList>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 border-t px-4 pt-2 text-xs text-muted-foreground sm:pt-0"><p>{t('reviewCenter.pageSummary', { total: query.data.totalElements, page: page + 1 })}</p><Pagination analyticsId="review.list.paginate" page={page} totalPages={Math.max(query.data.totalPages, 1)} onPageChange={nextPage => apply(applied, nextPage)} /></div>
                </>}
      </ReviewResultsPanel>}
    </div>}
  </div>
}
