import './namespace-tables.css'
import { useAuth } from '@/features/auth/use-auth'
import { DefaultTeam } from '@/features/admin/default-team'
import { namespaceRoleLabel } from '@/shared/lib/namespace-role-label'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminNamespace, NamespaceMember, NamespaceRole } from '@/api/types'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { toast } from '@/shared/lib/toast'
import { EmptyState } from '@/shared/components/empty-state'
import { Button } from '@/shared/ui/button'
import { ListStatusIcon } from '@/shared/components/list-status-icon'
import { Card } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { Textarea } from '@/shared/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  normalizeSelectValue,
} from '@/shared/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui/table'
import { ConfirmDialog } from '@/shared/components/confirm-dialog'
import { Pagination } from '@/shared/components/pagination'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog'
import {
  useAddAdminNamespaceMember,
  useAdminNamespace,
  useAdminNamespaceLifecycleAction,
  useAdminNamespaceMemberCandidates,
  useAdminNamespaceMembers,
  useAdminNamespaces,
  useRemoveAdminNamespaceMember,
  useTransferAdminNamespaceOwnership,
  useUpdateAdminNamespaceMemberRole,
} from '@/features/admin/use-admin-namespaces'

const PAGE_SIZE = 20
const MEMBER_PAGE_SIZE = 10
const ALL_FILTER_VALUE = '__all__'
const EMPTY_NAMESPACES: AdminNamespace[] = []
const EMPTY_MEMBERS: NamespaceMember[] = []

type PendingLifecycleAction = {
  slug: string
  name: string
  action: 'freeze' | 'unfreeze' | 'archive' | 'restore'
}

type PendingRemoval = {
  slug: string
  userId: string
}

type AddMemberDialogState = {
  open: boolean
  slug: string
  userId: string
  role: Exclude<NamespaceRole, 'OWNER'> | string
  search: string
}

type TransferDialogState = {
  open: boolean
  slug: string
  selectedUserId: string
  confirmSlug: string
}

function statusLabel(t: (key: string) => string, status: string) {
  if (status === 'FROZEN') return t('namespaceStatus.frozen')
  if (status === 'ARCHIVED') return t('namespaceStatus.archived')
  return t('namespaceStatus.active')
}

function namespaceTypeLabel(t: (key: string) => string, type: string) {
  if (type === 'CATALOG') return t('adminNamespaces.typeCatalog')
  return type === 'GLOBAL' ? t('adminNamespaces.typeGlobal') : t('adminNamespaces.typeTeam')
}

function displayRole(t: (key: string) => string, role?: string) {
  return role ? namespaceRoleLabel(t, role) : t('adminNamespaces.noMembership')
}

