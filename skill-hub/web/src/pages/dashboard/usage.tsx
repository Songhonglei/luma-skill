import { OptionSelect } from '@/shared/components/option-select'
import { compareSkillLabels, skillLabelFromCoordinate } from '@/shared/lib/skill-label'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Download, RefreshCw } from 'lucide-react'
import type { components } from '@/api/generated/schema'
import { ensureCsrfHeaders, fetchJson } from '@/api/client'
import { useAuth } from '@/features/auth/use-auth'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { Button } from '@/shared/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui/tabs'
import { canSeeSearchReport, downloadReport, percent } from '@/features/usage/report'

type Schema = components['schemas']
type Report = Schema['UsageReport']
type SearchReport = Schema['SearchReport']
const base = '/api/web/usage'
const query = { retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, meta: { skipGlobalErrorHandler: true } }
const panel = 'min-w-0 rounded-xl border bg-card p-4 sm:p-5'
const amount = (value?: number | null) => value?.toLocaleString() ?? '—'

function Cards({ items }: { items: [string,string][] }) {
  const { t } = useTranslation()
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(([key,value]) =>
    <div key={key} className={panel}>
      <dt className="text-sm text-muted-foreground">{t('usage.'+key)}</dt>
      <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>)}</dl>
}

function Grid({ columns, children }: { columns: string[]; children: React.ReactNode }) {
  const { t } = useTranslation()
  return <div className="overflow-x-auto rounded-lg border">
    <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
      <thead><tr className="bg-muted/60">{columns.map(key =>
        <th key={key} className="px-3 py-2.5 font-medium text-muted-foreground first:text-left">{t('usage.' + key)}</th>)}</tr></thead>
      <tbody className="divide-y bg-card [&_td]:px-3 [&_td]:py-3 [&_td:first-child]:text-left">{children}</tbody>
    </table>
  </div>
}

function Trend({ report }: { report: Report }) {
  const { t } = useTranslation()
  const days = report.days ?? 30
  const last = Date.parse((report.updatedAt ?? '').slice(0,10))
  const byDate = new Map(report.trend?.map(d => [d.day,d]))
  const points = Array.from({ length: days }, (_, i) => {
    const day = new Date(last - (days-i-1)*86400000).toISOString().slice(0,10)
    return { day, downloads: byDate.get(day)?.downloads ?? 0, installs: byDate.get(day)?.installs ?? 0 }
  }).filter(row => row.day >= (report.startedAt ?? '').slice(0,10))
  if (points.length < 2) return null
  const max = Math.max(1,...points.flatMap(p => [p.downloads,p.installs]))
  const hasReceipts = points.some(p => p.installs)
  const x = (i: number) => points.length === 1 ? 310 : 12 + i * 596 / (points.length-1)
  const y = (count: number) => 130 - 110 * count/max
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">{t('usage.trend')}</h2>
      <div className="flex gap-4 text-xs"><span className="text-primary">● {t('usage.downloads')}</span>
        {hasReceipts && <span className="text-emerald-600">● {t('usage.installs')}</span>}</div>
    </div>
    {points.length > 0 && <>
      <svg className="mt-2 w-full" viewBox="0 0 620 164" role="img" aria-label={t('usage.trend')}>
        {[20,75,130].map(h => <line key={h} x1="12" x2="608" y1={h} y2={h} stroke="currentColor" opacity=".12" />)}
        {(['downloads','installs'] as const).map(metric => (metric === 'downloads' || hasReceipts) && (
          <g key={metric} className={metric === 'downloads' ? 'text-primary' : 'text-emerald-600'}>
            <polyline points={points.map((row,i) => x(i)+','+y(row[metric])).join(' ')} stroke="currentColor" fill="none" strokeWidth="2.5" />
            {points.map((row,i) => <circle key={row.day} cx={x(i)} cy={y(row[metric])} r={days>30 ? 2 : 4} fill="currentColor">
              <title>{row.day} · {t('usage.'+metric)} {row[metric]}</title>
            </circle>)}
          </g>))}
        {points.map((row,i) => (i===0 || i===points.length-1 || (i%Math.ceil(points.length/5)===0 && i<points.length-2)) &&
          <text key={row.day} x={x(i)} y="156" textAnchor={points.length>1 && i===0 ? 'start' : points.length>1 && i===points.length-1 ? 'end' : 'middle'}
            fill="currentColor" fontSize="12">{row.day.slice(5)}</text>)}
        <text x="12" y="13" fontSize="12" fill="currentColor">{max}</text>
      </svg>
      <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">{t('usage.daily')}</summary>
        <div className="mt-2 max-h-60 overflow-auto"><Grid columns={['day','downloads','installs']}>{points.map(row =>
          <tr key={row.day}><td>{row.day}</td><td>{row.downloads}</td><td>{hasReceipts ? row.installs : '—'}</td></tr>)}</Grid></div>
      </details>
    </>}
  </section>
}

