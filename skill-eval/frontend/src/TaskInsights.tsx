import { useId, useState } from 'react'
import { Button, date, LoadError, useData } from './ui'
import type { Task, Attempt, TaskSummary } from './types'
import { Pagination } from './Pagination'
import { isRunning } from './presentation'

type EventRow = { sequence: number; payload: Record<string, unknown>; created_at: string }
export type TaskPage = {
  items: Task[]; total: number
  stats: { passed: number; failed: number; errors: number; review: number; skills: number }
  trend: {day: string; passed: number; total: number}[] | null
}

export function TaskStats({ data, selected, filter, period, changePeriod }: {
  data?: TaskPage; selected: string; filter: (value: string) => void
  period: number; changePeriod: (days: number) => void
}) {
  const [moreStats, setMoreStats] = useState(false)
  const [trendOpen, setTrendOpen] = useState(false)
  const trendId = useId()
  const stats = data?.stats
  const valid = stats ? stats.passed + stats.failed : 0
  const values = [
    ['VALID', '有效评测', stats && valid], ['PASSED', '通过率', valid && stats ? Math.round(stats.passed * 1000 / valid) / 10 + '%' : '—'],
    ['FAILED', '未通过', stats?.failed], ['ERROR', '执行异常', stats?.errors],
    ['REVIEW', '待确认', stats?.review], ['COVERED', '覆盖 Skill', stats?.skills],
  ] as const
  return <section className="panel task-stats" aria-label="评测统计">
    <div className="metric-tools">
      <div className="filter-chips">{[7,30,0].map(days =>
        <button key={days} className={period === days ? 'active' : ''} aria-pressed={period === days}
          onClick={() => changePeriod(days)}>{days ? '近 ' + days + ' 天' : '全部'}</button>)}</div>
      <Button variant="link" className="trend-link" aria-expanded={trendOpen} aria-controls={trendId}
        onClick={() => setTrendOpen(open => !open)}>通过率趋势</Button>
      <Button className="mobile-stats" variant="link" aria-expanded={moreStats}
        aria-label="更多统计" onClick={() => setMoreStats(!moreStats)}>{moreStats ? '收起' : '更多'}</Button>
      <span className="muted">技术对照不计入统计</span>
    </div>
    <div className="metric-row" data-more={moreStats}>{values.map(([value,label,count]) => <button key={label} type="button" data-result={value}
      aria-pressed={selected === value} onClick={() => filter(selected === value ? '' : value)}>
      <span>{label}</span><strong>{count ?? '—'}</strong>
    </button>)}</div>
    <section id={trendId} className="trend-panel" aria-label="通过率趋势" hidden={!trendOpen}>
      {data?.trend?.length ? <>
        <p className="muted">按有效评测日统计，最多显示 30 天 · UTC</p>
        <div className="trend-chart">{data.trend.map(item => {
          const percent = Math.round(100 * item.passed / item.total)
          return <div key={item.day} title={item.day + ' · ' + item.passed + '/' + item.total}>
            <span>{percent}%</span><div><i style={{height: percent + '%'}} /></div><span>{item.day.slice(5)}</span>
          </div>
        })}</div></> : <p className="muted">暂无有效评测</p>}
    </section>
  </section>
}

function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return (seconds >= 60 ? Math.floor(seconds / 60) + ' 分 ' : '') + seconds % 60 + ' 秒'
}

function advice(state: string, reason: string) {
  if (state === 'CANCELLED' || state === 'CANCEL_REQUESTED') return ''
  if (state === 'INTERRUPTED' || state === 'EXPIRED') return '确认原进程已停止、Worker 已连接后再重跑。'
  if (/401|unauthoriz|登录|认证/i.test(reason)) return '在 Worker 所在电脑重新登录 Agent，再检查连接。'
  if (/timed? ?out|超时/i.test(reason)) return '查看执行日志，核对案例和判分时限。'
  if (/model|模型/i.test(reason)) return '在系统配置核对模型名称并检查连接。'
  if (/版本|沙箱/.test(reason)) return '检查 Worker 工具版本和沙箱自检结果。'
  if (state === 'FAILED') return '核对案例明细和原始产物，确认原因后再重跑。'
  return ''
}

export function Diagnostics({task, attempt, state, summary, settings}: {
  task: Task; attempt?: Attempt; state: string; summary?: TaskSummary; settings: () => void
}) {
  const end = attempt?.finished_at || (!attempt && task.finished_at)
  const start = attempt?.created_at || task.queued_at || task.created_at
  const span = (end ? Date.parse(end) : Date.now()) - Date.parse(start)
  const problems = summary?.cases?.filter(row => row.verdict === 'INCOMPLETE').map(row => row.reason) ?? []
  const reason = [summary?.reason, ...problems].join(' ')
  const tip = advice(state, reason)
  const usage = summary?.usage
  const tokens = (value: unknown) => typeof value === 'number' && value >= 0 ? value.toLocaleString() : '未知'
  const count = summary?.cases?.filter(item => typeof item.raw?.duration_ms === 'number') ?? []
  const elapsed = count.reduce((sum, item) => sum + (item.raw.duration_ms || 0), 0)
  const overdue = state === 'RUNNING' && task.input.timeout_seconds && span > task.input.timeout_seconds * 1000
  return <div className="diagnostics">
    {(state !== 'SUCCEEDED' || count.length !== 1) &&
      <span>{attempt ? '执行' : '等待'} {duration(span)}</span>}
    {count.length > 1 && <span>平均耗时 {(elapsed / count.length / 1000).toFixed(1)} 秒 / 案例</span>}
    {task.kind === 'evaluate' && <details className="usage">
      <summary>总 Token {tokens(usage?.overall_tokens)}</summary>
      <p>被测 Agent {tokens(usage?.total_tokens)}　裁判 {tokens(usage?.judge_tokens)}　费用未知</p>
    </details>}
    {overdue ? <span className="small-note">已超过任务时限，请先核对 Worker 进程和日志。</span> : null}
    {state === 'QUEUED' && span > 600000 && <span className="small-note">排队超过 10 分钟，请检查 Worker。</span>}
    {tip && <span className="small-note">{tip}</span>}
    {tip && /Worker|配置/.test(tip) && <Button variant="link" onClick={settings}>系统配置</Button>}
  </div>
}

export function EventLog({taskId, attempt, state, revision, retry}: {
  taskId: string; attempt: string; state: string; revision: number; retry: () => void
}) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const params = new URLSearchParams({ attempt_id: attempt, paginated: 'true', limit: String(pageSize), after: String(page * pageSize) })
  const path = '/api/tasks/' + taskId + '/events?' + params
  const events = useData<{items: EventRow[]; total: number} | undefined>(open ? path : null, undefined, revision, isRunning(state) ? 4000 : 0)
  const rows = events.data?.items ?? []
  return <details className="event-log" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>执行日志</summary>
    {events.error && <LoadError message={events.error} retry={retry} />}
    <pre>{events.loading ? '读取中…' : rows.map(item => date(item.created_at) + '  ' + JSON.stringify(item.payload)).join('\n') || '暂无日志'}</pre>
    <Pagination label="日志分页" total={events.data?.total} page={page} pageSize={pageSize} onPage={setPage}
      onPageSize={size => { setPageSize(size); setPage(0) }}/>
  </details>
}
