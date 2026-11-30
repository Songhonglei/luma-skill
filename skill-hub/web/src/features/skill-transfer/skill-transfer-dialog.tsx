import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, buttonVariants } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { Textarea } from '@/shared/ui/textarea'
import { useDebounce } from '@/shared/hooks/use-debounce'
import { skillTransferApi, type TransferCandidate } from './skill-transfer-api'

export function SkillTransferDialog({ skillId, coordinate, currentOwner, actor, delegated }: {
  skillId: number
  coordinate: string
  currentOwner: string
  actor: string
  delegated: boolean
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [candidate, setCandidate] = useState<TransferCandidate | null>(null)
  const [reason, setReason] = useState('')
  const search = useDebounce(query.trim())
  const candidates = useQuery({
    queryKey: ['skill-transfers', actor, 'candidates', skillId, search],
    queryFn: () => skillTransferApi.candidates(skillId, search),
    enabled: open,
    retry: false,
    meta: { skipGlobalErrorHandler: true },
  })
  const submit = useMutation({
    mutationFn: (recipient: string) => skillTransferApi.submit(skillId, { currentOwner, recipient, reason: reason.trim() }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['skill-transfers', actor] }),
    meta: { skipGlobalErrorHandler: true },
  })
  const recovery = candidates.data?.recovery === true
  const selectedId = candidate?.userId

  function close() {
    setOpen(false)
    setQuery('')
    setCandidate(null)
    setReason('')
    submit.reset()
  }

  function submitForm(event: FormEvent) {
    event.preventDefault()
    if (selectedId && candidates.isSuccess && !submit.isPending && (!recovery || reason.trim())) {
      submit.mutate(selectedId)
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (submit.isPending) return
      if (next) setOpen(true)
      else close()
    }}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <ArrowRightLeft className="size-4" aria-hidden="true" />
          {t('skillTransfer.open')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('skillTransfer.open')}</DialogTitle>
          <DialogDescription className="break-all">{coordinate}</DialogDescription>
        </DialogHeader>
        {submit.data ? (
          <>
            <p role="status" className="text-sm">{t(`skillTransfer.status.${submit.data.status}`)}</p>
            <DialogFooter>
              <Link className={buttonVariants({ variant: 'outline' })} to="/dashboard/review-progress"
                search={{ transfer: submit.data.id }} onClick={close}>
                {t('skillTransfer.viewRequest')}
              </Link>
            </DialogFooter>
          </>
        ) : (
          <form className="space-y-3" onSubmit={submitForm}>
            <p className="text-sm text-muted-foreground">{t(recovery ? 'skillTransfer.recoveryHelp' : delegated ? 'skillTransfer.delegatedHelp' : 'skillTransfer.ownerHelp')}</p>
            <div className="space-y-1">
              <Label htmlFor="skill-transfer-recipient">{t('skillTransfer.recipient')}</Label>
              <Input id="skill-transfer-recipient" value={query} maxLength={128} placeholder={t('skillTransfer.search')}
                disabled={submit.isPending} onChange={event => { setQuery(event.target.value); setCandidate(null) }} />
            </div>
            {query.trim() && candidates.isFetching && <p role="status" className="text-xs text-muted-foreground">{t('skillTransfer.searching')}</p>}
            {search && search === query.trim() && candidates.isSuccess && !candidates.data.candidates?.length &&
              <p role="status" className="text-xs text-muted-foreground">{t('skillTransfer.noCandidates')}</p>}
            {search && search === query.trim() && !!candidates.data?.candidates?.length && (
              <fieldset className="max-h-44 space-y-1 overflow-auto rounded-md border p-2">
                <legend className="sr-only">{t('skillTransfer.recipient')}</legend>
                {candidates.data.candidates.map(user => (
                  <label key={user.userId} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                    <input type="radio" name="skill-transfer-user" className="accent-primary" disabled={submit.isPending}
                      checked={selectedId === user.userId} onChange={() => setCandidate(user)} />
                    <span className="min-w-0 break-all">{user.displayName} <span className="text-xs text-muted-foreground">{user.userId}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            {recovery && <div className="space-y-1">
              <Label htmlFor="skill-transfer-reason">{t('skillTransfer.reason')}</Label>
              <Textarea id="skill-transfer-reason" required maxLength={500} value={reason} disabled={submit.isPending}
                onChange={event => setReason(event.target.value)} />
            </div>}
            {(submit.error || candidates.error) && <p role="alert" className="text-sm text-destructive">{(submit.error || candidates.error)?.message}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={submit.isPending} onClick={close}>
                {t('dialog.cancel')}
              </Button>
              <Button type="submit" disabled={!selectedId || !candidates.isSuccess || submit.isPending || (recovery && !reason.trim())}>
                {t(submit.isPending ? 'skillTransfer.sending' : 'skillTransfer.send')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