function SearchPanel({ days, viewer, superAdmin }: { days: number; viewer: string; superAdmin: boolean }) {
  const { t } = useTranslation()
  const stats = useQuery({ ...query, queryKey: ['usage',viewer,'search',days],
    queryFn: () => fetchJson<SearchReport>(base+'/search?days='+days) })
  const toggle = useMutation({ mutationFn: async (enabled: boolean) => fetchJson(base+'/search/terms', {
    method: 'PUT', headers: await ensureCsrfHeaders({ 'Content-Type':'application/json' }), body: JSON.stringify({ enabled }),
  }), onSuccess: () => stats.refetch() })
  if (stats.isError) return <p role="alert">{stats.error.message}</p>
  if (!stats.data) return <p role="status">{t('common.loading')}</p>
  const data = stats.data
  const total = data.searches ?? 0
  const columns = ['term','searches','empty','emptyRate']
  const metrics = [['searches',amount(total)],['emptyRate',percent(data.empty ?? 0,total)],
    ['semantic',percent(data.semantic ?? 0,total)],['keyword',percent(total-(data.semantic ?? 0),total)]] as [string,string][]
  const exportSearch = () => downloadReport('search-'+days,[
    ...metrics.map(([k,v]) => [t('usage.'+k),v]),
    columns.map(k => t('usage.'+k)),
    ...(data.terms ?? []).map(row => [row.term,row.searches,row.empty,percent(row.empty ?? 0,row.searches ?? 0)])])
  return <>
    <Tools data={data} busy={stats.isFetching} refresh={() => void stats.refetch()} save={exportSearch} />
    <Cards items={metrics} />
    <section className={panel}>
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="font-semibold">{t('usage.popular')}</h2>
        {superAdmin && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!data.termsEnabled}
          disabled={toggle.isPending} onChange={e => toggle.mutate(e.target.checked)} />{t('usage.collect')}</label>}
      </div>
      <p className="my-3 text-sm text-muted-foreground">{t('usage.privacy')}</p>
      {toggle.error && <p role="alert">{toggle.error.message}</p>}
      {data.terms?.length ? <Grid columns={columns}>{data.terms.map(row => <tr key={row.term}><td>{row.term}</td>
        <td>{row.searches}</td><td>{row.empty}</td><td>{percent(row.empty ?? 0,row.searches ?? 0)}</td></tr>)}</Grid>
        : <p className="text-sm">{t(data.termsEnabled ? 'usage.noTerms' : 'usage.off')}</p>}
    </section>
    <p className="text-sm text-muted-foreground">{t('usage.searchHint',{ count: data.fallback })}</p>
  </>
}

