import { useState } from 'react'
import { Badge, Button, date, Empty, Loading, LoadError, TableScroll, useData } from './ui'
import { Pagination, usePagination } from './Pagination'
import { routeHash } from './workspaceRoute'
import type { Common } from './types'

type Version = {
  skill_name: string; id: string; attempt_id: string; revision: string; finished_at: string; number: number
  set_revision: string; model: string; actual?: string; cli?: string
}
type Diff = { id: string; title: string; before: string; after: string }
type ComparisonData = {current: Version; previous?: Version; options: Version[]; reasons?: string[]; rows?: Diff[]}

function Side({ title, version, count, total }: {title: string; version: Version; count: number; total: number}) {
  return <section>
    <div className="inline"><strong>{title} · 修订 {version.revision}</strong>
      <a className="text-link" target="_blank" rel="noopener noreferrer"
        href={routeHash('tasks', {taskId: version.id, attemptId: version.attempt_id})}>报告</a></div>
    {total > 0 && <p className="compare-score">{count} / {total} 通过 · {Math.round(count * 1000 / total) / 10}%</p>}
    <p>评测集版本 {version.set_revision} · {version.model} · Agent CLI {version.cli || '未知'}</p>
    <p className="muted">实际模型 {version.actual || '未核实'} · 第 {version.number} 次 · {date(version.finished_at)}</p>
  </section>
}

export function Comparison(common: Common) {
  const { compareId, attemptId } = common.selection
  const [baseline, setBaseline] = useState('')
  const [filter, setFilter] = useState('')
  const params = new URLSearchParams()
  if (attemptId) params.set('attempt_id', attemptId)
  if (baseline) params.set('baseline', baseline)
  const {data, loading, error} = useData<ComparisonData | undefined>('/api/tasks/' + compareId + '/compare?' + params, undefined, common.revision)
  const rows = data?.rows || []
  const changed = rows.filter(row => row.before !== row.after)
  const failed = changed.filter(row => row.after === 'FAILED').length
  const visible = !filter ? rows : changed.filter(row => row.after === filter)
  const page = usePagination(visible.length)
  const toggle = (value: string) => { setFilter(value === filter ? '' : value); page.setPage(0) }
  return <>
    <div className="page-heading"><h1 className="wrap-text">版本对比{data && " · " + data.current.skill_name}</h1><Button variant="link" onClick={() => common.navigate('tasks', {taskId: compareId, attemptId})}>本次报告</Button></div>
    <section className="panel comparison">
      {loading ? <Loading /> : error || !data ? <LoadError message={error} retry={() => { setBaseline(''); common.refresh() }} /> :
        !data.previous ? <Empty title="暂无其他版本的有效评测" /> : <>
          <div className="panel-head"><label>对照版本　<select value={data.previous.attempt_id}
            onChange={event => { setBaseline(event.target.value); setFilter(''); page.setPage(0) }}>
            {data.options.map(option => <option key={option.attempt_id} value={option.attempt_id}>修订 {option.revision} · {date(option.finished_at)}</option>)}
          </select></label></div>
          <div className="compare-sides">
            <Side title="对照" version={data.previous} count={rows.filter(row => row.before === 'PASSED').length} total={rows.length}/>
            <Side title="本次" version={data.current} count={rows.filter(row => row.after === 'PASSED').length} total={rows.length}/>
          </div>
          {data.reasons?.length ? <p className="padded small-note">无法直接比较，{data.reasons.join('、')}不同或缺少记录。</p> : <>
            <div className="filter-chips padded">
              <button onClick={() => toggle('')} className={!filter ? 'active' : ''} aria-pressed={!filter}>全部 {rows.length}</button>
              <button onClick={() => toggle('FAILED')} aria-pressed={filter === 'FAILED'}>新增失败 {failed}</button>
              <button onClick={() => toggle('PASSED')} aria-pressed={filter === 'PASSED'}>已修复 {changed.length - failed}</button>
            </div>
            {visible.length ? <TableScroll label="案例对比"><table><thead><tr><th>案例</th><th>对照</th><th>本次</th><th>变化</th></tr></thead>
              <tbody>{visible.slice(page.start, page.end).map(row => <tr key={row.id}>
                <td title={row.id}>{row.title || row.id}</td>
                {[row.before, row.after].map((value, index) => <td key={index}><Badge value={value}>{value === 'PASSED' ? '通过' : '未通过'}</Badge></td>)}
                <td>{row.before === row.after ? '—' : row.after === 'FAILED' ? '新增失败' : '已修复'}</td>
              </tr>)}</tbody></table></TableScroll> : <p className="padded muted">没有匹配的案例</p>}
            <Pagination {...page} total={visible.length} onPage={page.setPage} onPageSize={page.setPageSize}/>
          </>}
        </>}
    </section>
  </>
}
