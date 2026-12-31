import { OptionSelect } from '@/shared/components/option-select'
import { skillLabel } from '@/shared/lib/skill-label'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { MessageSquare, ThumbsUp } from 'lucide-react'
import type { components } from '@/api/generated/schema'
import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import { useAuth } from '@/features/auth/use-auth'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { Textarea } from '@/shared/ui/textarea'
import { Tabs, TabsList, TabsContent, TabsTrigger } from '@/shared/ui/tabs'

type Schema = components['schemas']
type Issue = Schema['FeedbackRow']
type Create = Schema['CreateFeedback']
type Change = Schema['ChangeFeedback']
type Version = { id: number; version: string }
const base = '/api/web/feedback'
const options = { retry: false, staleTime: 0, gcTime: 0, meta: { skipGlobalErrorHandler: true } }
const statuses = ['ALL', 'OPEN', 'WORKING', 'RESOLVED', 'CLOSED']
const kinds: Create['kind'][] = ['BUG','SUGGESTION','DOCS','OTHER']
const date = (raw?: string) => raw ? new Date(raw).toLocaleDateString() : '—'
const post = async <T,>(path: string, body: Change | Create) => fetchJson<T>(base + path, {
  method: 'POST', headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(body),
})

function Status({ issue }: { issue: Issue }) {
  const { t } = useTranslation()
  const color = issue.status === 'RESOLVED' ? 'text-emerald-700 dark:text-emerald-400' :
    issue.status === 'OPEN' ? 'text-amber-700 dark:text-amber-400' : issue.status === 'WORKING' ? 'text-primary' : 'text-muted-foreground'
  return <span className={'whitespace-nowrap text-sm ' + color}>{t('feedback.status.' + issue.status)}</span>
}