function Tools({ data, busy, refresh, save }: { data: Report | SearchReport; busy: boolean; refresh: () => void; save: () => void }) {
  const { t } = useTranslation()
  return <div className="flex flex-wrap items-center gap-2">
    <span className="mr-auto text-xs text-muted-foreground">{t('usage.updated',{ date: data.startedAt?.slice(0,10),
      time: new Date(data.updatedAt ?? '').toLocaleString() })}</span>
    <Button size="sm" variant="outline" onClick={refresh} disabled={busy}><RefreshCw className="size-4" />{t('usage.refresh')}</Button>
    <Button size="sm" variant="outline" onClick={save}><Download className="size-4" />{t('usage.export')}</Button>
  </div>
}

function Distribution({ viewer, scope, skill, days, chooseScope, chooseSkill, platform, analysis }: {
  analysis: boolean; viewer: string; scope: string; skill: number; days: number; chooseScope: (s: string) => void;
  chooseSkill: (id: number) => void; platform: boolean
}) {
  const { t } = useTranslation()
  const stats = useQuery({ ...query, queryKey: ['usage',viewer,scope,skill,days],
    queryFn: () => fetchJson<Report>(base+'?'+new URLSearchParams({scope,skill:String(skill),days:String(days)})) })
  const [limit,setLimit] = useState(10)
  if (stats.isError) return <div role="alert">{stats.error.message} <Button onClick={() => { chooseScope('mine'); void stats.refetch() }}>{t('usage.reset')}</Button></div>
  const data = stats.data
  if (!data) return <p role="status">{t('common.loading')}</p>
  const list = data.skills ?? []
  const choices = list.map(row => ({ ...row, label: skillLabelFromCoordinate(row.coordinate) }))
    .sort((a, b) => compareSkillLabels(a.label, b.label))
  const rows = skill ? list.filter(r => r.id===skill) : list
  const sum = (key: 'downloads'|'installs'|'stars'|'subscriptions'|'open') => rows.reduce((count,r) => count+(r[key] ?? 0),0)
  const installs = sum('installs')
  const columns=['skill','downloads','installs','stars','subscriptions','open']
  const save = () => downloadReport('skills-'+days,[columns.map(k=>t('usage.'+k)),
    ...rows.map(row => [skillLabelFromCoordinate(row.coordinate),row.downloads,row.installs,row.stars,row.subscriptions,row.open]),
    ...(skill ? [[t('usage.version'),t('usage.downloads'),t('usage.installs'),t('usage.share')],
      ...(data.versions ?? []).map(v => [v.version,v.downloads,v.installs,percent(v.installs ?? 0,installs)])] : [])])
  return <>
    <div className="flex flex-wrap gap-2">
      {(platform || !!data.spaces?.length) && <OptionSelect className="w-48" label={t('usage.scope')}
        value={scope} onChange={chooseScope} options={[
          { value: 'mine', label: t('usage.mine') },
          ...(platform ? [{ value: 'all', label: t('usage.authorized') }] : []),
          ...(data.spaces ?? []).map(s => ({ value: String(s.id), label: s.label ?? '—' })),
        ]} />}
      <OptionSelect className="w-80" label={t('usage.skill')} value={String(skill)}
        onChange={value => chooseSkill(Number(value))} options={[
          { value: '0', label: t(analysis ? 'usage.pick' : 'usage.allSkills') },
          ...choices.map(row => ({ value: String(row.id), label: row.label })),
        ]} />
    </div>
    {analysis && !skill ? <section className={panel}>
      <h2 className="mb-3 font-semibold">{t('usage.pick')}</h2>
      {rows.length ? <div className="grid gap-2 sm:grid-cols-2">
        {choices.slice(0,limit).map(row => <button className="min-w-0 rounded-md border px-3 py-2 text-left hover:bg-accent" key={row.id}
          onClick={() => chooseSkill(row.id!)}>
          <span className="block font-medium [overflow-wrap:anywhere]">{row.label}</span>
          {row.name && row.name !== row.label.split('@')[0] &&
            <span className="block truncate text-xs text-muted-foreground">{row.name}</span>}
        </button>)}
      </div> : <p>{t('usage.noData')}</p>}
      {limit<rows.length && <Button variant="ghost" onClick={() => setLimit(limit+10)}>{t('feedback.more')}</Button>}
    </section> : <>
    <Tools data={data} busy={stats.isFetching} refresh={() => void stats.refetch()} save={save} />
    <Cards items={[[ 'downloads',amount(sum('downloads')) ],['installs',installs ? amount(installs) : t('usage.noData')],
      ['stars',amount(sum('stars'))],['open',amount(sum('open'))]]} />
    <Trend report={data} />
    {skill ? <section className={panel}>
      <h2 className="mb-3 font-semibold">{t('usage.versions')}</h2>
      {data.versions?.length ? <Grid columns={['version','downloads','installs','share']}>
        {data.versions.map(v => <tr key={v.version}><td>v{v.version}</td><td>{amount(v.downloads)}</td>
          <td>{amount(v.installs)}</td><td>{percent(v.installs ?? 0,installs)}</td></tr>)}
      </Grid> : <p className="text-sm">{t('usage.noData')}</p>}
      <p className="mt-3 text-sm">{t('usage.subscriptions')} {sum('subscriptions')} · {t('usage.source')} {
        data.sources?.filter(row=>row.installs).map(row=>row.source?.toUpperCase()+' '+row.installs).join(', ') || '—'}</p>
    </section> : <section className={panel}>
      <h2 className="mb-3 font-semibold">{t('usage.ranking')} ({rows.length})</h2>
      {rows.length ? <Grid columns={columns}>{rows.slice(0,limit).map(row => <tr key={row.id}>
        <td><button className="text-primary hover:underline" onClick={() => chooseSkill(row.id!)}>{skillLabelFromCoordinate(row.coordinate)}</button></td>
        <td>{amount(row.downloads)}</td><td>{amount(row.installs)}</td><td>{row.stars}</td><td>{row.subscriptions}</td><td>{row.open}</td>
      </tr>)}</Grid> : <p>{t('usage.noData')}</p>}
      {limit<rows.length && <Button variant="ghost" onClick={() => setLimit(limit+10)}>{t('feedback.more')}</Button>}
    </section>}
    <p className="text-xs leading-5 text-muted-foreground">{t('usage.hint')}</p>
    </>}
  </>
}

