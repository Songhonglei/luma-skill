import { useState } from 'react'
import { Badge, Button, date, Dialog, Empty, Loading, LoadError, TableScroll, useData } from './ui'
import { Pagination, usePagination } from './Pagination'
import { routeHash } from './workspaceRoute'
import type { Common, TaskDetail } from './types'
import { CaseEvidence } from './CaseEvidence'

type Version = {
  skill_name: string; id: string; attempt_id: string; revision: string; finished_at: string; number: number
  tokens?: number; seconds?: number; technical?: boolean; timeout?: string; skill_up_version?: string
  set_revision: string; model: string; actual?: string; cli?: string
}
type Diff = { id: string; title: string; before: string; after: string }
type ComparisonData = {
  qualification?: 'technical' | 'incomparable' | 'insufficient' | 'comparable'
  missing?: string[]; current: Version; previous?: Version; options: Version[]; reasons?: string[]; rows?: Diff[]}

const qualifications = {
  comparable: '可比', technical: '技术对照', insufficient: '证据不足', incomparable: '不可比',
}

function delta(before?: number, after?: number) {
  if (typeof before !== 'number' || typeof after !== 'number') return '未知'
  const difference = after - before
  if (Math.abs(difference) < 0.05) return '0'
  return (difference > 0 ? '+' : '') + difference.toLocaleString('zh-CN', {maximumFractionDigits: 1})
}

function EvidenceSide({version, row, common, title}: {
  version: Version; row: Diff; common: Common; title: string
}) {
  const {data, loading, error} = useData<TaskDetail | undefined>('/api/tasks/' + version.id, undefined, common.revision)
  const item = data?.input.cases?.find(entry => entry.id === row.id)
  const summary = data?.attempts.find(entry => entry.id === version.attempt_id)?.summary
  const result = summary?.cases?.find(entry => entry.case_id === row.id)
  return <section>
    <h3>{title} · 修订 {version.revision} · 第 {version.number} 次</h3>
    {loading ? <Loading/> : error ? <LoadError message={error} retry={common.refresh}/> :
      item ? <CaseEvidence item={item} result={result} notify={common.notify} missing="未记录" responseFirst/> :
        <p>缺少该案例</p>}
  </section>
}

function Conditions({version}: {version: Version}) {
  return <section>
    <strong>修订 {version.revision}</strong>
    <p>评测集版本 {version.set_revision} · {version.model} · Agent CLI {version.cli || '未知'}</p>
    <p>Token {typeof version.tokens === 'number' ? version.tokens.toLocaleString() : '未知'} · 耗时 {typeof version.seconds === 'number' ? version.seconds.toFixed(1) + ' 秒' : '未知'}</p>
    <p>skill-up {version.skill_up_version || '未知'} · 时限 {version.timeout ? version.timeout + ' 秒' : '未知'}</p>
    <p className="muted">实际模型 {version.actual || '未核实'} · 第 {version.number} 次 · {date(version.finished_at)}</p>
  </section>
}

