import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { GitPullRequest } from 'lucide-react'
import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { useRegistryMode } from './registry-mode'

export function ContributeButton({ namespace, slug, versionId }: { namespace: string; slug: string; versionId: number }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File>()
  const [acceptedWarnings, setAcceptedWarnings] = useState(false)
  const submit = useMutation({
    mutationFn: async () => {
      const data = new FormData()
      data.append('file', file!)
      data.append('baseVersionId', String(versionId))
      data.append('confirmWarnings', String(acceptedWarnings))
      return fetchJson<number>(`/api/v1/skills/${encodeURIComponent(namespace)}/${encodeURIComponent(slug)}/contributions`,
        { method: 'POST', body: data, headers: await ensureCsrfHeaders() })
    },
  })
  const needsAcknowledgment = submit.error && 'errorCode' in submit.error && submit.error.errorCode === 'error.skill.publish.precheck.confirmRequired'
  const reset = () => { submit.reset(); setFile(undefined); setAcceptedWarnings(false) }

  return <>
    <Button variant="outline" size="sm" onClick={() => { reset(); setOpen(true) }}>
      <GitPullRequest aria-hidden className="size-4" />{t('registry.contribute')}
    </Button>
    <Dialog open={open} onOpenChange={next => { if (!submit.isPending) setOpen(next) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('registry.contribute')}</DialogTitle>
          <DialogDescription>{t('registry.contributionHelp')}</DialogDescription>
        </DialogHeader>
        {submit.isSuccess ? (
          <p role="status" className="text-sm">{t('registry.contributionSent')} <Link to="/dashboard/review-progress" className="text-primary underline">{t('reviewProgress.title')}</Link></p>
        ) : (
          <>
            <Input type="file" accept=".zip,application/zip" aria-label={t('registry.package')} disabled={submit.isPending}
              onChange={event => { submit.reset(); setAcceptedWarnings(false); setFile(event.target.files?.[0]) }} />
            {submit.error && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{submit.error.message}</p>}
            {needsAcknowledgment && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={acceptedWarnings}
                onChange={event => setAcceptedWarnings(event.target.checked)} />{t('registry.acceptWarnings')}</label>
            )}
          </>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={submit.isPending} onClick={() => setOpen(false)}>{t(submit.isSuccess ? 'registry.close' : 'registry.cancel')}</Button>
          {!submit.isSuccess && <Button disabled={!file || submit.isPending || Boolean(needsAcknowledgment && !acceptedWarnings)} onClick={() => submit.mutate()}>{t('registry.submit')}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}

type JoinEntry = { id: number; displayName: string; status: string }
type Contribution = { id: number; namespace: string; slug: string; version: string }

export function RegistryContributionWork({ q, namespace }: { q: string; namespace: string }) {
  const { t } = useTranslation()
  const mode = useRegistryMode().data
  const contributions = useQuery({
    queryKey: ['registry-contributions'],
    queryFn: () => fetchJson<Contribution[]>('/api/v1/me/skill-contributions'),
    enabled: !!mode?.mode,
  })
  const term = q.trim().toLowerCase()
  const matching = contributions.data?.filter(item =>
    (namespace === 'ALL' || item.namespace === namespace)
    && (!term || `@${item.namespace}/${item.slug} ${item.version}`.toLowerCase().includes(term)))
  if (!matching?.length) return null
  return (
    <Card className="p-4 text-sm">
        <h2 className="mb-2 font-semibold">{t('registry.contributionsPending')}</h2>
        <ul className="space-y-2">
          {matching.map(item => <li key={item.id}>
            <Link to="/dashboard/reviews/$id" params={{ id: String(item.id) }} className="text-primary underline">
              {item.slug} · {item.version}
            </Link>
          </li>)}
        </ul>
    </Card>
  )
}

export function RegistryPersonalWork() {
  const { t } = useTranslation()
  const mode = useRegistryMode().data
  const queryClient = useQueryClient()
  const joins = useQuery({
    queryKey: ['registry-joins-mine'],
    queryFn: () => fetchJson<JoinEntry[]>('/api/v1/me/registry-join-requests'),
    enabled: !!mode?.mode,
  })
  const withdraw = useMutation({
    mutationFn: async (id: number) => fetchJson<boolean>(`/api/v1/me/registry-join-requests/${id}`, {
      method: 'DELETE', headers: await ensureCsrfHeaders(),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registry-joins-mine'] }),
  })
  if (!joins.data?.length) return null
  return (
    <Card className="space-y-4 p-4 text-sm">
      {!!joins.data?.length && <section>
        <h2 className="mb-2 font-semibold">{t('registry.joinRequests')}</h2>
        <ul className="space-y-2">
          {joins.data.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{item.displayName} · {t(`registry.status.${item.status}`)}</span>
            {item.status === 'PENDING' && <Button variant="outline" size="sm" disabled={withdraw.isPending}
              onClick={() => withdraw.mutate(item.id)}>{t('registry.withdraw')}</Button>}
          </li>)}
        </ul>
        {withdraw.error && <p role="alert" className="mt-2 text-destructive">{withdraw.error.message}</p>}
      </section>}
    </Card>
  )
}

export function JoinSpaceButton({ namespace }: { namespace: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const submit = useMutation({
    mutationFn: async () => fetchJson<string>(`/api/v1/namespaces/${encodeURIComponent(namespace)}/join-requests`, { method: 'POST', headers: await ensureCsrfHeaders() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registry-joins-mine'] }),
  })
  if (submit.isSuccess) return <p role="status" className="text-sm text-muted-foreground">{t(`registry.status.${submit.data}`)}</p>
  return <div className="space-y-1">
    <Button variant="outline" size="sm" disabled={submit.isPending} onClick={() => submit.mutate()}>{t('registry.join')}</Button>
    {submit.error && <p role="alert" className="text-sm text-destructive">{submit.error.message}</p>}
  </div>
}

export function SpaceJoinRequests({ namespace }: { namespace: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const path = `/api/v1/namespaces/${encodeURIComponent(namespace)}/join-requests`
  const key = ['registry-joins', namespace]
  const pending = useQuery({ queryKey: key, queryFn: () => fetchJson<JoinEntry[]>(path) })
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: number; approve: boolean }) =>
      fetchJson<boolean>(`${path}/${id}/decision?approve=${approve}`, { method: 'POST', headers: await ensureCsrfHeaders() }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: key })
      await queryClient.invalidateQueries({ queryKey: ['namespaces'] })
    },
  })
  if (!pending.data?.length && !pending.error && !decide.error) return null
  return (
    <Card className="space-y-3 p-4 text-sm">
      <h2 className="font-semibold">{t('registry.joinRequests')}</h2>
      <ul className="divide-y">
        {pending.data?.map(item => <li key={item.id} className="flex items-center justify-between gap-2 py-2">
          <span>{item.displayName}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, approve: false })}>{t('registry.reject')}</Button>
            <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, approve: true })}>{t('registry.approve')}</Button>
          </div>
        </li>)}
      </ul>
      {(pending.error || decide.error) && <p role="alert" className="text-destructive">{(decide.error ?? pending.error)?.message}</p>}
    </Card>
  )
}
