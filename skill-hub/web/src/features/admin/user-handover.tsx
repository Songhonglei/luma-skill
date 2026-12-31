import { skillLabelFromCoordinate } from '@/shared/lib/skill-label'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { adminApi } from '@/api/client'
import { useAuth } from '@/features/auth/use-auth'
import { useDebounce } from '@/shared/hooks/use-debounce'
import { Pagination } from '@/shared/components/pagination'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { Textarea } from '@/shared/ui/textarea'
import { operations, type HandoverResource, type HandoverResult } from './team-operations'

type Props = { owner: string; name: string }
const key = (item: HandoverResource) => item.kind + '-' + item.id

export function UserHandover({ owner, name }: Props) {
  const { t } = useTranslation()
  const { user, hasRole } = useAuth()
  const [open, setOpen] = useState(false)
  if (!user || !hasRole('SUPER_ADMIN')) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="ghost">{t('handover.title')}</Button></DialogTrigger>
      {open && <HandoverForm key={owner} owner={owner} name={name} actor={user.userId} close={() => setOpen(false)} />}
    </Dialog>
  )
}

function HandoverForm({ owner, name, actor, close }: Props & { actor: string; close: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [term, setTerm] = useState('')
  const [recipient, setRecipient] = useState<{ userId: string; username: string }>()
  const [reason, setReason] = useState('')
  const [results, setResults] = useState<Record<string, HandoverResult>>({})
  const search = useDebounce(term.trim())
  const list = useQuery({
    queryKey: ['handover', actor, owner, page],
    queryFn: ({ signal }) => operations.resources(owner, page, signal),
    gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: false,
    meta: { skipGlobalErrorHandler: true },
  })
  const candidates = useQuery({
    queryKey: ['handover-candidates', actor, search],
    queryFn: () => adminApi.getUsers({ search, status: 'ACTIVE', size: 20 }),
    enabled: !!search && !recipient, gcTime: 0, retry: false,
    meta: { skipGlobalErrorHandler: true },
  })
  const options = candidates.data?.items.filter(row => row.userId !== owner && row.userId !== actor) ?? []
  const rows = list.data?.items ?? []
  const eligible = rows.filter(row => row.id && row.kind && !row.pending && !results[key(row)]?.requestId)
  const items = eligible.flatMap(row => row.kind && row.id && selected.includes(key(row))
    ? [{ id: row.id, kind: row.kind }] : [])
  const submit = useMutation({
    mutationFn: (recipientId: string) => operations.submit(owner, { items, recipientId, reason: reason.trim() }),
    retry: false, meta: { skipGlobalErrorHandler: true },
    onSuccess(response) {
      setResults(previous => ({ ...previous, ...Object.fromEntries(response.map(row => [key(row), row])) }))
      setSelected(response.filter(row => !row.requestId).map(key))
      for (const type of ['skill-transfers', 'namespace-transfers']) {
        void client.invalidateQueries({ queryKey: [type, actor] })
      }
    },
  })
  const busy = submit.isPending
  const sent = Object.values(results).filter(row => row.requestId).length

  return (
    <DialogContent className="w-[min(calc(100vw-2rem),40rem)] grid-cols-1 gap-4">
      <DialogHeader>
        <DialogTitle>{t('handover.title')}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{t('handover.help', { name })}</DialogDescription>
      </DialogHeader>
      {list.isPending ? <p role="status">{t('handover.loading')}</p> : list.error ? (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{list.error.message}</p>
          <Button variant="outline" onClick={() => void list.refetch()}>{t('defaultTeam.reload')}</Button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <strong>{t('handover.count', { count: list.data.total, selected: items.length })}</strong>
              {eligible.length > 0 && <Button variant="ghost" size="sm" disabled={busy}
                onClick={() => setSelected(items.length === eligible.length ? [] : eligible.map(key))}>
                {t(items.length === eligible.length ? 'handover.clear' : 'handover.all')}
              </Button>}
            </div>
            {rows.length === 0 && <p className="text-sm text-muted-foreground">{t('handover.empty')}</p>}
            {rows.length > 0 && <div className="max-h-[32vh] divide-y overflow-y-auto rounded-lg border">
              {rows.map(row => {
                const id = key(row)
                const result = results[id]
                const pending = !!row.pending || !!result?.requestId
                return (
                  <label key={id} className="flex items-center gap-3 p-3 text-sm">
                    <input type="checkbox" disabled={busy || pending} checked={selected.includes(id)}
                      onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(item => item !== id))} />
                    <span className="shrink-0 text-muted-foreground">{t(row.kind === 'SPACE' ? 'handover.space' : 'handover.skill')}</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block font-medium">{row.name}</span>
                      <span className="text-xs text-muted-foreground">{row.kind === 'SPACE' ? row.coordinate : skillLabelFromCoordinate(row.coordinate)}</span>
                      {result?.error && <span className="block text-destructive">{result.error}</span>}
                    </span>
                    {pending && <span className="text-muted-foreground">{t('handover.pending')}</span>}
                  </label>
                )
              })}
            </div>}
            {(list.data.total ?? 0) > 50 && !busy && <Pagination page={page} totalPages={Math.ceil((list.data.total ?? 0) / 50)}
              onPageChange={next => { setSelected([]); setResults({}); setPage(next); submit.reset() }} />}
          </div>
          {sent > 0 && <p role="status" className="text-sm">{t('handover.sent', { count: sent })}</p>}
          {eligible.length > 0 && (
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              <div className="space-y-2">
                <Label htmlFor="recipient-search">{t('handover.recipient')}</Label>
                {recipient ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-muted p-2 text-sm">
                    <span className="break-all">{recipient.username}</span>
                    <Button size="sm" variant="outline" onClick={() => { setRecipient(undefined); setTerm('') }}>{t('handover.change')}</Button>
                  </div>
                ) : (
                  <>
                    <Input id="recipient-search" value={term} placeholder={t('handover.search')} onChange={e => setTerm(e.target.value)} />
                    {term.trim() && (search !== term.trim() || candidates.isPending
                      ? <p role="status">{t('handover.loading')}</p>
                      : candidates.error ? <p role="alert">{candidates.error.message}</p>
                      : !options.length ? <p role="status" className="text-sm">{t('handover.none')}</p>
                      : <div className="max-h-32 overflow-y-auto rounded-lg border">
                        {options.map(row => <button key={row.userId} type="button"
                          className="block w-full break-all p-2 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-inset"
                          onClick={() => setRecipient(row)}>
                          {row.username} · {row.email || row.userId}
                        </button>)}
                      </div>)}
                  </>
                )}
                <p className="text-xs text-muted-foreground">{t('handover.scope')}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="handover-reason">{t('handover.reason')}</Label>
                <Textarea className="min-h-16" rows={2} id="handover-reason" value={reason} maxLength={500}
                  onChange={event => setReason(event.target.value)} />
              </div>
            </fieldset>
          )}
          {submit.error && <p role="alert" className="text-sm text-destructive">{submit.error.message} {t('handover.recheck')}</p>}
        </>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={close}>{t('registry.close')}</Button>
        {!!eligible.length && <Button disabled={busy || !items.length || !recipient || !reason.trim()}
          onClick={() => recipient && submit.mutate(recipient.userId)}>
          {t(busy ? 'handover.submitting' : 'handover.submit', { count: items.length })}
        </Button>}
      </DialogFooter>
    </DialogContent>
  )
}