export function UsagePage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const platform=canSeeSearchReport(user?.platformRoles)
  const [tab,setTab]=useState('overview')
  const [scope,setScope]=useState('mine')
  const [days,setDays]=useState(30)
  const [skill,setSkill]=useState(0)
  const chooseSkill=(id:number) => { setSkill(id); setTab(id ? 'analysis' : 'overview') }
  const selected = tab==='search' && !platform ? 'overview' : tab
  return <div className="min-w-0 space-y-4">
    <DashboardPageHeader title={t('usage.title')} actions={
      <OptionSelect className="w-32" label={t('usage.period')} value={String(days)} onChange={value => setDays(Number(value))}
        options={[7,30,90].map(n => ({ value: String(n), label: t('usage.days', { n }) }))} />
    } />
    <Tabs value={selected} onValueChange={value => { setTab(value); if (value==='overview') setSkill(0) }}>
      <TabsList className="flex flex-wrap justify-start gap-4">
        <TabsTrigger value="overview">{t('usage.overview')}</TabsTrigger>
        <TabsTrigger value="analysis">{t('usage.analysis')}</TabsTrigger>
        {platform && <TabsTrigger value="search">{t('usage.search')}</TabsTrigger>}
      </TabsList>
    </Tabs>
    {user && (platform && selected==='search' ? <SearchPanel viewer={user.userId} days={days} superAdmin={user.platformRoles.includes('SUPER_ADMIN')} /> :
      <Distribution analysis={selected==='analysis'} viewer={user.userId} days={days} platform={platform} scope={scope} skill={skill} chooseSkill={chooseSkill}
        chooseScope={value=>{ setScope(value); setSkill(0) }} />)}
  </div>
}