export function FeedbackDrawer({ id, close }: { id: number; close: () => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const client = useQueryClient()
  const [body, setBody] = useState('')
  const [action, setAction] = useState<Change['action']>('REPLY')
  const [fix, setFix] = useState('')
  const thread = useQuery({ ...options, queryKey: ['feedback',user?.userId,'thread',id],
    queryFn: () => fetchJson<Schema['FeedbackThread']>(base + '/' + id) })
  const issue = thread.data?.issue
  const update = useMutation({
    mutationFn: (change: Change) => post<void>('/' + id, change),
    onSuccess: async (_, change) => {
      if (change.action !== 'SUPPORT' && change.action !== 'UNSUPPORT') {
        setBody(''); setFix(''); setAction('REPLY')
      }
      await client.invalidateQueries({ queryKey: ['feedback'] })
      await client.invalidateQueries({ queryKey: ['usage'] })
    },
    onError: () => { void thread.refetch() },
  })
  const active = issue?.status === 'OPEN' || issue?.status === 'WORKING'
  const actions: Change['action'][] = ['REPLY']
  if (issue?.manager && issue.status === 'OPEN') actions.push('START')
  if (issue?.manager && active) actions.push('RESOLVE')
  actions.push(active ? 'CLOSE' : 'REOPEN')
  return <Dialog open onOpenChange={value => {
    if (!value && !update.isPending && (!body || window.confirm(t('feedback.discard')))) close()
  }}>
    <DialogContent aria-describedby={undefined} className="left-auto right-0 top-0 h-dvh max-h-dvh w-[min(100vw,38rem)] translate-x-0 translate-y-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 rounded-none p-4 sm:p-6">
      <DialogTitle className="break-words pr-8">{!thread.isError && issue?.title || t('feedback.label')}</DialogTitle>
      {thread.isLoading ? <p>{t('common.loading')}</p> : thread.isError || !issue ?
        <p role="alert">{thread.error?.message || t('feedback.unavailable')}</p> : <>
        <div className="min-w-0 space-y-4 overflow-y-auto pr-1 text-sm [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-3">
            <Status issue={issue} /><span>{t('feedback.kind.' + issue.kind)}</span>
            <span className="font-mono">{skillLabel(issue.namespace, issue.slug)} · v{issue.version}</span>
          </div>
          <p className="text-muted-foreground">{issue.author} · {date(thread.data?.createdAt)} · {t('feedback.owner')} {issue.owner}</p>
          <p className="whitespace-pre-wrap">{thread.data?.body}</p>
          <Button type="button" size="sm" variant={issue.supported ? 'soft' : 'outline'}
            aria-pressed={issue.supported} disabled={update.isPending || issue.mine}
            onClick={() => update.mutate({ action: issue.supported ? 'UNSUPPORT' : 'SUPPORT' })}>
            <ThumbsUp className="size-4" />{t('feedback.support')} {issue.supporters}
          </Button>
          {thread.data?.replies?.map(reply => <div key={reply.id} className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap gap-2"><strong>{reply.actor}</strong>
              <span className="text-primary">{t('feedback.action.' + reply.action)}</span>
              {reply.fixedVersion && <span>v{reply.fixedVersion}</span>}
              <span className="text-muted-foreground">{date(reply.createdAt)}</span></div>
            <p className="whitespace-pre-wrap">{reply.body}</p>
          </div>)}
        </div>
        <div className="space-y-3 border-t pt-3">
          {update.error && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
          {(issue.manager || issue.mine) && <>
            <div className="flex flex-wrap gap-2">
              <OptionSelect label={t('feedback.operation')} value={action} disabled={update.isPending}
                onChange={value => { setAction(value as Change['action']); setFix('') }}
                options={actions.map(value => ({ value, label: t('feedback.action.' + value) }))} />
              {action === 'RESOLVE' && <OptionSelect label={t('feedback.fix')} value={fix}
                onChange={setFix} disabled={update.isPending} options={[
                  { value: '', label: t('feedback.fix') },
                  ...(thread.data?.fixes ?? []).map(v => ({ value: String(v.id), label: 'v' + v.version })),
                ]} />}
            </div>
            <Textarea value={body} maxLength={4000} disabled={update.isPending} onChange={e => setBody(e.target.value)}
              aria-label={t('feedback.body')} placeholder={t(action === 'CLOSE' ? 'feedback.reason' : action === 'REPLY' ? 'feedback.reply' : 'feedback.optional')} />
            <div className="flex justify-end"><Button disabled={update.isPending || !actions.includes(action) ||
              (['REPLY','CLOSE'].includes(action) && !body.trim())}
              onClick={() => update.mutate({ action, body: body.trim(), ...(fix && { fixedVersionId: Number(fix) }) })}>
              {t('feedback.action.' + action)}</Button></div>
          </>}
        </div>
      </>}
    </DialogContent>
  </Dialog>
}

function NewIssue({ skillId, version, versions, done }: {
  skillId: number; version: number; versions: Version[]; done: (id?: number) => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [input, setInput] = useState<Create>({ skillId, versionId: version, kind: 'BUG', title: '', body: '' })
  const mutation = useMutation({ mutationFn: () => post<number>('',input), onSuccess: id => {
    void client.invalidateQueries({ queryKey: ['feedback'] })
    void client.invalidateQueries({ queryKey: ['usage'] })
    done(id)
  } })
  return <Dialog open onOpenChange={open => { if (!open && !mutation.isPending && (!(input.title || input.body) || window.confirm(t('feedback.discard')))) done() }}>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{t('feedback.create')}</DialogTitle>
      <div className="flex flex-wrap gap-3">
        <OptionSelect label={t('feedback.type')} value={input.kind}
          onChange={value => setInput({ ...input, kind: value as Create['kind'] })}
          options={kinds.map(value => ({ value, label: t('feedback.kind.' + value) }))} />
        <OptionSelect label={t('feedback.version')} value={String(input.versionId)}
          onChange={value => setInput({ ...input, versionId: Number(value) })}
          options={versions.map(v => ({ value: String(v.id), label: 'v' + v.version }))} />
      </div>
      <label className="grid gap-2 text-sm">{t('feedback.subject')}<Input maxLength={120} value={input.title} onChange={e => setInput({ ...input, title: e.target.value })} /></label>
      <label className="grid gap-2 text-sm">{t('feedback.body')}<Textarea className="h-40" maxLength={4000} value={input.body}
        placeholder={t('feedback.hint')} onChange={e => setInput({ ...input, body: e.target.value })} /></label>
      {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={mutation.isPending} onClick={() => done()}>{t('feedback.cancel')}</Button>
        <Button disabled={mutation.isPending || !input.body.trim() || !input.title.trim()} onClick={() => mutation.mutate()}>{t('feedback.submit')}</Button>
      </div>
    </DialogContent>
  </Dialog>
}

type Scope = 'received' | 'submitted' | 'skill'
export function FeedbackList({ scope, skillId, version, versions, open }: {
  scope: Scope; skillId?: number; version?: number; versions?: Version[]; open: (id: number) => void
}) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const [status,setStatus] = useState('ALL')
  const [filter,setFilter] = useState('')
  const [page,setPage] = useState(0)
  const [creating,setCreating] = useState(false)
  const compact = scope === 'skill'
  const size = compact ? 5 : 10
  const params = new URLSearchParams({ scope, status, page: String(page), size: String(size) })
  if (skillId) params.set('skill',String(skillId))
  if (filter) params.set('version',filter)
  const list = useQuery({ ...options, queryKey: ['feedback',user?.userId,params.toString()],
    queryFn: () => fetchJson<Schema['PageResponseFeedbackRow']>(base + '?' + params) })
  const items = list.isSuccess ? list.data.items ?? [] : []
  const total = list.isSuccess ? list.data.total ?? 0 : 0
  const notice = list.isError ? <p className="p-4 text-destructive" role="alert">{list.error.message}</p> :
    !items.length ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">
      {t(list.isPending ? 'common.loading' : 'feedback.empty')}
    </p> : null
  return <div className="min-w-0 space-y-4 py-3">
    <div className="flex flex-wrap items-center gap-2">
      <OptionSelect label={t('feedback.state')} value={status} onChange={value => { setStatus(value); setPage(0) }}
        options={statuses.map(value => ({ value, label: t('feedback.status.' + value) }))} />
      {versions && <OptionSelect label={t('feedback.version')} value={filter}
        onChange={value => { setFilter(value); setPage(0) }} options={[
          { value: '', label: t('feedback.allVersions') },
          ...versions.map(v => ({ value: String(v.id), label: 'v' + v.version })),
        ]} />}
      {compact && <Button className="ml-auto" size="sm" disabled={!version} onClick={() => setCreating(true)}>{t('feedback.create')}</Button>}
    </div>
    {compact ? notice ?? items.map(issue => <button key={issue.id} type="button" className="block w-full space-y-1 border-t py-3 text-left hover:text-primary" onClick={() => open(issue.id!)}>
        <span className="flex justify-between gap-3"><span className="min-w-0 break-words font-medium">{t('feedback.kind.' + issue.kind)} · {issue.title}</span><Status issue={issue} /></span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">v{issue.version} · {issue.author} · {date(issue.updatedAt)}
          <MessageSquare className="size-3" />{issue.replies}<ThumbsUp className="size-3" />{issue.supporters}</span>
      </button>) : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-muted/50"><tr>{['subject','skill','version',scope === 'received' ? 'author' : 'owner','state','date','operation'].map(k =>
          <th key={k} scope="col" className="whitespace-nowrap p-3 font-medium">{t('feedback.'+k)}</th>)}</tr></thead>
        <tbody>{items.map(row => <tr key={row.id} className="border-t">
          <td className="max-w-60 break-words p-3">{row.title}</td>
          <td className="max-w-52 break-all p-3">{skillLabel(row.namespace, row.slug)}</td><td className="p-3">{row.version}</td>
          <td className="max-w-36 break-words p-3">{scope === 'received' ? row.author : row.owner}</td>
          <td className="p-3"><Status issue={row} /></td><td className="whitespace-nowrap p-3">{date(row.updatedAt)}</td>
          <td className="p-3"><Button size="sm" variant="ghost" onClick={() => open(row.id!)}>{t('feedback.view')}</Button></td>
        </tr>)}</tbody>
      </table>{notice}</div>}
    {total > size && <div className="flex items-center justify-end gap-3 text-sm">
      <Button variant="outline" size="sm" disabled={!page} onClick={() => setPage(page-1)}>{t('feedback.previous')}</Button>
      {page+1} / {Math.ceil(total/size)}
      <Button variant="outline" size="sm" disabled={(page+1)*size>=total} onClick={() => setPage(page+1)}>{t('feedback.more')}</Button>
    </div>}
    {creating && skillId && version && versions && <NewIssue skillId={skillId} version={version} versions={versions}
      done={id => { setCreating(false); if (id) { setPage(0); setStatus('ALL'); setFilter(''); open(id) } }} />}
  </div>
}

export function CommunityTabs({ children, skillId, version, versions, login, signedIn }: {
  children: React.ReactNode; skillId: number; version?: number; versions: Version[]; login: () => void; signedIn: boolean
}) {
  const { t } = useTranslation()
  const [issue, setIssue] = useState<number>()
  return <Tabs defaultValue="reviews" className="min-w-0 rounded-xl border bg-card px-4 pb-3">
    <TabsList><TabsTrigger value="reviews">{t('skillDetail.community')}</TabsTrigger><TabsTrigger value="issues">{t('feedback.label')}</TabsTrigger></TabsList>
    <TabsContent value="reviews">{children}</TabsContent>
    <TabsContent value="issues">{signedIn ? <FeedbackList scope="skill" skillId={skillId} version={version} versions={versions} open={setIssue} />
      : <Button className="mt-4" onClick={login}>{t('feedback.login')}</Button>}</TabsContent>
    {issue && <FeedbackDrawer id={issue} close={() => setIssue(undefined)} />}
  </Tabs>
}