export function AdminNamespacesPage() {
  const { t, i18n } = useTranslation()
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [page, setPage] = useState(0)
  const detailsHeading = useRef<HTMLDivElement>(null)
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)
  const [memberPage, setMemberPage] = useState(0)
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>({})
  const [pendingLifecycleAction, setPendingLifecycleAction] = useState<PendingLifecycleAction | null>(null)
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null)
  const [lifecycleReason, setLifecycleReason] = useState('')
  const [addMemberDialog, setAddMemberDialog] = useState<AddMemberDialogState>({
    open: false,
    slug: '',
    userId: '',
    role: 'MEMBER',
    search: '',
  })
  const [transferDialog, setTransferDialog] = useState<TransferDialogState>({
    open: false,
    slug: '',
    selectedUserId: '',
    confirmSlug: '',
  })

  const namespacesQuery = useAdminNamespaces({
    keyword,
    status: statusFilter || undefined,
    type: typeFilter || undefined,
    page,
    size: PAGE_SIZE,
  })
  const selectedNamespaceQuery = useAdminNamespace(selectedSlug ?? '')
  const membersQuery = useAdminNamespaceMembers(selectedSlug ?? '', memberPage, MEMBER_PAGE_SIZE)
  const candidatesQuery = useAdminNamespaceMemberCandidates(
    addMemberDialog.slug,
    addMemberDialog.search,
    addMemberDialog.open && addMemberDialog.search.trim().length >= 2,
  )

  const lifecycleMutation = useAdminNamespaceLifecycleAction()
  const addMemberMutation = useAddAdminNamespaceMember()
  const updateRoleMutation = useUpdateAdminNamespaceMemberRole()
  const removeMemberMutation = useRemoveAdminNamespaceMember()
  const transferMutation = useTransferAdminNamespaceOwnership()

  const namespaces = namespacesQuery.data?.items ?? EMPTY_NAMESPACES
  const selectedNamespace = selectedNamespaceQuery.data ?? namespaces.find((item) => item.slug === selectedSlug) ?? null
  const members = membersQuery.data?.items ?? EMPTY_MEMBERS
  const totalMembers = membersQuery.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil((namespacesQuery.data?.total ?? 0) / PAGE_SIZE))
  const memberTotalPages = Math.max(1, Math.ceil(totalMembers / MEMBER_PAGE_SIZE))

  useEffect(() => {
    setPage(0)
  }, [keyword, statusFilter, typeFilter])

  useEffect(() => {
    if (!namespacesQuery.isFetching && !namespaces.some(item => item.slug === selectedSlug)) {
      setSelectedSlug(namespaces[0]?.slug ?? null)
    }
  }, [selectedSlug, namespaces, namespacesQuery.isFetching])

  useEffect(() => {
    setMemberPage(0)
    setDraftRoles({})
  }, [selectedSlug])

  const stats = namespacesQuery.data?.stats
  const { user } = useAuth()
  const transferCandidates = useMemo(
    () => members.filter((member) => member.role !== 'OWNER' && member.userId !== user?.userId),
    [members, user?.userId],
  )

  const applySearch = () => {
    setKeyword(keywordInput.trim())
  }

  const clearSearch = () => {
    setKeywordInput('')
    setKeyword('')
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      applySearch()
    }
  }

  const openAddMemberDialog = (namespace: AdminNamespace) => {
    setAddMemberDialog({
      open: true,
      slug: namespace.slug,
      userId: '',
      role: 'MEMBER',
      search: '',
    })
  }

  const closeAddMemberDialog = () => {
    setAddMemberDialog({
      open: false,
      slug: '',
      userId: '',
      role: 'MEMBER',
      search: '',
    })
  }

  const openTransferDialog = (namespace: AdminNamespace) => {
    setTransferDialog({
      open: true,
      slug: namespace.slug,
      selectedUserId: '',
      confirmSlug: '',
    })
  }

  const closeTransferDialog = () => {
    setTransferDialog({
      open: false,
      slug: '',
      selectedUserId: '',
      confirmSlug: '',
    })
  }

  const updateDraftRole = (userId: string, role: string) => {
    setDraftRoles((current) => ({ ...current, [userId]: role }))
  }

  const saveMemberRole = async (member: NamespaceMember) => {
    if (!selectedSlug) return
    const nextRole = draftRoles[member.userId] ?? member.role
    if (nextRole === member.role) return
    try {
      await updateRoleMutation.mutateAsync({ slug: selectedSlug, userId: member.userId, role: nextRole })
      setDraftRoles((current) => {
        const next = { ...current }
        delete next[member.userId]
        return next
      })
      toast.success(t('adminNamespaces.memberRoleUpdated'), t('members.updateRoleSuccessDescription', { userId: member.userId, role: nextRole }))
    } catch (error) {
      toast.error(t('members.updateRoleErrorTitle'), error instanceof Error ? error.message : '')
    }
  }

  const addMember = async () => {
    if (!addMemberDialog.slug || !addMemberDialog.userId.trim()) {
      toast.error(t('members.userIdRequired'))
      return
    }
    try {
      await addMemberMutation.mutateAsync({
        slug: addMemberDialog.slug,
        userId: addMemberDialog.userId,
        role: addMemberDialog.role,
      })
      toast.success(t('members.addSuccessTitle'), t('members.addSuccessDescription', { userId: addMemberDialog.userId }))
      closeAddMemberDialog()
    } catch (error) {
      toast.error(t('members.addErrorTitle'), error instanceof Error ? error.message : '')
    }
  }

  const removeMember = async () => {
    if (!pendingRemoval) return
    try {
      await removeMemberMutation.mutateAsync(pendingRemoval)
      toast.success(t('members.removeSuccessTitle'), t('members.removeSuccessDescription', { userId: pendingRemoval.userId }))
      setPendingRemoval(null)
    } catch (error) {
      toast.error(t('members.removeErrorTitle'), error instanceof Error ? error.message : '')
      throw error
    }
  }

  const transferOwnership = async () => {
    if (!transferDialog.slug || !transferDialog.selectedUserId) return
    try {
      await transferMutation.mutateAsync({
        slug: transferDialog.slug,
        newOwnerUserId: transferDialog.selectedUserId,
      })
      toast.success(t('members.transferSuccessTitle'), t('members.transferSuccessDescription'))
      closeTransferDialog()
    } catch (error) {
      toast.error(t('members.transferErrorTitle'), error instanceof Error ? error.message : '')
    }
  }

  const selectNamespace = (slug: string) => {
    setSelectedSlug(slug)
    if (window.matchMedia('(max-width: 1279px)').matches) {
      requestAnimationFrame(() => {
        detailsHeading.current?.focus({ preventScroll: true })
        detailsHeading.current?.scrollIntoView({ block: 'start' })
      })
    }
  }

  const openLifecycleAction = (namespace: AdminNamespace, action: PendingLifecycleAction['action']) => {
    setLifecycleReason('')
    setPendingLifecycleAction({ slug: namespace.slug, name: namespace.displayName, action })
  }

  const runLifecycleAction = async () => {
    if (!pendingLifecycleAction) return
    try {
      await lifecycleMutation.mutateAsync({
        slug: pendingLifecycleAction.slug,
        action: pendingLifecycleAction.action,
        reason: lifecycleReason,
      })
      toast.success(
        t(`adminNamespaces.${pendingLifecycleAction.action}SuccessTitle`),
        t(`adminNamespaces.${pendingLifecycleAction.action}SuccessDescription`, { name: pendingLifecycleAction.name }),
      )
      setPendingLifecycleAction(null)
      setLifecycleReason('')
    } catch (error) {
      toast.error(t(`adminNamespaces.${pendingLifecycleAction.action}ErrorTitle`), error instanceof Error ? error.message : '')
    }
  }

  return (
    <div className="space-y-8 animate-fade-up">
      <div>
        <DashboardPageHeader title={t('adminNamespaces.title')} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard label={t('adminNamespaces.statTotal')} value={stats?.total ?? 0} />
        <StatCard label={t('adminNamespaces.statActive')} value={stats?.active ?? 0} tone="success" />
        <StatCard label={t('adminNamespaces.statFrozen')} value={stats?.frozen ?? 0} tone="warning" />
        <StatCard label={t('adminNamespaces.statArchived')} value={stats?.archived ?? 0} tone="muted" />
      </div>

      <Card className="p-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_180px_180px]">
          <div className="space-y-2">
            <Label htmlFor="admin-namespace-search">{t('adminNamespaces.searchLabel')}</Label>
            <div className="flex gap-2">
              <Input data-analytics-id="admin.namespace.search"
                className="min-w-0"
                id="admin-namespace-search"
                placeholder={t('adminNamespaces.searchPlaceholder')}
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
              <Button data-analytics-id="admin.namespace.search" type="button" onClick={applySearch}>{t('adminNamespaces.searchAction')}</Button>
              <Button data-analytics-id="admin.namespace.clear" type="button" variant="outline" onClick={clearSearch} disabled={!keywordInput && !keyword}>
                {t('adminNamespaces.clearSearch')}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('adminNamespaces.statusFilter')}</Label>
            <Select
              value={normalizeSelectValue(statusFilter) ?? ALL_FILTER_VALUE}
              onValueChange={(value) => setStatusFilter(value === ALL_FILTER_VALUE ? '' : value)}
            >
              <SelectTrigger data-analytics-id="admin.namespace.status.interact"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem data-analytics-id="admin.namespace.status.filter" value={ALL_FILTER_VALUE}>{t('adminNamespaces.filterAll')}</SelectItem>
                <SelectItem data-analytics-id="admin.namespace.status.filter" value="ACTIVE">{t('namespaceStatus.active')}</SelectItem>
                <SelectItem data-analytics-id="admin.namespace.status.filter" value="FROZEN">{t('namespaceStatus.frozen')}</SelectItem>
                <SelectItem data-analytics-id="admin.namespace.status.filter" value="ARCHIVED">{t('namespaceStatus.archived')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{t('adminNamespaces.typeFilter')}</Label>
            <Select
              value={normalizeSelectValue(typeFilter) ?? ALL_FILTER_VALUE}
              onValueChange={(value) => setTypeFilter(value === ALL_FILTER_VALUE ? '' : value)}
            >
              <SelectTrigger data-analytics-id="admin.namespace.type.interact"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem data-analytics-id="admin.namespace.type.filter" value={ALL_FILTER_VALUE}>{t('adminNamespaces.filterAll')}</SelectItem>
                <SelectItem data-analytics-id="admin.namespace.type.filter" value="GLOBAL">{t('adminNamespaces.typeGlobal')}</SelectItem>
                <SelectItem data-analytics-id="admin.namespace.type.filter" value="TEAM">{t('adminNamespaces.typeTeam')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(24rem,0.88fr)]">
        <Card data-density="compact" className="min-w-0 overflow-hidden">
          {namespacesQuery.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 p-4">
              <p className="text-sm text-destructive">{t('list.loadFailed')}</p>
              <Button variant="outline" onClick={() => void namespacesQuery.refetch()}>{t('reviewCenter.retry')}</Button>
            </div>
          ) : namespacesQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-14 animate-shimmer rounded-lg" />
              ))}
            </div>
          ) : namespaces.length === 0 ? (
            <EmptyState title={t('adminNamespaces.empty')} action={(keyword || statusFilter || typeFilter) && (
              <Button variant="outline" size="sm" onClick={() => {
                setKeywordInput('')
                setKeyword('')
                setStatusFilter('')
                setTypeFilter('')
                setPage(0)
              }}>{t('list.clearFilters')}</Button>
            )} />
          ) : (
            <>
              <Table className="table-fixed">
                <TableHeader className="whitespace-nowrap max-sm:sr-only">
                  <TableRow>
                    <TableHead scope="col">{t('adminNamespaces.colNamespace')}</TableHead>
                    <TableHead scope="col" className="w-[26%]">{t('adminNamespaces.colCode')}</TableHead>
                    <TableHead scope="col" className="w-28">{t('adminNamespaces.colUpdated')}</TableHead>
                    <TableHead scope="col" className="w-14 text-center">{t('adminNamespaces.colStatus')}</TableHead>
                    <TableHead scope="col" className="w-24 text-right">{t('adminNamespaces.colActions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {namespaces.map((namespace) => (
                    <TableRow
                      key={namespace.slug}
                      data-analytics-id="admin.namespace.open"
                      tabIndex={0}
                      aria-controls="admin-namespace-details"
                      aria-selected={selectedSlug === namespace.slug}
                      className="namespace-option cursor-pointer hover:bg-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:items-center max-sm:px-3 max-sm:py-2"
                      onClick={event => {
                        if (event.target instanceof Element && event.target.closest('button')) return
                        selectNamespace(namespace.slug)
                      }}
                      onKeyDown={event => {
                        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
                        event.preventDefault()
                        selectNamespace(namespace.slug)
                      }}
                    >
                      <TableCell className="pl-3 font-medium max-sm:col-span-3 max-sm:p-1">
                        <span title={namespace.displayName} className="line-clamp-2 [overflow-wrap:anywhere]">{namespace.displayName}</span>
                      </TableCell>
                      <TableCell className="max-sm:col-span-3 max-sm:p-1">
                        <span className="line-clamp-2 font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]" title={namespace.slug}>{namespace.slug}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground max-sm:p-1">
                        <span className="mr-1 hidden min-[420px]:max-sm:inline">{t('adminNamespaces.colUpdated')}</span>
                        {formatLocalDateTime(namespace.updatedAt, i18n.language, { dateStyle: 'medium' })}
                      </TableCell>
                      <TableCell className="text-center max-sm:p-1">
                        <ListStatusIcon
                          kind={namespace.status === 'FROZEN' ? 'frozen' : namespace.status === 'ARCHIVED' ? 'archived' : 'active'}
                          label={statusLabel(t, namespace.status)}
                        />
                      </TableCell>
                      <TableCell className="max-sm:p-1">
                        <div className="flex flex-wrap justify-end [&>button]:px-1.5">
                          {namespace.permissions.canFreeze && (
                            <Button data-analytics-id="admin.namespace.freeze" variant="ghost" size="sm"
                              onClick={() => openLifecycleAction(namespace, 'freeze')}>{t('myNamespaces.freeze')}</Button>
                          )}
                          {namespace.permissions.canUnfreeze && (
                            <Button data-analytics-id="admin.namespace.unfreeze" variant="ghost" size="sm"
                              onClick={() => openLifecycleAction(namespace, 'unfreeze')}>{t('myNamespaces.unfreeze')}</Button>
                          )}
                          {namespace.permissions.canArchive && (
                            <Button data-analytics-id="admin.namespace.archive" variant="ghost" size="sm"
                              onClick={() => openLifecycleAction(namespace, 'archive')}>{t('myNamespaces.archive')}</Button>
                          )}
                          {namespace.permissions.canRestore && (
                            <Button data-analytics-id="admin.namespace.restore" variant="ghost" size="sm"
                              onClick={() => openLifecycleAction(namespace, 'restore')}>{t('myNamespaces.restore')}</Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {totalPages > 1 ? <Pagination analyticsId="admin.namespace.paginate" page={page} totalPages={totalPages} onPageChange={setPage} /> : null}
            </>
          )}
        </Card>

        <Card id="admin-namespace-details" className="min-w-0 p-4">
          {!selectedNamespace ? (
            <div className="py-20 text-center text-muted-foreground">{t('adminNamespaces.selectNamespace')}</div>
          ) : (
            <div className="space-y-4">
              <div ref={detailsHeading} tabIndex={-1} className="scroll-mt-20"><NamespaceDetailHeader namespace={selectedNamespace} t={t} i18nLanguage={i18n.language} /></div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/60 p-3 sm:grid-cols-4">
                <SmallFact label={t('adminNamespaces.members')} value={selectedNamespace.stats.memberCount} />
                <SmallFact label={t('adminNamespaces.skills')} value={selectedNamespace.stats.skillCount} />
                <SmallFact label={t('adminNamespaces.currentRole')} value={displayRole(t, selectedNamespace.permissions.currentUserRole)} />
                <SmallFact label={t('adminNamespaces.platformOverride')} value={selectedNamespace.permissions.platformOverride ? t('adminNamespaces.yes') : t('adminNamespaces.no')} />
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="font-heading text-base font-semibold">{t('adminNamespaces.membersTitle')}</h2>
                  <div className="flex flex-wrap gap-2">
                    {selectedNamespace.permissions.canManageMembers &&
                      <DefaultTeam key={selectedNamespace.slug} slug={selectedNamespace.slug} />}
                    {selectedNamespace.permissions.canTransferOwnership && <Button data-analytics-id="admin.namespace.transfer"
                      variant="outline"
                      size="sm"
                      onClick={() => openTransferDialog(selectedNamespace)}
                    >
                      {t('members.transferOwnership')}
                    </Button>}
                    {selectedNamespace.permissions.canManageMembers && <Button data-analytics-id="admin.namespace.member.open"
                      size="sm"
                      onClick={() => openAddMemberDialog(selectedNamespace)}
                    >
                      {t('members.addMember')}
                    </Button>}
                  </div>
                </div>

                <MembersTable
                  members={members}
                  canManageMembers={selectedNamespace.permissions.canManageMembers}
                  draftRoles={draftRoles}
                  onDraftRoleChange={updateDraftRole}
                  onSaveRole={saveMemberRole}
                  onRemove={(member) => setPendingRemoval({ slug: selectedNamespace.slug, userId: member.userId })}
                  t={t}
                  i18nLanguage={i18n.language}
                />
                {memberTotalPages > 1 ? <Pagination analyticsId="admin.namespace.member.paginate" page={memberPage} totalPages={memberTotalPages} onPageChange={setMemberPage} /> : null}
              </div>
            </div>
          )}
        </Card>
      </div>

      <Dialog open={addMemberDialog.open} onOpenChange={(open) => (open ? setAddMemberDialog((current) => ({ ...current, open })) : closeAddMemberDialog())}>
        <DialogContent closeAnalyticsId="admin.namespace.member.cancel">
          <DialogHeader>
            <DialogTitle>{t('members.addDialogTitle')}</DialogTitle>
            <DialogDescription>{t('members.addDialogDescription')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('members.searchLabel')}</Label>
              <Input data-analytics-id="admin.namespace.member.search"
                value={addMemberDialog.search}
                placeholder={t('members.searchPlaceholder')}
                onChange={(event) => setAddMemberDialog((current) => ({ ...current, search: event.target.value }))}
              />
              {candidatesQuery.data && candidatesQuery.data.length > 0 ? (
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-border/60 p-2">
                  {candidatesQuery.data.map((candidate) => (
                    <button data-analytics-id="admin.namespace.member.select"
                      key={candidate.userId}
                      type="button"
                      className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-secondary"
                      onClick={() => setAddMemberDialog((current) => ({ ...current, userId: candidate.userId }))}
                    >
                      <div className="font-medium">{candidate.displayName || candidate.userId}</div>
                      <div className="text-xs text-muted-foreground">{candidate.email || candidate.userId}</div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>{t('members.manualUserIdLabel')}</Label>
              <Input
                value={addMemberDialog.userId}
                placeholder={t('members.manualUserIdPlaceholder')}
                onChange={(event) => setAddMemberDialog((current) => ({ ...current, userId: event.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('members.roleLabel')}</Label>
              <Select value={addMemberDialog.role} onValueChange={(role) => setAddMemberDialog((current) => ({ ...current, role }))}>
                <SelectTrigger data-analytics-id="admin.namespace.member.role.interact"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem data-analytics-id="admin.namespace.member.role.member" value="MEMBER">{t('members.roleMember')}</SelectItem>
                  <SelectItem data-analytics-id="admin.namespace.member.role.admin" value="ADMIN">{t('members.roleAdmin')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button data-analytics-id="admin.namespace.member.cancel" type="button" variant="outline" onClick={closeAddMemberDialog}>{t('dialog.cancel')}</Button>
            <Button data-analytics-id="admin.namespace.member.add" type="button" disabled={addMemberMutation.isPending} onClick={addMember}>{t('members.addMember')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={transferDialog.open} onOpenChange={(open) => (open ? setTransferDialog((current) => ({ ...current, open })) : closeTransferDialog())}>
        <DialogContent closeAnalyticsId="admin.namespace.transfer.cancel">
          <DialogHeader>
            <DialogTitle>{t('members.transferDialogTitle')}</DialogTitle>
            <DialogDescription>{t('members.transferDialogDescription')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
              {t('members.transferWarning')}
            </div>
            <div className="space-y-2">
              <Label>{t('members.transferNewOwnerLabel')}</Label>
              <Select
                value={transferDialog.selectedUserId}
                onValueChange={(selectedUserId) => setTransferDialog((current) => ({ ...current, selectedUserId }))}
              >
                <SelectTrigger data-analytics-id="admin.namespace.ownership.interact"><SelectValue placeholder={t('members.transferSelectPlaceholder')} /></SelectTrigger>
                <SelectContent>
                  {transferCandidates.map((candidate) => (
                    <SelectItem data-analytics-id="admin.namespace.ownership.select" key={candidate.userId} value={candidate.userId}>
                      {candidate.displayName || candidate.userId} ({namespaceRoleLabel(t, candidate.role)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t('members.transferConfirmSlugPrompt')}</Label>
              <Input
                value={transferDialog.confirmSlug}
                placeholder={transferDialog.slug}
                onChange={(event) => setTransferDialog((current) => ({ ...current, confirmSlug: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button data-analytics-id="admin.namespace.transfer.cancel" type="button" variant="outline" onClick={closeTransferDialog}>{t('dialog.cancel')}</Button>
            <Button data-analytics-id="admin.namespace.transfer.confirm"
              type="button"
              variant="destructive"
              disabled={!transferDialog.selectedUserId || transferDialog.confirmSlug !== transferDialog.slug || transferMutation.isPending}
              onClick={transferOwnership}
            >
              {t(transferMutation.isPending ? 'members.transferring' : 'dialog.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog confirmAnalyticsId="admin.namespace.member.remove.confirm" cancelAnalyticsId="admin.namespace.member.remove.cancel"
        open={!!pendingRemoval}
        onOpenChange={(open) => {
          if (!open) setPendingRemoval(null)
        }}
        title={t('members.removeConfirmTitle')}
        description={pendingRemoval ? t('members.removeConfirmDescription', { userId: pendingRemoval.userId }) : ''}
        variant="destructive"
        onConfirm={removeMember}
      />

      <Dialog
        open={!!pendingLifecycleAction}
        onOpenChange={(open) => {
          if (!open) {
            setPendingLifecycleAction(null)
            setLifecycleReason('')
          }
        }}
      >
        <DialogContent closeAnalyticsId={pendingLifecycleAction?.action === 'freeze' ? 'admin.namespace.freeze.cancel' : pendingLifecycleAction?.action === 'unfreeze' ? 'admin.namespace.unfreeze.cancel' : pendingLifecycleAction?.action === 'archive' ? 'admin.namespace.archive.cancel' : 'admin.namespace.restore.cancel'}>
          <DialogHeader>
            <DialogTitle>{pendingLifecycleAction ? t(`adminNamespaces.${pendingLifecycleAction.action}ConfirmTitle`) : ''}</DialogTitle>
            <DialogDescription>
              {pendingLifecycleAction ? t(`adminNamespaces.${pendingLifecycleAction.action}ConfirmDescription`, { name: pendingLifecycleAction.name }) : ''}
            </DialogDescription>
          </DialogHeader>
          {pendingLifecycleAction?.action === 'freeze' || pendingLifecycleAction?.action === 'archive' ? (
            <div className="space-y-2">
              <Label>{t('adminNamespaces.reasonLabel')}</Label>
              <Textarea
                value={lifecycleReason}
                placeholder={t('adminNamespaces.reasonPlaceholder')}
                onChange={(event) => setLifecycleReason(event.target.value)}
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button data-analytics-id={pendingLifecycleAction?.action === 'freeze' ? 'admin.namespace.freeze.cancel' : pendingLifecycleAction?.action === 'unfreeze' ? 'admin.namespace.unfreeze.cancel' : pendingLifecycleAction?.action === 'archive' ? 'admin.namespace.archive.cancel' : 'admin.namespace.restore.cancel'} type="button" variant="outline" onClick={() => setPendingLifecycleAction(null)}>{t('dialog.cancel')}</Button>
            <Button data-analytics-id={pendingLifecycleAction?.action === 'freeze' ? 'admin.namespace.freeze.confirm' : pendingLifecycleAction?.action === 'unfreeze' ? 'admin.namespace.unfreeze.confirm' : pendingLifecycleAction?.action === 'archive' ? 'admin.namespace.archive.confirm' : 'admin.namespace.restore.confirm'}
              type="button"
              variant={pendingLifecycleAction?.action === 'archive' ? 'destructive' : 'default'}
              disabled={lifecycleMutation.isPending}
              onClick={runLifecycleAction}
            >
              {t('dialog.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StatCard({ label, value, tone = 'default' }: { label: string; value: number; tone?: 'default' | 'success' | 'warning' | 'muted' }) {
  const toneClassName = tone === 'success'
    ? 'text-emerald-500'
    : tone === 'warning'
      ? 'text-amber-500'
      : tone === 'muted'
        ? 'text-muted-foreground'
        : 'text-foreground'
  return (
    <Card className="p-5">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`mt-2 text-3xl font-bold ${toneClassName}`}>{value}</div>
    </Card>
  )
}

function SmallFact({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold">{value}</div>
    </div>
  )
}

function NamespaceDetailHeader({
  namespace,
  t,
  i18nLanguage,
}: {
  namespace: AdminNamespace
  t: (key: string, options?: Record<string, unknown>) => string
  i18nLanguage: string
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-lg font-semibold [overflow-wrap:anywhere]">{namespace.displayName}</h2>
        <span className="rounded-full border px-2 py-0.5 text-xs">{namespaceTypeLabel(t, namespace.type)}</span>
      </div>
      {namespace.description && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{namespace.description}</p>}
      <p className="text-xs text-muted-foreground">
        {t('adminNamespaces.createdAt')} {formatLocalDateTime(namespace.createdAt, i18nLanguage)}
      </p>
    </div>
  )
}

function MembersTable({
  members,
  canManageMembers,
  draftRoles,
  onDraftRoleChange,
  onSaveRole,
  onRemove,
  t,
  i18nLanguage,
}: {
  members: NamespaceMember[]
  canManageMembers: boolean
  draftRoles: Record<string, string>
  onDraftRoleChange: (userId: string, role: string) => void
  onSaveRole: (member: NamespaceMember) => void
  onRemove: (member: NamespaceMember) => void
  t: (key: string, options?: Record<string, unknown>) => string
  i18nLanguage: string
}) {
  if (members.length === 0) {
    return <div className="rounded-lg border border-border/60 p-6 text-center text-sm text-muted-foreground">{t('members.empty')}</div>
  }

  return (
    <Table className="namespace-members">
      <TableHeader className="whitespace-nowrap">
        <TableRow>
          <TableHead>{t('members.colUsername')}</TableHead>
          <TableHead>{t('members.colRole')}</TableHead>
          <TableHead>{t('members.colJoinedAt')}</TableHead>
          {canManageMembers && <TableHead className="text-right">{t('members.colActions')}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => {
          const isOwner = member.role === 'OWNER'
          const roleValue = draftRoles[member.userId] ?? member.role
          return (
            <TableRow key={member.id}>
              <TableCell>
                <div className="font-medium [overflow-wrap:anywhere]">{member.displayName || member.userId}</div>
                {member.email && <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{member.email}</div>}
              </TableCell>
              <TableCell>
                {canManageMembers && !isOwner ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={roleValue} onValueChange={(role) => onDraftRoleChange(member.userId, role)}>
                      <SelectTrigger data-analytics-id="admin.namespace.member.role.draft.interact" className="w-24"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem data-analytics-id="admin.namespace.member.role.draft.member" value="MEMBER">{t('members.roleMember')}</SelectItem>
                        <SelectItem data-analytics-id="admin.namespace.member.role.draft.admin" value="ADMIN">{t('members.roleAdmin')}</SelectItem>
                      </SelectContent>
                    </Select>
                    {roleValue !== member.role && <Button data-analytics-id="admin.namespace.member.role"
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onSaveRole(member)}
                    >
                      {t('members.saveRole')}
                    </Button>}
                  </div>
                ) : (
                  <span className="inline-flex whitespace-nowrap rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                    {displayRole(t, member.role)}
                  </span>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                <span className="namespace-joined-label mr-1">{t('members.colJoinedAt')}</span>
                {formatLocalDateTime(member.createdAt, i18nLanguage, { dateStyle: 'medium' })}
              </TableCell>
              {canManageMembers && <TableCell className="text-right">
                {!isOwner && <Button data-analytics-id="admin.namespace.member.remove"
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => onRemove(member)}
                >
                  {t('members.remove')}
                </Button>}
              </TableCell>}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
