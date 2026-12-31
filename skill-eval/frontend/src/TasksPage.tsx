import { Pagination, usePagination } from './Pagination'
import { pageWindow } from './pageWindow'
import { routeHash } from './workspaceRoute'
import { ChoiceSelect } from './ChoiceSelect'
import { SkillSearch } from './SkillSearch'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { message, post } from './api'
import { Badge, Button, date, Dialog, Empty, useData, Loading, LoadError, TableScroll, reveal } from './ui'
import type { CaseInfo, Common, Task, TaskDetail, TaskSummary } from './types'
import { cancelNotice, isRunning as running, missingResult, statusOf, taskStates, taskView } from './presentation'

import { Diagnostics, EventLog, TaskStats, type TaskPage } from './TaskInsights'
import { caseMeta } from './casePresentation'
import { CaseEvidence } from './CaseEvidence'
import { ReportAnalysis, downloadSummary } from './ReportAnalysis'

function attemptOutcome(state: string, summary?: TaskSummary) {
  if (state === 'CANCELLED') return 'CANCELLED'
  if (state === 'EXPIRED' || state === 'INTERRUPTED') return 'ERROR'
  return summary?.outcome || summary?.verdict || missingResult(state).status
}

function State({ task }: { task: Task }) { return <Badge value={task.state} context="execution" /> }
function canRetry(task: Task) {
  return ['FAILED', 'INTERRUPTED', 'CANCELLED'].includes(task.state) || (task.state === 'SUCCEEDED' && (task.verdict === 'FAILED' || task.outcome === 'REVIEW' || task.summary?.outcome === 'REVIEW'))
}
export function TasksPage(common: Common) {
  const [selected, setSelected] = useState(common.selection.taskId || '')
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [skillId, setSkillId] = useState('')
  const [more, setMore] = useState(false)
  const [filterReset, setFilterReset] = useState(0)
  const [state, setState] = useState('')
  const [verdict, setVerdict] = useState('')
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [page, setPage] = useState(0)
  const [attemptId, setAttemptId] = useState(common.selection.attemptId || '')
  const [period, setPeriod] = useState(0)
  const changePeriod = (days: number) => {
    const start = new Date()
    start.setDate(start.getDate() - days + 1)
    const local = new Date(start.getTime() - start.getTimezoneOffset() * 60000)
    setPeriod(days)
    setUntil('')
    changeFilter(setSince, days ? local.toISOString().slice(0, 10) : '')
  }
  const [busy, setBusy] = useState(false)
  const [pageSize, setPageSize] = useState(20)
  const retryKeys = useRef(new Map<string, string>())
  const changeFilter = (setter: (value: string) => void, value: string) => { setter(value); setPage(0); setSelected(''); setAttemptId('') }
  const changePage = (value: number) => { setPage(value); setSelected(''); setAttemptId('') }
  const params = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), query, paginated: 'true', compact: 'true' })
  for (const [key, value] of Object.entries({ kind, state, outcome: verdict, skill_id: skillId })) if (value) params.set(key, value)
  if (since) params.set('since', new Date(`${since}T00:00:00`).toISOString())
  if (until) { const end = new Date(`${until}T00:00:00`); end.setDate(end.getDate() + 1); params.set('until', end.toISOString()) }
  const full = common.selection.fullReport
  const tasks = useData<TaskPage | undefined>(full ? null : `/api/tasks?${params}`, undefined, common.revision, 4000)
  useEffect(() => { if (tasks.data) { const next = pageWindow(tasks.data.total, page, pageSize).page; if (next !== page) setPage(next) } }, [tasks.data?.total, page, pageSize])
  const filtered = !!(kind || query || state || verdict || skillId || since || until)
  const resetFilters = () => { setPeriod(0); setKind(''); setQuery(''); setState(''); setVerdict(''); setSkillId(''); setSince(''); setUntil(''); setPage(0); setSelected(''); setAttemptId(''); setFilterReset(value => value + 1) }
  const listed = tasks.data?.items.find(item => item.id === selected)
  const [finishedId, setFinishedId] = useState('')
  const needsPolling = full ? finishedId !== selected : !listed || running(listed.state)
  const poll = needsPolling ? 4000 : 0
  const detail = useData<TaskDetail | undefined>(selected ? `/api/tasks/${selected}` : null, undefined, common.revision, poll)
  useEffect(() => {
    setSelected(common.selection.taskId || '')
    setAttemptId(common.selection.attemptId || '')
  }, [common.selection])
  const closeTask = () => {
    setSelected('')
    if (common.selection.taskId) common.navigate('tasks')
  }
  useEffect(() => {
    if (listed && detail.data && listed.state !== detail.data.state && !running(listed.state) && running(detail.data.state)) common.refresh()
  }, [listed?.state, detail.data?.state])
  useEffect(() => {
    if (full && detail.data) setFinishedId(running(detail.data.state) ? '' : detail.data.id)
  }, [full, detail.data?.id, detail.data?.state])
  const task = detail.data?.id === selected ? detail.data : undefined
  const openTask = (id: string) => { setSelected(id); setAttemptId('') }
  const view = task ? taskView(task, attemptId) : undefined
  const chosenAttempt = view?.attempt
  const summary = view?.summary
  const viewState = view?.state || ''
  const artifacts = view?.artifacts || []
  const artifactBar = <div className="artifact-bar"><strong>原始产物</strong>{artifacts.length ? artifacts.map(item => <div className="inline" key={item.id}>{item.html_available && <a className="text-link" target="_blank" rel="noopener noreferrer" href={`/api/artifacts/${item.id}/report`}>原始报告</a>}<a className="text-link" title="下载原始产物 ZIP" href={`/api/artifacts/${item.id}/download`}>下载 ZIP</a></div>) : <span className="muted">{running(viewState) ? '暂无产物' : '本次未保留产物'}</span>}
    {task?.kind === 'evaluate' && summary && !running(viewState) &&
      <Button variant="link" title="仅导出结论、案例序号和结果" onClick={() =>
        downloadSummary(task.input.cases || [], summary, attemptOutcome(viewState, summary))}>导出脱敏摘要</Button>}
  </div>
  const visible = tasks.data?.items || []
  const action = async (type: 'cancel' | 'retry', target = task as Task | undefined) => {
    if (!target || busy) return
    if (type === 'cancel' && !await common.confirm({ title: '停止任务？', description: `${target.input.skill_name} 将停止等待或执行，已有记录与产物会保留。`, confirmLabel: '停止任务', cancelLabel: '保留任务', danger: true })) return
    if (type === 'retry') {
      const input = target.input
      const suite = input.set_name || (target.kind === 'generate' ? '新建评测集' : '原评测集')
      const revision = input.set_revision ? `，版本 ${input.set_revision}` : ''
      const scope = target.kind === 'generate' ? `目标 ${input.count ?? '原定数量'} 个生成案例` : `执行全部 ${input.case_count ?? input.cases?.length ?? 0} 个案例`
      if (!await common.confirm({
        title: '重跑本次配置？',
        description: `使用 ${input.skill_name}（修订 ${input.skill_revision}）、${suite}${revision}，模型 ${input.model.name}，${scope}。`,
        confirmLabel: '重新排队', cancelLabel: '取消',
      })) return
    }
    setBusy(true)
    try {
      let key = retryKeys.current.get(target.id)
      if (!key) { key = crypto.randomUUID(); retryKeys.current.set(target.id, key) }
      const result = await post<Task>(`/api/tasks/${target.id}/${type}`, undefined, type === 'retry' ? key : undefined)
      if (selected === target.id) setAttemptId('')
      if (type === 'retry') retryKeys.current.delete(target.id)
      common.refresh(); common.notify(type === 'retry' ? '已重新排队。' : cancelNotice(result.state))
    } catch (error) { common.notify(message(error), true) } finally { setBusy(false) }
  }
  return <>{!full && <><div className="page-heading"><div><h1>评测记录</h1></div><Button variant="link" onClick={() => common.navigate('skills')}>新建评测</Button></div>
    {kind !== 'generate' && <TaskStats data={tasks.data} period={period} selected={verdict} filter={value => changeFilter(setVerdict, value)} changePeriod={changePeriod}/>}
    <section className="panel task-list" tabIndex={-1} aria-label="任务列表">
      <div className="list-tools task-tools">
        <input className="search" type="search" maxLength={200} value={query}
          onChange={event => changeFilter(setQuery, event.target.value)} placeholder="搜索 Skill 或任务 ID" aria-label="搜索任务"/>
        <Button variant="link" className="mobile-filters" aria-expanded={more}
          onClick={() => setMore(!more)}>{more ? '收起' : '筛选'}{kind || state || skillId || verdict || (period === -1 && (since || until)) ? ' · 已选' : ''}</Button>
        <div className="task-options" data-open={more}>
          <ChoiceSelect aria-label="任务类型" value={kind} onValueChange={value => { changeFilter(setKind, value); setVerdict('') }}>
            <option value="">全部类型</option><option value="evaluate">评测任务</option><option value="generate">案例生成</option>
          </ChoiceSelect>
          <ChoiceSelect aria-label="执行状态" value={state} onValueChange={value => changeFilter(setState, value)}>
            <option value="">执行状态</option>{taskStates.map(value => <option key={value} value={value}>{statusOf(value, 'execution').label}</option>)}
          </ChoiceSelect>
          <ChoiceSelect aria-label="评测结论" disabled={kind === 'generate'} value={verdict} onValueChange={value => changeFilter(setVerdict, value)}>
            <option value="">评测结论</option><option value="PASSED">全部通过</option><option value="FAILED">未通过</option>
            <option value="VALID">有效评测</option><option value="COVERED">覆盖 Skill</option>
            <option value="TECHNICAL">技术对照</option><option value="ERROR">执行异常</option>
            <option value="REVIEW">待确认</option><option value="CANCELLED">已停止</option>
          </ChoiceSelect>
          <Button variant="link" className="desktop-filters" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? '收起筛选' : '更多筛选'}{skillId || (period === -1 && (since || until)) ? ' · 已选' : ''}
          </Button>
        </div>
        {filtered && <Button variant="link" onClick={resetFilters}>清除</Button>}
        <span className="list-count muted">{verdict === 'COVERED' ? '每个 Skill 最近一次有效评测' : ''} 共 {tasks.data?.total ?? '—'} 条</span>
        {more && <div className="advanced-fields">
          <SkillSearch key={filterReset} value={skillId} onChange={value => changeFilter(setSkillId, value)}
            label="指定 Skill" placeholder="按名称或 ID 精确选择" showHint={false}/>
          <label><span>开始日期</span><input aria-label="开始日期" type="date" value={since}
            onChange={event => { setPeriod(-1); changeFilter(setSince, event.target.value) }}/></label>
          <label><span>结束日期</span><input aria-label="结束日期" type="date" min={since || undefined} value={until}
            onChange={event => { setPeriod(-1); changeFilter(setUntil, event.target.value) }}/></label>
        </div>}
      </div>
      {tasks.loading ? <Loading label="正在读取任务…" /> : tasks.error && !visible.length ? <LoadError message={tasks.error} retry={common.refresh} /> : visible.length ? <TableScroll tall={pageSize > 20} label="评测任务结果"><table className="tasks-table" role="table"><thead><tr><th>Skill</th><th>修订</th><th>任务类型</th><th>执行状态</th><th>评测结论</th><th>创建时间</th><th className="align-right">操作</th></tr></thead><tbody>{visible.map(item => <tr key={item.id} role="row" className={item.id === selected ? 'selected' : ''} onClick={() => openTask(item.id)}><td><button className="row-title" aria-current={selected === item.id ? 'true' : undefined} onClick={event => { event.stopPropagation(); openTask(item.id) }} title={item.input.skill_name}>{item.input.skill_name}</button></td><td className="task-revision" title={item.id}><span className="narrow-only">修订 </span>{item.input.skill_revision ?? '—'}</td><td className="task-type" data-standard={item.kind === 'evaluate' && !item.input.technical}>{item.kind === 'evaluate' ? item.input.technical ? '技术对照' : '标准评测' : '案例生成'}</td><td className="task-state"><State task={item} /></td><td className="task-verdict">{item.kind === 'evaluate' ? <Badge value={item.outcome || item.verdict || (item.state === 'QUEUED' ? 'PENDING' : running(item.state) ? 'WAITING_RESULT' : 'INCOMPLETE')} /> : item.state === 'SUCCEEDED' ? <span className="muted">草稿已保存</span> : '—'}</td><td className="task-date muted">{date(item.created_at)}</td><td className="task-actions"><button className="text-button" aria-label={`查看 ${item.input.skill_name} 任务 ${item.id.slice(0, 8)} 详情`} onClick={event => { event.stopPropagation(); openTask(item.id) }}>详情</button>{running(item.state) && <Button variant="link" disabled={busy || item.state === 'CANCEL_REQUESTED'} onClick={event => { event.stopPropagation(); void action('cancel', item) }}>停止</Button>}{canRetry(item) && <Button variant="link" disabled={busy} onClick={event => { event.stopPropagation(); void action('retry', item) }}>重跑</Button>}</td></tr>)}</tbody></table></TableScroll> : <Empty title={filtered ? '没有匹配的任务' : '还没有评测记录'} description={filtered ? '调整或清除筛选条件，再试一次。' : '选择 Skill 和版本，完成第一次评测。'}><Button variant="link" onClick={() => filtered ? resetFilters() : common.navigate('skills')}>{filtered ? '清除筛选' : '选择 Skill'}</Button></Empty>}
      <Pagination label="评测记录分页" total={tasks.data?.total} page={page} pageSize={pageSize} onPage={changePage} onPageSize={value => { setPageSize(value); changePage(0) }} disabled={tasks.loading} />
      {tasks.error && visible.length > 0 && <div className="notice error" role="alert"><span>列表未更新，保留上次结果。{tasks.error}</span><Button variant="link" onClick={common.refresh}>重试</Button></div>}
    </section></>}
    {selected && <ReportContainer full={full} close={closeTask}>
    {detail.loading && <Loading label="正在读取任务详情…" />}
    {detail.error && <LoadError message={detail.error} retry={common.refresh} />}
    {task && <section className="task-detail" tabIndex={-1} aria-label="任务详情"><div className="panel-head"><div><div className="inline"><h2>{task.input.skill_name}</h2>{!view?.current && <span className="task-kind">第 {chosenAttempt?.number} 次执行</span>}<Badge value={viewState} context="execution" /><span className="task-kind">{task.kind === 'evaluate' ? task.input.technical ? '技术对照 · 不计入质量统计' : '标准评测 · 全部案例' : '案例生成'}</span></div></div><div className="actions wrap">{task.kind === 'evaluate' && chosenAttempt && ['PASSED', 'FAILED'].includes(attemptOutcome(viewState, summary)) &&
        <a className="text-link compare-link" target="_blank" rel="noopener noreferrer"
          href={routeHash('tasks', {compareId: task.id, attemptId: chosenAttempt.id})}>版本对比</a>}
        {!full && task.kind === 'evaluate' && <a className="text-link" target="_blank" rel="noopener noreferrer"
          href={routeHash('tasks', {taskId: task.id, attemptId: chosenAttempt?.id, fullReport: true})}>独立窗口</a>}
        {running(task.state) && <Button busy={busy} disabled={task.state === 'CANCEL_REQUESTED'} onClick={() => action('cancel')}>停止</Button>}{canRetry(task) && <Button busy={busy} onClick={() => action('retry')}>重跑</Button>}{task.kind === 'evaluate' && <Button variant="link" onClick={() => common.navigate('skills', { skillId: task.input.skill_id })}>评测当前版本</Button>}</div></div>
      {view?.current && task.waiting_reason && task.state === 'QUEUED' && <div className="callout in-panel actions wrap"><span>{task.waiting_reason}</span>{task.state === 'QUEUED' && task.waiting_reason !== '排队中' && <Button variant="link" onClick={() => common.navigate('settings')}>Worker 状态</Button>}</div>}
      {(task.attempts.length > 1 || (!task.current_attempt_id && task.attempts.length > 0)) &&
        <div className="attempt-bar"><div className="control-field">执行记录 <ChoiceSelect aria-label="执行记录" value={chosenAttempt?.id || ''} onValueChange={value => setAttemptId(value)}>{!task.current_attempt_id && <option value="">当前任务 · {statusOf(task.state, 'execution').label}</option>}{task.attempts.map(item => <option key={item.id} value={item.id}>第 {item.number} 次 · {item.worker_name} · {date(item.created_at)}</option>)}</ChoiceSelect></div></div>}
      {!view?.current && <div className="callout in-panel actions wrap"><span>任务当前状态</span><State task={task} /><Button variant="link" onClick={() => setAttemptId('')}>返回当前执行</Button></div>}
      {viewState === 'CANCELLED' && <p className="task-status-note" role="status">任务已停止，已有记录已保留。</p>}
      {viewState === 'CANCEL_REQUESTED' && <p className="task-status-note" role="status">正在停止，已有记录会保留。</p>}

      <Diagnostics task={task} attempt={chosenAttempt} state={viewState} summary={summary} settings={() => common.navigate('settings')}/>
      {summary?.reason && viewState !== 'CANCELLED' && <div className={`outcome-reason ${viewState === 'FAILED' || summary.verdict === 'FAILED' || summary.verdict === 'INCOMPLETE' ? 'attention' : ''}`}><strong>{viewState === 'FAILED' ? '失败原因' : '结果说明'}</strong><p>{summary.reason}</p></div>}
      {task.kind === 'generate' && artifactBar}
      {task.kind === 'generate' ? <div className="padded">{summary?.draft_id ? <><p>已保留 {summary.actual_count || 0} 个案例的草稿{summary.target_count ? `，目标 ${summary.target_count} 个` : ''}。</p>{summary.count_notice && <p className="small-note">{summary.count_notice}</p>}<p className="small-note">请审查案例、断言和附件，保存并启用后再评测。</p><a className="text-link" target="_blank" rel="noopener noreferrer" href={routeHash('sets', { setId: summary.set_id, setVersionId: summary.draft_id })}>维护草稿</a></> : <p className="muted">{viewState === 'CANCELLED' ? '任务已停止，未生成草稿。' : viewState === 'CANCEL_REQUESTED' ? '正在停止，尚无草稿。' : running(viewState) ? '等待生成草稿。' : '未生成草稿，请查看执行日志。'}</p>}</div> : <CaseResults
        key={`${task.id}/${chosenAttempt?.id || 'pending'}`}
        cases={task.input.cases || []}
        summary={summary}
        state={viewState}
        verdict={attemptOutcome(viewState, summary)}
        task={task}
        attemptId={chosenAttempt?.id}
        common={common}
        artifacts={artifactBar}
      />}
      <details className="task-input-details">
        <summary>输入与版本 <span>修订 {task.input.skill_revision} · {task.input.model.name}</span></summary>
        <dl className="task-context snapshot-grid" aria-label="本次输入与版本">
          <div><dt>Skill 版本</dt><dd>修订 {task.input.skill_revision}</dd></div>
          <div><dt>评测集</dt><dd>{task.input.set_name || '新建评测集'}{task.input.set_revision ? ` · 版本 ${task.input.set_revision}` : ''}</dd></div>
          {chosenAttempt && <div><dt>Worker</dt><dd>{chosenAttempt.worker_name} · {date(chosenAttempt.created_at)}</dd></div>}
          <div><dt>请求模型</dt><dd>{task.input.model.name}</dd></div>
          <div><dt>实际模型</dt><dd>{typeof summary?.actual_model === 'string' && summary.actual_model || '未核实'}</dd></div>
        </dl>
        <p className="task-created muted wrap-text">任务 ID　{task.id}</p>
        <p className="task-created muted">创建于 {date(task.created_at)}</p>
      </details>
      {chosenAttempt && <EventLog key={chosenAttempt.id} taskId={task.id} attempt={chosenAttempt.id}
        state={viewState} revision={common.revision} retry={common.refresh} />}
    </section>}
    </ReportContainer>}
  </>
}

