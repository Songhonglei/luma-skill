import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchJson } from '@/api/client'
import { Link } from '@tanstack/react-router'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { cn } from '@/shared/lib/utils'
import { changeMode, getModePreview, registryModeKey, registryModes, useRegistryMode,
  type RegistryMode, type RegistryPreview, type SpaceContent } from './registry-mode'

export function RegistryModeSettings() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const current = useRegistryMode()
  const health = useQuery({
    queryKey: ['registry-mode-health'],
    queryFn: () => fetchJson<{ waitingOverDay: number; withoutReviewer: number; scanFailed: number }>(
      '/api/v1/admin/system-config/registry-mode/health'),
  })
  const [target, setTarget] = useState<RegistryMode>()
  const [impact, setImpact] = useState<RegistryPreview>()
  const [spaceContent, setSpaceContent] = useState<SpaceContent>('RETAIN')
  const [message, setMessage] = useState('')
  const preview = useMutation({
    mutationFn: getModePreview,
    onSuccess: value => { setImpact(value); setSpaceContent('RETAIN') },
  })
  const save = useMutation({
    mutationFn: () => changeMode(target!, spaceContent, impact!.fingerprint),
    onSuccess: value => {
      setImpact(undefined)
      setMessage(t('registry.saved'))
      queryClient.setQueryData(registryModeKey, value)
      void queryClient.invalidateQueries()
    },
  })
  const error = save.error ?? preview.error ?? current.error
  const selected = target ?? current.data?.mode ?? 'STANDARD'
  const conflict = spaceContent === 'PUBLISH_GLOBAL' && !!impact?.conflicts.length
  const copyCount = impact?.skills.filter(skill => skill.eligible).length ?? 0

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t('registry.title')}</h2>
        {current.data?.release && <span className="text-xs text-muted-foreground">{current.data.release}</span>}
      </div>
      {!current.data?.mode && current.isSuccess && <p className="text-sm text-muted-foreground">{t('registry.legacy')}</p>}
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="sr-only">{t('registry.title')}</legend>
        {registryModes.map(mode => (
          <label key={mode} className={cn('flex cursor-pointer items-start gap-2 rounded-lg border p-3',
            selected === mode && 'border-primary bg-primary/5')}>
            <input type="radio" name="registry-mode" value={mode} checked={selected === mode}
              className="mt-1 accent-primary" onChange={() => { setTarget(mode); setMessage(''); preview.reset(); save.reset() }} />
            <span className="space-y-1">
              <span className="block text-sm font-semibold">{t(`registry.modes.${mode}.title`)}
                {current.data?.mode === mode && <span className="ms-2 text-xs font-normal text-primary">{t('registry.current')}</span>}
              </span>
              <span className="block text-xs text-muted-foreground">{t(`registry.modes.${mode}.description`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {health.data && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <p className="text-muted-foreground">{t('registry.queueHealth', health.data)}</p>
          <Link to="/dashboard/reviews" className="whitespace-nowrap text-primary hover:underline">{t('registry.openReviews')}</Link>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        {error && !impact && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button disabled={!current.isSuccess || selected === current.data?.mode || preview.isPending}
          onClick={() => { setTarget(selected); save.reset(); preview.mutate(selected) }}>{t('registry.preview')}</Button>
      </div>
      <Dialog open={!!impact} onOpenChange={open => { if (!open && !save.isPending) setImpact(undefined) }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('registry.preview')}</DialogTitle>
            <DialogDescription>{t(impact?.downgrade ? 'registry.downgrade' : 'registry.upgrade')}</DialogDescription>
          </DialogHeader>
          {impact?.downgrade && (
            <p className="text-sm">{t('registry.counts', {
              applications: impact.reviews + impact.promotions + impact.joins,
              invitations: impact.invitations, distributions: impact.distributions,
            })}</p>
          )}
          {impact?.singleSpaceTransition && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">{t('registry.spaceContent')}</legend>
              <label className="flex items-start gap-2 rounded-md border p-2 text-sm">
                <input type="radio" name="registry-content" checked={spaceContent === 'RETAIN'}
                  onChange={() => setSpaceContent('RETAIN')} />{t('registry.retain')}
              </label>
              <label className="flex items-start gap-2 rounded-md border p-2 text-sm">
                <input type="radio" name="registry-content" checked={spaceContent === 'PUBLISH_GLOBAL'}
                  disabled={!copyCount} onChange={() => setSpaceContent('PUBLISH_GLOBAL')} />
                {t('registry.publishGlobal', { count: copyCount })}
              </label>
              {!!impact.conflicts.length && <p className="text-sm text-destructive">{t('registry.conflicts')} {impact.conflicts.join('、')}</p>}
              {!!(impact.skills.length || impact.suites.length) && (
                <details className="text-sm">
                  <summary className="cursor-pointer">{t('registry.affected', { skills: impact.skills.length, suites: impact.suites.length })}</summary>
                  <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
                    {impact.skills.map(skill => (
                      <li key={skill.skillId}><code>{skill.namespace}/{skill.slug} · {skill.version}</code>
                        {!skill.eligible && <span className="ms-2 text-muted-foreground">{t(`registry.reason.${skill.reason}`)}</span>}
                      </li>
                    ))}
                    {impact.suites.map(suite => <li key={suite}><code>{suite}</code> · {t('registry.suitePaused')}</li>)}
                  </ul>
                </details>
              )}
            </fieldset>
          )}
          {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => setImpact(undefined)}>{t('registry.cancel')}</Button>
            <Button disabled={!impact || conflict || save.isPending} onClick={() => save.mutate()}>{t('registry.confirm')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
