import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { FilePenLine, Plus } from 'lucide-react'
import type { Namespace } from '@/api/types'
import { OptionSelect } from '@/shared/components/option-select'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'
import { Textarea } from '@/shared/ui/textarea'
import { draftApi, compareFiles, type Draft, type Finding } from './draft-api'

const FileDiff = lazy(() => import('@/features/review/review-file-diff'))
const field = 'grid min-w-0 gap-2 text-sm font-medium'
const queryOptions = { gcTime: 0, retry: false, refetchOnWindowFocus: false, meta: { skipGlobalErrorHandler: true } }
interface Props {
  viewer: string
  spaces: Namespace[]
  namespace: string
  locked: boolean
  disabled: boolean
  onUse: (file: File, namespace: string, notes: string | undefined) => void
}

type LocalEdit = { path: string; text: string }
const NEW = 'new'

export function DraftStudio(props: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return <>
    <Button type="button" size="sm" variant="outline" disabled={props.disabled} onClick={() => setOpen(true)}>
      <FilePenLine className="size-4" />{t('studio.open')}
    </Button>
    {open && <DraftWorkspace {...props} close={() => setOpen(false)} />}
  </>
}

function DraftWorkspace({ close, ...props }: Props & { close: () => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [requirement, setRequirement] = useState('')
  const [space, setSpace] = useState('')
  const [active, setActive] = useState(NEW)
  const [edits, setEdits] = useState<Record<string, LocalEdit | undefined>>({})
  const spaceId = useId()
  const tabs = useRef<HTMLDivElement>(null)
  const client = useQueryClient()
  const listKey = ['authoring', props.viewer, 'list']
  const list = useQuery({ ...queryOptions, queryKey: listKey, queryFn: draftApi.list,
    staleTime: Infinity })
  const drafts = list.data ?? []
  const draft = drafts.find(d => String(d.id) === active)
  const namespace = space || props.namespace || props.spaces.find(s => s.slug === 'global')?.slug || props.spaces[0]?.slug || ''
  const hasChanges = !!(name || requirement || Object.values(edits).some(Boolean))
  const canLeave = () => !hasChanges || window.confirm(t('studio.discard'))

  function selectDraft(next: Draft) {
    if (!next.id) return
    client.setQueryData<Draft[]>(listKey, (rows = []) => rows.some(row => row.id === next.id)
      ? rows.map(row => row.id === next.id ? next : row) : [next, ...rows])
    setActive(String(next.id))
  }

  const create = useMutation({
    mutationFn: () => draftApi.create({ namespaceSlug: namespace, name: name.trim(), requirement: requirement.trim() }),
    onSuccess: created => {
      setName('')
      setRequirement('')
      selectDraft(created)
    },
  })
  const pending = busy || create.isPending
  useEffect(() => {
    tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active])

  return <Dialog open onOpenChange={value => { if (!value && !pending && canLeave()) close() }}>
    <DialogContent className="w-[min(calc(100vw-1rem),72rem)] grid-cols-[minmax(0,1fr)] gap-3 p-4 sm:w-[min(calc(100vw-4rem),72rem)] sm:gap-4 sm:p-7">
      <DialogTitle className="pr-9">{t('studio.open')}</DialogTitle>
      <DialogDescription className="sr-only">{t('studio.intro')}</DialogDescription>
      <Tabs value={active} onValueChange={setActive} className="min-w-0">
        <TabsList ref={tabs} aria-label={t('studio.mine', { count: drafts.length })}
          className="flex w-full justify-start gap-4 overflow-x-auto overscroll-x-contain sm:gap-6">
          <TabsTrigger value={NEW} disabled={pending} className="shrink-0 gap-1.5 px-1">
            {t('studio.new')}{(name || requirement) && <span className="size-1.5 rounded-full bg-primary" aria-label={t('studio.unsaved')} />}
          </TabsTrigger>
          {drafts.map(item => {
            const target = props.spaces.find(s => s.id === item.namespaceId)
            const id = String(item.id)
            return <TabsTrigger key={id} value={id} className="max-w-48 shrink-0 gap-1.5 px-1"
              disabled={pending || !target || (props.locked && props.namespace !== target.slug)}
              title={`${item.name} · @${target?.slug ?? '—'} · r${item.revision}`}>
              <span className="truncate">{item.name}</span>
              {edits[id] && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label={t('studio.unsaved')} />}
            </TabsTrigger>
          })}
        </TabsList>
        {list.isLoading && <p role="status" className="pt-3 text-sm">{t('common.loading')}</p>}
        {list.isError && <Button type="button" variant="ghost" onClick={() => list.refetch()}>{t('studio.retry')}</Button>}
        <TabsContent value={NEW} className="space-y-5 pt-5">
          <div className={props.spaces.length > 1 ? 'grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}>
            <label className={field}>{t('studio.name')}
              <Input value={name} maxLength={128} disabled={pending} onChange={e => setName(e.target.value)} />
            </label>
            {props.spaces.length > 1 && <div className={field}>
              <label htmlFor={spaceId}>{t('publish.namespace')}</label>
              <OptionSelect id={spaceId} label={t('publish.namespace')} value={namespace} className="w-full font-normal"
                disabled={props.locked || pending} onChange={setSpace}
                options={props.spaces.map(s => ({ value: s.slug, label: s.displayName, disabled: s.status !== 'ACTIVE' }))} />
            </div>}
          </div>
          <label className={field}>{t('studio.requirement')}
            <Textarea aria-label={t('studio.requirement')} maxLength={8000} className="h-[clamp(14rem,42dvh,32rem)] py-3 font-normal leading-6"
              value={requirement} disabled={pending} onChange={e => setRequirement(e.target.value)} />
          </label>
          {create.error && <p className="text-sm text-destructive" role="alert">{create.error.message}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-muted-foreground">{requirement.length} / 8000</span>
            <Button type="button" disabled={!name.trim() || !namespace || pending || list.isFetching}
              onClick={() => create.mutate()}>{t('studio.create')}</Button>
          </div>
        </TabsContent>
        {draft?.id && draft.revision && <TabsContent key={draft.id} value={active} className="min-w-0 pt-4">
          <Editor {...props} id={draft.id} revision={draft.revision} draft={draft}
            initialEdit={edits[active]} onEdit={change => setEdits(prev => ({ ...prev, [active]: change }))}
            setDraft={selectDraft} setBusy={setBusy}
            onUse={(file, target, notes) => {
              if (!canLeave()) return
              props.onUse(file, target, notes)
              close()
            }} />
        </TabsContent>}
      </Tabs>
    </DialogContent>
  </Dialog>
}

function Editor({ id, revision, viewer, draft, spaces, setDraft, setBusy, initialEdit, onEdit, onUse }: Props & {
  id: number; revision: number; draft: Draft; setDraft: (draft: Draft) => void
  setBusy: (busy: boolean) => void
  initialEdit?: LocalEdit; onEdit: (change?: LocalEdit) => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const key = ['authoring', viewer, id, revision]
  const [path, setPath] = useState(initialEdit?.path ?? 'SKILL.md')
  const [pendingText, setText] = useState<string | undefined>(initialEdit?.text)
  const [newPath, setNewPath] = useState('')
  const [prior, setPrior] = useState(0)
  const [copyName, setCopyName] = useState('')
  const [suggestion, setSuggestion] = useState<string>()
  const [problemLine, setLine] = useState<number>()
  const area = useRef<HTMLTextAreaElement>(null)
  const target = spaces.find(s => s.id === draft.namespaceId)
  const files = useQuery({ ...queryOptions, queryKey: [...key, 'files'], queryFn: () => draftApi.files(id) })
  const history = useQuery({ ...queryOptions, queryKey: [...key, 'history'], queryFn: () => draftApi.history(id) })
  const baseline = prior || history.data?.[0] || 0
  const manifest = useQuery({ ...queryOptions, queryKey: [...key, 'manifest', baseline], enabled: !!baseline,
    queryFn: () => draftApi.manifest(id, baseline) })
  const exists = files.data?.some(f => f.path === path) === true
  const content = useQuery({ ...queryOptions, queryKey: [...key, 'content', path], enabled: exists, queryFn: () => draftApi.read(id, path) })
  const oldExists = !!prior && manifest.data?.some(f => f.path === path) === true
  const old = useQuery({ ...queryOptions, queryKey: [...key, 'old', prior, path], enabled: oldExists, queryFn: () => draftApi.read(id, path, prior) })
  const runs = useQuery({ ...queryOptions, queryKey: [...key, 'runs'], queryFn: () => draftApi.runs(id),
    refetchInterval: query => query.state.data?.[0]?.active ? 1000 : false })
  const run = runs.data?.[0]
  const current = run?.draftRevision === revision ? run : undefined
  const findings = useQuery({ ...queryOptions, queryKey: [...key, 'findings', current?.id],
    enabled: !!current?.terminal && !!current.id && !!(current.errorCount || current.warningCount),
    queryFn: () => draftApi.findings(current!.id!) })
  const saved = content.data?.content ?? ''
  const dirty = pendingText !== undefined && (pendingText !== saved || !exists)
  const validated = !dirty && current?.status === 'SUCCEEDED' && !current.errorCount
  const changed = compareFiles(manifest.data ?? [], files.data ?? [])
  const allPaths = [...new Set([...(files.data ?? []), ...(prior ? manifest.data ?? [] : [])].map(f => f.path).filter((x): x is string => !!x))]
  const failed = [files, history, manifest, content, old, runs, findings].find(q => q.isError)
  const edit = (text?: string) => {
    setText(text)
    onEdit(text !== undefined && (text !== saved || !exists) ? { path, text } : undefined)
  }
  const action = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onMutate: () => setBusy(true), onSettled: () => setBusy(false),
  })
  const busy = action.isPending
  const locked = busy || !!run?.active
  function open(file: string, line?: number) {
    if (dirty && !window.confirm(t('studio.discard'))) return
    edit()
    setPath(file)
    setLine(line)
  }
  useEffect(() => {
    if (!problemLine || !area.current || !content.data) return
    const lines = saved.split('\n')
    const start = lines.slice(0, problemLine - 1).reduce((n, line) => n + line.length + 1, 0)
    area.current.focus()
    area.current.setSelectionRange(start, start + (lines[problemLine - 1]?.length ?? 0))
    setLine(undefined)
  }, [content.data, problemLine, saved])
  function save(file: string, text: string) {
    action.mutate(async () => {
      const result = await draftApi.save(id, { path: file, content: text, expectedRevision: revision })
      if (result.draft) setDraft(result.draft)
      setPath(result.file?.path || file)
      setNewPath('')
      edit()
      setSuggestion(undefined)
    })
  }
  function showProblem(f: Finding) {
    open(f.filePath || 'SKILL.md', Number(f.location) || 1)
  }
  const binary = content.data?.encoding === 'base64' || (oldExists && old.data?.encoding === 'base64')
  const waiting = files.isLoading || content.isLoading || (prior && (old.isLoading || manifest.isLoading))
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      {target && spaces.length > 1 && <span className="max-w-48 truncate text-sm text-muted-foreground" title={target.displayName}>@{target.slug}</span>}
      <OptionSelect label={t('studio.history')} value={String(prior)} disabled={busy || dirty} className="w-52"
        onChange={value => {
          const n = Number(value)
          setPrior(n)
          setCopyName((draft.name || '').slice(0, 110) + '-r' + n)
          setPath('SKILL.md')
          edit()
        }}
        options={[
          { value: '0', label: t('studio.current', { n: revision }) },
          ...(history.data ?? []).map(n => ({ value: String(n), label: t('studio.compare', { n }) })),
        ]} />
      <span className="ml-auto text-xs text-muted-foreground" role="status">
        {dirty ? t('studio.unsaved') : run?.active ? t('studio.running') : validated ? t('studio.passed')
          : current?.terminal ? t('studio.failed') : t('studio.unchecked')}
      </span>
    </div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2">
        <div className="max-h-28 overflow-y-auto rounded-lg border p-1 sm:max-h-[45dvh]">
          {allPaths.map(file => <button key={file} type="button" aria-pressed={path === file} disabled={busy}
            onClick={() => open(file)} className="block w-full rounded-md px-2 py-2 text-left font-mono text-xs [overflow-wrap:anywhere] hover:bg-muted aria-pressed:bg-accent aria-pressed:text-primary">
            {prior > 0 && changed.some(f => f.path === file) && <span className="mr-1">{changed.find(f => f.path === file)?.kind}</span>}{file}
          </button>)}
        </div>
        {!prior && <div className="flex items-center gap-1">
          <Input disabled={locked || dirty} aria-label={t('studio.path')} placeholder={t('studio.path')} value={newPath} onChange={e => setNewPath(e.target.value)} />
          <Button type="button" size="icon" variant="outline" aria-label={t('studio.add')}
            disabled={locked || dirty || !files.data || !newPath.trim() || allPaths.some(p => p.toLowerCase() === newPath.trim().replaceAll('\\', '/').toLowerCase())}
            onClick={() => save(newPath.trim(), '')}><Plus className="size-4" /></Button>
        </div>}
      </div>
      <div className="min-w-0">
        <div className="mb-1 flex min-h-8 items-center justify-between gap-2">
          <span className="break-all font-mono text-sm">{path}</span>
          {!prior && exists && path !== 'SKILL.md' && <Button type="button" size="sm" variant="ghost" disabled={locked || dirty}
            onClick={() => { if (window.confirm(t('studio.removeConfirm', { path }))) action.mutate(async () => {
              await draftApi.remove(id, path, revision)
              setPath('SKILL.md')
              setDraft({ ...draft, revision: revision + 1 })
              setSuggestion(undefined)
            }) }}>{t('studio.remove')}</Button>}
        </div>
        {waiting ? <p role="status">{t('common.loading')}</p> : binary ? <p>{t('studio.binary')}</p>
          : prior ? <div className="max-h-[50dvh] overflow-auto rounded-lg border">
            {changed.some(f => f.path === path) ? <Suspense fallback={t('common.loading')}>
              <FileDiff oldText={old.data?.content ?? ''} newText={saved} />
            </Suspense> : <p className="p-3 text-sm">{t('studio.same')}</p>}
          </div> : <Textarea aria-label={t('studio.content')} ref={area} className="h-[clamp(18rem,50dvh,40rem)] font-mono text-sm leading-6"
            disabled={locked || !!failed} value={pendingText ?? saved} onChange={event => edit(event.target.value)} />}
      </div>
    </div>
    {(failed || action.error) && <p role="alert" className="break-words text-sm text-destructive">
      {(failed?.error || action.error)?.message}
      {failed && <Button type="button" size="sm" variant="ghost" onClick={() => failed.refetch()}>{t('studio.retry')}</Button>}
    </p>}
    {!prior && !dirty && findings.data?.map(f => <div key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
      <button type="button" disabled={busy} className="break-all text-left text-primary underline" onClick={() => showProblem(f)}>
        {f.filePath || 'SKILL.md'}{f.location ? ' · ' + t('studio.line', { n: f.location }) : ''}
      </button>
      <span className="min-w-0 flex-1 break-words">{f.ruleCode === 'REFERENCE_MISSING'
        ? t('studio.missing', { file: f.message }) : f.message + ' ' + (f.suggestion?.description || t('studio.checkFile'))}</span>
      {f.suggestion?.patches?.map(patch => patch.filePath === path && patch.newValue &&
        (patch.oldSha256 ? patch.oldSha256 === content.data?.sha256 : !exists) &&
        <Button type="button" key={patch.filePath} size="sm" variant="outline" disabled={locked}
          onClick={() => edit(patch.newValue)}>{t('studio.previewFix')}</Button>)}
    </div>)}
    {suggestion !== undefined && !prior && !dirty && <label className={field}>{t('studio.notesPreview')}
      <Textarea value={suggestion} maxLength={2000} onChange={e => setSuggestion(e.target.value)} />
    </label>}
    <div className="flex flex-wrap items-center justify-end gap-2">
      {prior ? <>
        <Input aria-label={t('studio.copyName')} className="max-w-60" maxLength={128} value={copyName} onChange={e => setCopyName(e.target.value)} />
        <Button type="button" disabled={busy || !copyName.trim() || !manifest.data}
          onClick={() => action.mutate(async () => setDraft(await draftApi.restore(id, prior, copyName.trim())))}>{t('studio.restore')}</Button>
      </> : <>
        {dirty && <Button type="button" variant="ghost" disabled={locked} onClick={() => edit()}>{t('studio.undo')}</Button>}
        {dirty && <Button type="button" disabled={locked} onClick={() => save(path, pendingText ?? '')}>{t('studio.save')}</Button>}
        {!dirty && <Button type="button" variant="outline" disabled={locked || !files.data} onClick={() => action.mutate(async () => {
          await draftApi.validate(id)
          await client.invalidateQueries({ queryKey: [...key, 'runs'] })
        })}>{current ? t('studio.revalidate') : t('studio.validate')}</Button>}
        {validated && <Button type="button" variant="outline" disabled={locked || history.isLoading || manifest.isLoading}
          onClick={() => setSuggestion(suggestion === undefined ? ((draft.requirement || draft.name || '') +
            (baseline ? '\n' + changed.map(f => f.kind + ' ' + f.path).join('\n') : '')).slice(0, 2000) : undefined)}>
          {t(suggestion === undefined ? 'studio.generate' : 'studio.skipNotes')}
        </Button>}
        {!dirty && <Button type="button" disabled={locked || !validated || !target || !!failed}
          onClick={() => action.mutate(async () => onUse(await draftApi.pack(id, revision), target!.slug, suggestion?.trim().slice(0, 2000) || undefined))}>
          {t(suggestion ? 'studio.useWithNotes' : 'studio.use')}
        </Button>}
      </>}
    </div>
  </div>
}