function ReportContainer({full, close, children}: {full?: boolean; close: () => void; children: ReactNode}) {
  if (full) return <section className="panel report-page"><Button variant="link" onClick={close}>评测记录</Button>{children}</section>
  return <Dialog drawer="large" title="评测详情" onClose={close}>{children}</Dialog>
}

function CaseResults({ cases, summary, state, verdict, artifacts, task, attemptId, common }: {
  cases: CaseInfo[]; summary?: TaskSummary; state: string; verdict: string; artifacts: ReactNode; task: Task; attemptId?: string; common: Common
}) {
  const judges: Record<string, string> = { rule_based: '规则', agent_judge: '语义', script: '脚本' }
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [openRows, setOpenRows] = useState<Set<string> | null>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const results = new Map(summary?.cases?.map(result => [result.case_id, result]))
  const missing = missingResult(state)
  const caseStatus = (id: string) => {
    const result = results.get(id)
    if (!result) return missing.status
    if (result.raw?.status === 'ERROR') return 'ERROR'
    return result.verdict === 'INCOMPLETE' ? 'REVIEW' : result.verdict
  }
  const errors = cases.filter(item => caseStatus(item.id) === 'ERROR').length
  const review = cases.filter(item => caseStatus(item.id) === 'REVIEW').length
  const rows = cases.filter(item => `${item.title} ${item.id}`.toLowerCase().includes(query.trim().toLowerCase()) && (!filter || caseStatus(item.id) === filter))
  const paging = usePagination(rows.length)
  const failures = cases.filter(item => caseStatus(item.id) === 'FAILED')
  const firstFailure = failures[0]?.id
  const { setPage } = paging
  const visibleRows = rows.slice(paging.start, paging.end)
  const defaultRow = visibleRows.find(item => item.id === firstFailure) ?? visibleRows[0]
  const expandedIds = openRows ?? new Set(defaultRow ? [defaultRow.id] : [])
  const [focusedFailure, setFocusedFailure] = useState(firstFailure)
  const failureIndex = failures.findIndex(item => item.id === focusedFailure)
  const initial = useRef(true)
  useEffect(() => {
    if (!initial.current || !summary?.cases) return
    initial.current = false
    if (firstFailure && !filter && !query && openRows === null) {
      setPage(Math.floor(cases.findIndex(item => item.id === firstFailure) / paging.pageSize))
      setFocusedFailure(firstFailure)
    }
  }, [firstFailure, summary?.cases])
  const failedCount = summary?.failed ?? 0
  const [target, setTarget] = useState('')
  const locate = (id: string) => {
    const index = cases.findIndex(item => item.id === id)
    if (index < 0) return
    setQuery('')
    setFilter('')
    setPage(Math.floor(index / paging.pageSize))
    setOpenRows(new Set([id]))
    if (caseStatus(id) === 'FAILED') setFocusedFailure(id)
    setTarget(id)
  }
  useEffect(() => {
    if (!target) return
    const trigger = document.getElementById('case-' + target)
    trigger?.focus({preventScroll: true})
    trigger?.scrollIntoView({block: 'start'})
    setTarget('')
  }, [target])
  const toggleFailures = (value = 'FAILED') => {
    setFilter(filter === value ? '' : value)
    setQuery('')
    setPage(0)
    setOpenRows(null)
    setFocusedFailure(firstFailure)
    reveal(resultsHeading.current, true)
  }
  return <>
    {(cases.length !== 1 || !['PASSED', 'FAILED'].includes(verdict)) && <div className="result-summary">
      <div><span>评测结论</span><Badge value={verdict} /></div>
      <div><strong>{summary?.passed ?? 0}<small> / {cases.length}</small></strong><span>案例通过</span></div>
      <div>{failedCount > 0 ? <Button variant="link" className="failure-count" aria-label={`${failedCount} 个案例未通过，${filter === 'FAILED' ? '显示全部案例' : '只看未通过案例'}`} aria-pressed={filter === 'FAILED'} onClick={() => toggleFailures()}><strong>{failedCount}</strong>案例未通过</Button> : <><strong>0</strong><span>案例未通过</span></>}</div>
      {errors > 0 && <Button variant="link" className="failure-count" onClick={() => toggleFailures('ERROR')}><strong>{errors}</strong>执行异常</Button>}
      {review > 0 && <Button variant="link" className="failure-count" onClick={() => toggleFailures('REVIEW')}><strong>{review}</strong>待确认</Button>}
    </div>}
    {!!summary?.unexpected_cases?.length && <details className="wrap-text"><summary>额外案例 · {summary.unexpected_cases.length}</summary>{summary.unexpected_cases.join('、')}</details>}
    {attemptId && <ReportAnalysis taskId={task.id} attemptId={attemptId} cases={cases} active={running(state)}
      revision={common.revision} retry={common.refresh} locate={locate}/>}
    <section className="case-results" aria-label="案例结论">
      <div className="case-results-toolbar">
        <h3 ref={resultsHeading} tabIndex={-1}>案例结论</h3>
        {failures.length > 1 && <div className="inline">
          <Button variant="link" disabled={failureIndex <= 0} onClick={() => locate(failures[failureIndex - 1].id)}>上一个失败</Button>
          <Button variant="link" disabled={failureIndex >= failures.length - 1} onClick={() => locate(failures[failureIndex + 1].id)}>下一个失败</Button>
        </div>}
        {cases.length > 1 && <div className="case-results-controls actions wrap">
          {(filter || query) && <Button variant="link" onClick={() => toggleFailures(filter)}>显示全部</Button>}
          {cases.length > 5 && <input className="search" aria-label="搜索案例结果" placeholder="搜索案例或 ID" value={query}
            onChange={event => { setQuery(event.target.value); setPage(0); setOpenRows(null) }}/>}
          <ChoiceSelect aria-label="筛选案例结果" value={filter} onValueChange={value => {
            setFilter(value); setPage(0); setOpenRows(null)
          }}>
            <option value="">全部结果</option><option value="FAILED">未通过</option><option value="ERROR">执行异常</option>
            <option value="REVIEW">待确认</option><option value="INCOMPLETE">未完成</option><option value="PASSED">已通过</option>
          </ChoiceSelect>
        </div>}
        <span className="muted">{rows.length} 个案例</span>
      </div>
      {visibleRows.map(item => {
        const result = results.get(item.id)
        const status = caseStatus(item.id)
        const info = caseMeta(result?.raw?.duration_ms, result?.raw?.grading?.assertion_results)
        const open = expandedIds.has(item.id)
        return <details key={item.id} className="case-sheet" data-status={status} open={open}>
          <summary id={'case-' + item.id} onClick={event => {
            event.preventDefault()
            const next = new Set(expandedIds)
            if (open) next.delete(item.id)
            else next.add(item.id)
            if (!open && status === 'FAILED') setFocusedFailure(item.id)
            setOpenRows(next)
          }}>
            <Badge value={status}>{status === 'PASSED' ? '通过' : undefined}</Badge>
            <div title={item.id + ' · ' + (judges[item.judge] || item.judge)}>
              <strong>{item.title || item.id}</strong>
              {info && <small className="muted">{info}</small>}
            </div>
            <span className="case-toggle" aria-hidden="true">{open ? '−' : '+'}</span>
          </summary>
          {open && <CaseEvidence item={item} result={result} notify={common.notify} missing={missing.text}/>}
        </details>
      })}
      {!rows.length && <p className="muted padded">{cases.length ? '没有匹配的案例。' : '没有案例。'}</p>}
      {cases.length > 20 && <Pagination label="案例结果分页" total={rows.length} page={paging.page} pageSize={paging.pageSize}
        onPage={page => { setOpenRows(null); setPage(page); reveal(resultsHeading.current, true) }}
        onPageSize={size => { setOpenRows(null); paging.setPageSize(size) }}/>}
    </section>
    {artifacts}
  </>
}
