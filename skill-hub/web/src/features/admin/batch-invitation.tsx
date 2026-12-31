import { useMutation } from '@tanstack/react-query'
import { Download, FileUp, Loader2, Users } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { adminApi } from '@/api/client'
import { CopyButton } from '@/shared/components/copy-button'
import { withBasePath } from '@/shared/lib/base-path'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Label } from '@/shared/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'
import { Textarea } from '@/shared/ui/textarea'
import { invitationReport, parseInvitationList, replaceInvitationRows, type InvitationRow } from './invitation-list'

export function BatchInvitation() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [issuing, setIssuing] = useState(false)
  return (
    <Dialog open={open} onOpenChange={next => { if (!issuing) setOpen(next) }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Users className="size-4" aria-hidden="true" />{t('adminUsers.batch.title')}
        </Button>
      </DialogTrigger>
      {open && <InvitationForm close={() => setOpen(false)} setIssuing={setIssuing} />}
    </Dialog>
  )
}

function InvitationForm({ close, setIssuing }: { close: () => void; setIssuing: (value: boolean) => void }) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState<InvitationRow[]>([])
  const [submitted, setSubmitted] = useState(false)
  const candidates = rows.filter(row => row.outcome === (submitted ? 'FAILED' : 'READY'))
  const created = rows.filter(row => row.outcome === 'CREATED').length
  const request = useMutation({
    gcTime: 0,
    meta: { skipGlobalErrorHandler: true },
    retry: false,
    mutationFn: async ({ emails, preview }: { emails: string[]; preview: boolean }) => {
      const results = await adminApi.memberInvitations(preview ? 'preview' : 'batch', { emails })
      if (!Array.isArray(results) || results.length !== emails.length ||
          results.some(row => !row.outcome || row.email == null || (row.outcome === 'CREATED' && !row.token))) {
        throw new Error(t('adminUsers.batch.incomplete'))
      }
      return results
    },
    onSuccess(results, { preview }) {
      setRows(previous => preview ? results : replaceInvitationRows(previous, results))
      setSubmitted(!preview)
    },
    onSettled(_data, _error, { preview }) { if (!preview) setIssuing(false) },
  })
  const busy = request.isPending || reading

  async function importFile(file: File) {
    setReading(true)
    setError('')
    request.reset()
    try {
      if (file.size > 65536) return setError(t('adminUsers.batch.fileSize'))
      const parsed = parseInvitationList(await file.text(), true)
      if (parsed.error) return setError(t(`adminUsers.batch.${parsed.error}`))
      setText(parsed.emails.join('\n'))
    } catch {
      setError(t('adminUsers.batch.fileError'))
    } finally {
      setReading(false)
    }
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const parsed = parseInvitationList(text)
    if (parsed.error) return setError(t(`adminUsers.batch.${parsed.error}`))
    setError('')
    request.mutate({ emails: parsed.emails, preview: true })
  }

  function issue() {
    if (busy || !candidates.length) return
    setIssuing(true)
    request.mutate({ emails: candidates.map(row => row.email ?? ''), preview: false })
  }

  const status = (row: InvitationRow) => t(`adminUsers.batch.status.${row.outcome ?? 'FAILED'}`)
  function exportReport() {
    const blob = new Blob([invitationReport(rows, status)], { type: 'text/csv;charset=utf-8' })
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(blob)
    anchor.download = 'invitations.csv'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  }

  return (
    <DialogContent className="w-[min(calc(100vw-2rem),38rem)] grid-cols-1 gap-4" hideClose={request.isPending && rows.length > 0}>
      <DialogHeader>
        <DialogTitle>{t('adminUsers.batch.title')}</DialogTitle>
        <DialogDescription>
          {t(submitted ? 'adminUsers.batch.share' : rows.length ? 'adminUsers.batch.confirm' : 'adminUsers.batch.help')}
        </DialogDescription>
      </DialogHeader>
      {!rows.length ? (
        <form className="space-y-3" onSubmit={preview} aria-busy={busy}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="batch-emails">{t('adminUsers.inviteEmail')}</Label>
            <input type="file" ref={fileInput} accept=".csv,text/csv" hidden onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void importFile(file)
            }} />
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
              <FileUp className="size-4" aria-hidden="true" />{t('adminUsers.batch.import')}
            </Button>
          </div>
          <Textarea id="batch-emails" rows={6} value={text} disabled={busy} required spellCheck={false}
            placeholder={'alex@example.com\nsam@example.com'} aria-invalid={!!error}
            aria-describedby={error ? 'batch-error' : undefined}
            onChange={event => { setError(''); request.reset(); setText(event.target.value) }} />
          {error && <p id="batch-error" role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>{t('dialog.cancel')}</Button>
            <Button type="submit" disabled={busy || !text.trim() || !!error}>
              {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
              {t('adminUsers.batch.preview')}
            </Button>
          </DialogFooter>
        </form>
      ) : (
        <>
          <p role="status" className="text-sm font-medium">
            {t(submitted ? 'adminUsers.batch.result' : 'adminUsers.batch.summary',
              { total: rows.length, count: candidates.length, created })}
          </p>
          <div className="max-h-[44vh] overflow-y-auto rounded-lg border">
            <Table className="table-fixed">
              <TableHeader><TableRow>
                <TableHead scope="col">{t('adminUsers.inviteEmail')}</TableHead>
                <TableHead className="w-28" scope="col">{t('adminUsers.colStatus')}</TableHead>
                {submitted && <TableHead className="w-16 text-right" scope="col">{t('adminUsers.batch.link')}</TableHead>}
              </TableRow></TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={index}>
                    <TableCell className="[overflow-wrap:anywhere]">{row.email || '—'}</TableCell>
                    <TableCell className={row.outcome === 'INVALID' || row.outcome === 'FAILED' ? 'text-destructive' : ''}>
                      {status(row)}
                    </TableCell>
                    {submitted && <TableCell className="text-right">
                      {row.token && row.outcome === 'CREATED' && <CopyButton iconOnly
                        ariaLabel={t('adminUsers.batch.copy', { email: row.email })}
                        text={new URL(withBasePath('/register#invitation=' + encodeURIComponent(row.token)), window.location.origin).href}
                      />}
                    </TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            {submitted ? (
              <Button type="button" variant="outline" disabled={busy} onClick={exportReport}>
                <Download className="size-4" aria-hidden="true" />{t('adminUsers.batch.export')}
              </Button>
            ) : (
              <Button type="button" variant="outline" disabled={busy} onClick={() => { setRows([]); request.reset() }}>
                {t('adminUsers.batch.edit')}
              </Button>
            )}
            {!!candidates.length && <Button type="button" onClick={issue} disabled={busy}>
              {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
              {t(submitted ? 'adminUsers.batch.retry' : 'adminUsers.batch.issue', { count: candidates.length })}
            </Button>}
            {submitted && <Button type="button" disabled={busy} variant={candidates.length ? 'outline' : 'default'}
              onClick={close}>{t('registry.close')}</Button>}
          </DialogFooter>
        </>
      )}
      {request.error && <p role="alert" className="text-sm text-destructive">
        {request.error.message} {rows.length > 0 && t('adminUsers.batch.uncertain')}
      </p>}
    </DialogContent>
  )
}
