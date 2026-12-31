import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/use-auth'
import { useRegistryMode } from '@/features/registry/registry-mode'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Switch } from '@/shared/ui/switch'
import { operations, type DefaultChange } from './team-operations'

export function DefaultTeam({ slug }: { slug: string }) {
  const { user, hasRole } = useAuth()
  const mode = useRegistryMode().data?.mode
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<DefaultChange['action']>()
  const client = useQueryClient()
  const allowed = mode === 'ADVANCED' && hasRole('SUPER_ADMIN')
  const queryKey = ['default-team', user?.userId, slug]
  const preview = useQuery({
    queryKey, queryFn: ({ signal }) => operations.preview(slug, signal),
    enabled: allowed && open, staleTime: 0, retry: false, refetchOnWindowFocus: false,
    meta: { skipGlobalErrorHandler: true },
  })
  const update = useMutation({
    mutationFn: (body: DefaultChange) => operations.apply(slug, body),
    retry: false, meta: { skipGlobalErrorHandler: true },
    onSuccess(data) {
      client.setQueryData(queryKey, data)
      setAction(undefined)
      void client.invalidateQueries({ queryKey: ['admin', 'namespaces'] })
      void client.invalidateQueries({ queryKey: ['namespaces'] })
    },
  })
  if (!allowed) return null
  const state = preview.data
  const busy = update.isPending || preview.isFetching
  const error = update.error ?? preview.error
  const count = action === 'DISABLE' ? state?.removable : state?.eligible

  return (
    <Dialog open={open} onOpenChange={next => {
      if (!update.isPending) { setOpen(next); setAction(undefined); update.reset() }
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">{t('defaultTeam.title')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('defaultTeam.title')}</DialogTitle>
          <DialogDescription className="break-all">@{slug}</DialogDescription>
        </DialogHeader>
        {error ? (
          <div className="space-y-2">
            <p className="text-sm text-destructive" role="alert">{error.message}</p>
            <DialogFooter>
              <Button onClick={() => { update.reset(); setAction(undefined); void preview.refetch() }}>
                {t('defaultTeam.reload')}
              </Button>
            </DialogFooter>
          </div>
        ) : !state || preview.isFetching ? <p role="status">{t('defaultTeam.loading')}</p> : (
          <>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="default-team-switch" className="text-sm font-medium">{t('defaultTeam.enroll')}</label>
              <Switch id="default-team-switch" checked={action === 'ENABLE' || (action !== 'DISABLE' && !!state.enabled)}
                disabled={busy} onCheckedChange={next => {
                  update.reset()
                  setAction(next === state.enabled ? undefined : next ? 'ENABLE' : 'DISABLE')
                }} />
            </div>
            <p className="text-sm text-muted-foreground">{t('defaultTeam.scope')}</p>
            {state.enabled && !action && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-3 text-sm">
                {t('defaultTeam.missing', { count: state.eligible })}
                <Button size="sm" variant="outline" disabled={!state.eligible}
                  onClick={() => { update.reset(); setAction('BACKFILL') }}>{t('defaultTeam.add')}</Button>
              </div>
            )}
            {action && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{t(`defaultTeam.${action}`, { count })}</p>}
            {update.isSuccess && !action && <p className="text-sm" role="status">{t('defaultTeam.saved')}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => action ? setAction(undefined) : setOpen(false)}>
                {t(action ? 'dialog.cancel' : 'registry.close')}
              </Button>
              {action && <Button disabled={busy || !state.fingerprint} onClick={() => {
                if (state.fingerprint) update.mutate({ action, fingerprint: state.fingerprint })
              }}>{t('dialog.confirm')}</Button>}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