export function Comparison(common: Common) {
  const { compareId, attemptId } = common.selection
  const [baseline, setBaseline] = useState('')
  const [selected, setSelected] = useState<Diff>()
  const [filter, setFilter] = useState('changed')
  const params = new URLSearchParams()
  if (attemptId) params.set('attempt_id', attemptId)
  if (baseline) params.set('baseline', baseline)
  const {data, loading, error} = useData<ComparisonData | undefined>('/api/tasks/' + compareId + '/compare?' + params, undefined, common.revision)
  const rows = data?.rows || []
  const comparable = data?.qualification === 'comparable'
  const tones = {comparable: 'PASSED', technical: 'WAITING_RESULT', insufficient: 'REVIEW', incomparable: 'FAILED'}
  const changed = rows.filter(row => row.before !== row.after)
    .sort((left, right) => left.after.localeCompare(right.after))
  const failed = changed.filter(row => row.after === 'FAILED').length
  const active = comparable && changed.length ? filter : ''
  const visible = !active ? rows : active === 'changed' ? changed : changed.filter(row => row.after === active)
  const filters: [string, string, number][] = [
    ['changed', '有变化', changed.length], ['FAILED', '新增失败', failed],
    ['PASSED', '已修复', changed.length - failed], ['', '全部', rows.length],
  ]
  const page = usePagination(visible.length)
  const show = (value: string) => { setFilter(value); page.setPage(0) }
  return <>
    <div className="page-heading comparison-heading"><h1 className="wrap-text">版本对比 <span>{data?.current.skill_name}</span></h1><Button variant="link" onClick={() => common.navigate('tasks', {taskId: compareId, attemptId})}>本次报告</Button></div>
    <section className="panel comparison">
      {loading ? <Loading /> : error || !data ? <LoadError message={error} retry={() => { setBaseline(''); common.refresh() }} /> :
        !data.previous ? <Empty title="暂无更早的有效评测" /> : <>
          <div className="panel-head"><label>对照执行　<select aria-label="对照执行" value={data.previous.attempt_id}
            onChange={event => { setBaseline(event.target.value); show('changed') }}>
            {data.options.map(option => <option key={option.attempt_id} value={option.attempt_id}>修订 {option.revision} · 第 {option.number} 次 · {date(option.finished_at)}{option.technical ? ' · 技术对照' : ''}</option>)}
          </select></label>
            {data.qualification && <Badge value={tones[data.qualification]}>{qualifications[data.qualification]}</Badge>}
            <details className="compare-conditions">
              <summary>对比条件</summary>
              <div><Conditions version={data.previous}/><Conditions version={data.current}/></div>
            </details>
          </div>
          <div className="compare-sides">
            {[data.previous, data.current].map((version, index) => {
              const count = rows.filter(row => (index ? row.after : row.before) === 'PASSED').length
              return <section key={version.attempt_id}>
                <div className="inline wrap"><strong>{index ? '本次' : '对照'} · 修订 {version.revision}</strong>
                  <a className="text-link" target="_blank" rel="noopener noreferrer"
                    href={routeHash('tasks', {taskId: version.id, attemptId: version.attempt_id, fullReport: true})}>报告</a>
                </div>
                {!!rows.length && <div className="inline wrap"><b className="compare-score">{Math.round(count * 1000 / rows.length) / 10}%</b>
                  <span>{count}/{rows.length} 通过</span></div>}
              </section>
            })}
            {comparable && <div className="change-summary"><span className="muted">案例变化</span>
              <span className={failed ? 'error-text' : ''}>新增失败 <b>{failed}</b></span>
              <span className="success-text">已修复 <b>{changed.length - failed}</b></span></div>}
          </div>
          <div className="compare-note">
            {!!data.reasons?.length && <span>条件不同 · {data.reasons.join('、')}</span>}
            {!!data.missing?.length && <span>未核实 · {data.missing.join('、')}</span>}
            {data.qualification === 'technical' && <span>仅供技术核对</span>}
            {!!rows.length && <span>Token {delta(data.previous.tokens, data.current.tokens)}　·　耗时变化 {delta(data.previous.seconds, data.current.seconds)} 秒</span>}
          </div>
          {!!rows.length && <>
            {comparable && <div className="filter-chips padded">
              {filters.map(([key, label, count]) => <button key={key} onClick={() => show(key)}
                disabled={key !== '' && count === 0} className={active === key ? 'active' : ''} aria-pressed={active === key}>
                {label} {count}
              </button>)}
            </div>}
            {visible.length ? <TableScroll label="案例对比"><table><thead><tr><th>案例</th><th>对照</th><th>本次</th>{comparable && <th>变化</th>}<th className="align-right">操作</th></tr></thead>
              <tbody>{visible.slice(page.start, page.end).map(row => <tr key={row.id}>
                <td title={row.id}><Button variant="link" onClick={() => setSelected(row)}>{row.title || row.id}</Button></td>
                {[row.before, row.after].map((value, index) => <td key={index}><span className="narrow-only">{index ? '本次 ' : '对照 '}</span><Badge value={value}>{value === 'PASSED' ? '通过' : '未通过'}</Badge></td>)}
                {comparable && <td className="change-state">{row.before === row.after ? '—' :
                  <Badge value={row.after}>{row.after === 'FAILED' ? '新增失败' : '已修复'}</Badge>}</td>}
                <td className="align-right compare-action"><Button variant="link" onClick={() => setSelected(row)}>对照回复</Button></td>
              </tr>)}</tbody></table></TableScroll> : <p className="padded muted">没有匹配的案例</p>}
            <Pagination {...page} total={visible.length} onPage={page.setPage} onPageSize={page.setPageSize}/>
          </>}
        </>}
    </section>
    {selected && data?.previous && <Dialog title={selected.title || selected.id} wide onClose={() => setSelected(undefined)}>
      <div className="evidence-pair">
        <EvidenceSide title="对照" version={data.previous} row={selected} common={common}/>
        <EvidenceSide title="本次" version={data.current} row={selected} common={common}/>
      </div>
    </Dialog>}
  </>
}
