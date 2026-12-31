import { useState } from 'react'
import { Button, Badge, useData, LoadError } from './ui'
import { Pagination, usePagination } from './Pagination'
import { CardHeading } from './Coverage'
import { ruleName } from './casePresentation'
import type { CaseInfo, TaskSummary } from './types'

const dimensions = { output: '输出正确性', process: '执行合规性', artifact: '产物完整性', safety: '安全性' }
type Check = { id: string; state: string; evidence: string[] }
type Step = { time?: string; case_id?: string; event: string; status?: string; duration_ms?: number }
type Analysis = {
  reconciliation: string
  timeline: Step[]
  checks: Record<keyof typeof dimensions, Check[]>
}
const eventNames: Record<string, string> = {
  run_started: '开始评测', case_started: '开始案例', case_completed: '结束案例', run_finished: '执行结束',
}
const states: Record<string, string> = {
  PASS: '通过', FAIL: '未通过', SKIP: '已跳过', ERROR: '执行异常', CANCELLED: '已停止', COMPLETED: '已结束',
}
const logStates: Record<string, string> = {
  missing: '未采集', incomplete: '记录不全', conflict: '记录冲突', verified: '与报告一致', running: '执行中', cancelled: '已停止',
}

function ratio(n: number, d: number) {
  return d ? Math.round(n / d * 1000) / 10 + '%' : '未评估'
}

function CheckRows({ rows, locate, titles }: {
  rows: Check[]; locate: (id: string) => void; titles: Map<string, string>
}) {
  const paging = usePagination(rows.length)
  return <>
    {rows.slice(paging.start, paging.end).map(row => <div className="check-row" key={row.id}>
      <Button variant="link" onClick={() => locate(row.id)}>{titles.get(row.id)}</Button>
      <Badge value={row.state}>{row.state === 'PASSED' ? '通过' : undefined}</Badge>
      <span>{row.state === 'REVIEW' ? '证据不足 · ' : ''}{row.evidence.map(ruleName).join('、')}</span>
    </div>)}
    {rows.length > 20 && <Pagination {...paging} total={rows.length} onPage={paging.setPage} onPageSize={paging.setPageSize}/>}
  </>
}

export function ReportAnalysis({ taskId, attemptId, cases, active, revision, locate, retry }: {
  taskId: string; attemptId: string; cases: CaseInfo[]; active: boolean; revision: number
  locate: (id: string) => void; retry: () => void
}) {
  const endpoint = '/api/tasks/' + taskId + '/attempts/' + attemptId + '/analysis'
  const {data, error} = useData<Analysis | undefined>(endpoint, undefined, revision, active ? 4000 : 0)
  const [selected, select] = useState<keyof typeof dimensions>()
  const titles = new Map(cases.map(item => [item.id, item.title || item.id]))
  const timeline = data?.timeline ?? []
  const paging = usePagination(timeline.length)
  if (error) return <LoadError message={error} retry={retry}/>
  if (!data) return <p className="muted">正在核对执行记录…</p>
  const keys = Object.keys(dimensions) as (keyof typeof dimensions)[]
  const configured = keys.filter(key => data.checks[key].length).length
  const unresolved = keys.flatMap(key => data.checks[key]).filter(check => check.state !== 'PASSED').length
  return <section className="report-analysis">
    {!active && configured === 0 &&
      <div className="checks-heading inline"><CardHeading name="核验口径"/><span className="muted">未记录应检清单</span></div>}
    {!active && configured > 0 && <details className="check-details">
      <summary>分项核验 · {configured} 项{unresolved > 0 && <span className="small-note">　{unresolved} 项未通过或待确认</span>}</summary>
      <div className="checks-heading"><CardHeading name="核验口径"/></div>
      <div className="checks-grid">
        {keys.map(key => {
          const rows = data.checks[key]
          const passed = rows.filter(row => row.state === 'PASSED').length
          const failed = rows.filter(row => row.state === 'FAILED').length
          const decided = passed + failed
          return <button key={key} type="button" disabled={!rows.length} aria-expanded={selected === key}
            onClick={() => select(selected === key ? undefined : key)}>
            <strong>{dimensions[key]}</strong>
            {rows.length ? <>
              <span>通过率 <b>{ratio(passed, decided)}</b></span>
              <span>覆盖率 <b>{ratio(decided, rows.length)}</b></span>
              <small className={failed ? 'error-text' : decided !== rows.length ? 'small-note' : 'success-text'}>
                {passed} / {rows.length} 通过{failed > 0 && ' · ' + failed + ' 未通过'}
                {decided < rows.length && ' · ' + (rows.length - decided) + ' 待确认'}
              </small>
            </> : <span>未配置</span>}
          </button>
        })}
      </div>
      {selected && <CheckRows key={selected} rows={data.checks[selected]} locate={locate} titles={titles}/>}
    </details>}
    <details>
      <summary>执行时间线　<span className={data.reconciliation === 'conflict' ? 'error-text' : 'muted'}>
        {logStates[data.reconciliation]} · {timeline.length} 条</span></summary>
      {['incomplete','conflict'].includes(data.reconciliation) && <p className="small-note">请核对原始日志和报告，原始评分已保留。</p>}
      {timeline.slice(paging.start, paging.end).map((step, index) => {
        const key = step.case_id
        const time = Date.parse(step.time || '')
        return <div className="timeline-step" key={index}>
          <time>{Number.isFinite(time) ? new Date(time).toLocaleTimeString('zh-CN', {hour12: false}) : '—'}</time>
          <span>{eventNames[step.event]}</span>
          {key && titles.has(key) && <Button variant="link" onClick={() => locate(key)}>{titles.get(key)}</Button>}
          <span>{states[step.status || '']}</span>
          {typeof step.duration_ms === 'number' && <small>{(step.duration_ms / 1000).toFixed(1)} 秒</small>}
        </div>
      })}
      {timeline.length > 20 && <Pagination {...paging} total={timeline.length} onPage={paging.setPage} onPageSize={paging.setPageSize}/>}
    </details>
  </section>
}

// Only fixed labels, numeric values and ordinals may enter the offline report.
export function downloadSummary(cases: CaseInfo[], summary: TaskSummary, outcome: string) {
  const labels: Record<string, string> = { PASSED: '通过', FAILED: '未通过', ERROR: '执行异常',
    CANCELLED: '已停止', REVIEW: '待确认', INCOMPLETE: '未完成' }
  const results = new Map(summary.cases?.map(row => [row.case_id, row]))
  const rows = cases.map(({id}, index) => {
    const row = results.get(id)
    const state = row?.raw?.status === 'ERROR' ? 'ERROR' : row?.verdict
    return '<tr><td>' + (index + 1) + '</td><td>' + (labels[state || ''] || '待确认') + '</td></tr>'
  })
  const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>评测摘要</title><style>body{font:16px/1.6 sans-serif;color:#152947;max-width:680px;margin:5% auto;padding:16px}h1{color:#1754d8}table{width:100%;text-align:left}td,th{padding:8px;border-bottom:1px solid #dae3ef}</style>' +
    '<h1>Luma Skill · 评测摘要</h1><p>结论　' + (labels[outcome] || '待确认') + '　共 ' + cases.length +
    ' 个案例</p><table><thead><tr><th>序号</th><th>案例结果</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></html>'
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  link.download = 'evaluation-summary.html'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
