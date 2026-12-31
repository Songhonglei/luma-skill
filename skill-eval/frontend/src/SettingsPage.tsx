import { Pagination, usePagination } from './Pagination'
import { ChoiceSelect } from './ChoiceSelect'
import { useEffect, useRef, useState } from 'react'
import { api, message, post, validationIssue } from './api'
import { Badge, Button, date, Dialog, Empty, Loading, TableScroll, useFieldError } from './ui'
import type { Common, Model } from './types'
import { WorkerOnboarding } from './WorkerOnboarding'
import { agentConnectionLabel, connectionCheckStatus } from './presentation'

export function SettingsPage(common: Common) {
  const [model, setModel] = useState(common.settings?.model?.name || '')
  const [workerId, setWorkerId] = useState('')
  const [busy, setBusy] = useState('')
  const [showLogin, setShowLogin] = useState(false)
  const [editModel, setEditModel] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [password, setPassword] = useState('')
  const [modelError, setModelError] = useState('')
  const [modelErrorField, setModelErrorField] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [workerDetailId, setWorkerDetailId] = useState('')
  const [showRevoked, setShowRevoked] = useState(false)
  const modelInput = useRef<HTMLInputElement>(null)
  const connectionInput = useRef<HTMLElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const connectionError = useFieldError(modelErrorField === 'worker_id' ? modelError : '', connectionInput)
  const modelNameError = useFieldError(modelErrorField !== 'worker_id' ? modelError : '', modelInput)
  const passwordFieldError = useFieldError(passwordError, passwordInput)
  const workerDetail = common.workers.find(worker => worker.id === workerDetailId)
  const filteredWorkers = common.workers.filter(worker => showRevoked || !worker.revoked)
  const paging = usePagination(common.workersLoading ? undefined : filteredWorkers.length)
  const visibleWorkers = filteredWorkers.slice(paging.start, paging.end)
  const activeWorkers = common.workers.filter(worker => !worker.revoked)
  const available = activeWorkers.filter(worker => worker.capabilities.connection_fingerprint)
  useEffect(() => { if (!model && common.settings?.model?.name) setModel(common.settings.model.name) }, [common.settings?.model?.id])
  const action = async (name: string, operation: () => Promise<void>) => {
    setBusy(name); if (name === 'model') setModelError(''); if (name === 'password') setPasswordError('')
    try { await operation() } catch (error) {
      if (validationIssue(error) && name === 'model') { setModelError(message(error)); setModelErrorField(validationIssue(error)!.field) }
      else if (validationIssue(error) && name === 'password') setPasswordError(message(error))
      else common.notify(message(error), true)
    } finally { setBusy('') }
  }
  const configured = common.settings?.model
  const loggedIn = activeWorkers.some(worker => worker.capabilities.login_configured)
  const savedWorkers = available.filter(worker => worker.capabilities.connection_fingerprint === configured?.connection_fingerprint)
  const selectedWorker = available.find(worker => worker.id === workerId) || savedWorkers[0] || (configured ? undefined : available[0])
  const selectedWorkerId = selectedWorker?.id || ''
  const readyWorkers = savedWorkers.filter(worker => worker.online && worker.capabilities.login_configured)
  const checkWorker = readyWorkers.find(worker => worker.id === selectedWorkerId) || readyWorkers[0]
  const draftChanged = configured
    ? configured.name !== model.trim() || (!!workerId && configured.connection_fingerprint !== selectedWorker?.capabilities.connection_fingerprint)
    : !!model.trim() || !!workerId
  useEffect(() => {
    common.setDirty(draftChanged)
    return () => common.setDirty(false)
  }, [draftChanged, common.setDirty])
  useEffect(() => {
    common.setEditingBusy(!!busy)
    return () => common.setEditingBusy(false)
  }, [busy, common.setEditingBusy])
  const lastCheckWorker = checkWorker || savedWorkers.find(worker => worker.id === selectedWorkerId) || savedWorkers[0]
  const lastCheck = lastCheckWorker?.probe_result
  const savedCheckStatus = lastCheckWorker ? connectionCheckStatus(lastCheckWorker, configured) : 'UNCHECKED'
  const checkStatus = draftChanged && savedCheckStatus !== 'UNCHECKED' ? 'PROBE_STALE' : savedCheckStatus
  const checked = !draftChanged && !!checkWorker && connectionCheckStatus(checkWorker, configured) === 'PROBE_PASSED'
  let checkNote = '保存配置后可检查连接。'
  if (draftChanged && configured) checkNote = '有未保存的更改，保存后可检查。'
  else if (lastCheckWorker?.probe_request && checkStatus === 'PROBE_PENDING') checkNote = `${lastCheckWorker.name} 正在检查 ${lastCheckWorker.probe_request.model}。`
  else if (lastCheckWorker?.probe_request && checkStatus === 'PROBE_STALE') checkNote = '上一项检查完成后，可检查当前配置。'
  else if (checkWorker) checkNote = `检查使用 ${checkWorker.name}，调用一次模型。`
  else if (configured) checkNote = '等待已登录且匹配当前配置的 Worker 上线。'
  const check = async () => {
    if (!checkWorker || !configured || draftChanged) return
    await action('probe', async () => {
      await post(`/api/workers/${checkWorker.id}/probe?expected_model_id=${configured.id}`, undefined, crypto.randomUUID())
      common.refresh()
      common.notify('连接检查已提交，将调用一次模型。')
    })
  }
  const revoke = async () => {
    if (!workerDetail || !await common.confirm({
      title: `撤销 ${workerDetail.name}？`,
      description: '这个 Worker 将无法继续连接，正在执行的任务会中断。需要重新接入才能恢复。',
      confirmLabel: '撤销连接', cancelLabel: '保留连接', danger: true,
    })) return
    await action('revoke', async () => {
      await post(`/api/workers/${workerDetail.id}/revoke`)
      common.refresh()
      common.notify('Worker 已撤销。')
    })
  }
  const firstSetup = !configured || !activeWorkers.length
  const online = activeWorkers.filter(worker => worker.online)
  const showModel = firstSetup || editModel || draftChanged
  const openModel = () => {
    setEditModel(true)
    requestAnimationFrame(() => modelInput.current?.focus())
  }
  const steps = [
    { title: '接入 Worker', done: activeWorkers.length > 0, run: () => setShowOnboarding(true), note: '复制安装指令，再授权接入' },
    { title: '登录 Agent', done: loggedIn, run: () => setShowLogin(true), note: '在 Worker 所在电脑完成登录' },
    { title: '选择模型', done: !!configured, run: openModel, note: '保存连接与可用模型名称' },
    { title: '检查连接', done: checked, run: () => {
      setEditModel(true)
      requestAnimationFrame(() => document.getElementById('check-connection')?.scrollIntoView({block:'center'}))
    }, note: '明确点击后才会调用模型' },
  ]
  if (common.workersLoading || common.settingsLoading) return <><div className="page-heading"><div><h1>系统配置</h1></div></div><Loading label="正在读取执行配置…" /></>
  return <><div className="page-heading"><div><h1>系统配置</h1></div></div>
    {firstSetup ? <ol className="setup-steps" aria-label="配置步骤">
      {steps.map((step, index) => <li key={step.title} className={step.done ? 'done' : ''}>
        <span className="step-number" aria-label={step.done ? '已完成' : '待完成'}>{step.done ? '✓' : index + 1}</span>
        <div><Button variant="link" onClick={step.run}>{step.title}</Button><small>{step.note}</small></div>
      </li>)}
    </ol> : <section className="panel connection-summary">
      <div className="connection-status">
        <div><span>Worker</span><strong>{online.length ? online.length + ' 个在线' : '离线'}</strong></div>
        <div><span>Agent 登录</span><strong>{savedWorkers.some(item => item.capabilities.login_configured) ? '已配置' : '待登录'}</strong></div>
        <div><span>当前模型</span><strong>{configured.name}</strong></div>
        <div><span>连接检查</span><Badge value={checkWorker ? checkStatus : 'UNCHECKED'}/></div>
      </div>
      <div className="connection-actions">
        <span role="status">{!online.length ? 'Worker 离线。请在执行电脑启动 Worker，恢复后会自动领取排队任务。' :
          !savedWorkers.some(item => item.online) ? '当前连接没有在线 Worker，请检查模型配置。' :
          !checkWorker ? '请在执行电脑登录 Agent。' : checkNote}</span>
        {!checkWorker && <Button variant="link" onClick={() => setShowLogin(true)}>接入指引</Button>}
        {checkWorker && !showModel && <Button variant="link" disabled={!!busy || !!checkWorker.probe_request} onClick={check}>检查连接</Button>}
        <Button variant="link" disabled={!!busy || !!draftChanged} aria-expanded={!!showModel}
          onClick={() => setEditModel(!editModel)}>{showModel ? '收起配置' : '模型配置'}</Button>
      </div>
    </section>}
    {showLogin && <Dialog title="接入指引" onClose={() => setShowLogin(false)}>
      <p>先启动 Worker，再在同一执行环境登录 Agent。使用内置 Worker 时，在安装目录运行以下命令。</p>
      <pre>docker compose up -d worker{'\n'}docker compose exec -it worker codex login --device-auth</pre>
      <p>独立 Worker 需在所选登录目录完成登录，随后启动 start-worker。恢复连接后会领取匹配的排队任务，可能产生模型费用。</p>
      <Button variant="link" onClick={() => { setShowLogin(false); setShowOnboarding(true) }}>接入新 Worker</Button>
    </Dialog>}
    {showModel && <section className="panel settings-model">
      <div className="panel-head"><h2>模型与连接</h2></div>
      <form className="settings-form" onSubmit={event => {
        event.preventDefault()
        void action('model', async () => {
          await api<Model>('/api/settings/model', { method: 'PUT', body: JSON.stringify({ name: model, worker_id: selectedWorkerId }) })
          common.refresh()
          common.notify('模型配置已保存。')
        })
      }}>
        <div className="settings-model-fields">
          <div className="field"><span id={`${connectionError.id}-label`}>Agent 连接</span><ChoiceSelect aria-labelledby={`${connectionError.id}-label`} controlRef={connectionInput} {...connectionError.props} required disabled={!available.length} value={selectedWorkerId} onValueChange={value => { setWorkerId(value); if (modelErrorField === 'worker_id') setModelError('') }}><option value="" disabled>选择已接入的 Worker 连接</option>{available.map(worker => <option key={worker.id} value={worker.id}>{worker.name} · {agentConnectionLabel(worker.capabilities.connection_label)}{worker.online ? '' : ' · 离线'}</option>)}</ChoiceSelect>
            {modelError && modelErrorField === 'worker_id' && <span id={connectionError.id} className="field-error" role="alert">{modelError}</span>}
            {!available.length && <small className="muted">先接入 Worker，并在执行电脑登录 Agent。</small>}
          </div>
          <div className="field">
            <label htmlFor={`${modelNameError.id}-input`}>模型名称</label>
            <input id={`${modelNameError.id}-input`} ref={modelInput} {...modelNameError.props} required maxLength={200} value={model} onChange={event => { setModel(event.target.value); if (modelErrorField !== 'worker_id') setModelError('') }} placeholder="输入当前连接可用的模型名称" />
            {modelNameError.props['aria-invalid'] && <span id={modelNameError.id} className="field-error" role="alert">{modelError}</span>}
          </div>
        </div>
        <div className="actions wrap">
          <Button type="submit" variant="primary" busy={busy === 'model'} disabled={!selectedWorkerId || !model.trim() || !draftChanged || !!busy}>保存配置</Button>
          <Button id="check-connection" type="button" busy={busy === 'probe'} disabled={!checkWorker || draftChanged || !!checkWorker?.probe_request || !!busy} onClick={check}>检查连接</Button>
        </div>
        {firstSetup && <div className="model-check-note" role="status">
          <Badge value={checkStatus} />
          <span>{checkNote}</span>
        </div>}
        {lastCheck && <p className="model-check-history muted">上次检查 {lastCheck.model} · {lastCheck.checked_at ? date(lastCheck.checked_at) : '时间未记录'}{lastCheckWorker && ` · ${lastCheckWorker.name}`}</p>}
      </form>
    </section>}
    <section className="panel">
      <div className="panel-head"><div className="inline"><h2>Worker</h2><span className="count">{activeWorkers.length}</span></div><Button variant="link" disabled={!common.settings} onClick={() => setShowOnboarding(true)}>接入 Worker</Button></div>
      {firstSetup && activeWorkers.length > 0 && activeWorkers.every(worker => !worker.online) && <div className="callout in-panel" role="status">Worker 离线。请在执行电脑启动 Worker，检查网络和中心地址；恢复后自动领取排队任务。</div>}
      {common.workers.some(worker => worker.revoked) && <div className="worker-list-options"><label><input type="checkbox" checked={showRevoked} onChange={event => { setShowRevoked(event.target.checked); paging.setPage(0) }} />显示已撤销（{common.workers.filter(worker => worker.revoked).length}）</label></div>}
      {!filteredWorkers.length ? <Empty title="连接 Worker" description="复制安装指令到执行电脑，安装后再授权接入。" /> : <TableScroll label="Worker 列表" tall>
        <table className="workers-table" role="table"><thead><tr><th>Worker</th><th>状态</th><th>Agent 登录</th><th>连接检查</th><th>最近连接</th><th className="align-right">操作</th></tr></thead>
          <tbody>{visibleWorkers.map(worker => <tr key={worker.id} role="row">
            <td className="worker-name"><strong title={worker.name}>{worker.name}</strong></td>
            <td className="worker-state"><Badge value={worker.revoked ? 'REVOKED' : worker.online ? 'ONLINE' : 'OFFLINE'} /></td>
            <td className="worker-login">{worker.capabilities.login_configured ? '已配置' : '待登录'}</td>
            <td className="worker-check"><Badge value={connectionCheckStatus(worker, configured)} /></td>
            <td className="worker-date muted">{date(worker.last_seen)}</td>
            <td className="worker-actions align-right"><Button variant="link" aria-label={`查看 ${worker.name} 详情`} onClick={() => setWorkerDetailId(worker.id)}>详情</Button></td>
          </tr>)}</tbody>
        </table></TableScroll>}
      <Pagination label="Worker 分页" total={filteredWorkers.length} page={paging.page} pageSize={paging.pageSize} onPage={paging.setPage} onPageSize={paging.setPageSize} />
    </section>
    <details className="panel environment-panel"><summary>运行环境与账号</summary><dl className="config-list"><dt>执行引擎</dt><dd>Agent CLI {common.settings?.required_versions.codex}</dd><dt>评测工具</dt><dd>skill-up {common.settings?.required_versions.skill_up}</dd><dt>执行方式</dt><dd>标准评测 · 全部案例 · 单裁判</dd><dt>数据存储</dt><dd>PostgreSQL + 本机文件库</dd><dt>中心地址</dt><dd className="wrap-text">{common.settings?.public_url}</dd></dl><div className="settings-foot"><span>单管理员密码登录</span><button className="text-button" onClick={() => setShowPassword(true)}>修改密码</button></div></details>
    {showOnboarding && common.settings && <WorkerOnboarding settings={common.settings} onClose={() => setShowOnboarding(false)} notify={common.notify} />}
    {workerDetail && <Dialog drawer="regular" title="Worker 详情" onClose={() => setWorkerDetailId('')}><dl className="set-info-list"><dt>名称</dt><dd>{workerDetail.name}</dd><dt>平台</dt><dd>{workerDetail.builtin ? '内置 Worker' : workerDetail.capabilities.platform || '独立 Worker'}</dd><dt>Agent CLI</dt><dd>{workerDetail.capabilities.codex_version || '未检测到'}</dd><dt>skill-up</dt><dd>{workerDetail.capabilities.skill_up_version || '未检测到'}</dd><dt>最近连接</dt><dd>{date(workerDetail.last_seen)}</dd><dt>检查模型</dt><dd>{workerDetail.probe_result?.model || '未检查'}</dd><dt>检查时间</dt><dd>{workerDetail.probe_result?.checked_at ? date(workerDetail.probe_result.checked_at) : '未记录'}</dd></dl>{workerDetail.probe_result?.message && <><h3 className="detail-section-title">检查详情</h3><pre>{workerDetail.probe_result.message}</pre></>}{workerDetail.capabilities.diagnostic && <><h3 className="detail-section-title">诊断</h3><pre>{workerDetail.capabilities.diagnostic}</pre></>}<div className="dialog-actions">{!workerDetail.revoked && <Button variant="danger-button" disabled={!!busy} onClick={revoke}>撤销连接</Button>}<Button variant="link" onClick={() => setWorkerDetailId('')}>关闭</Button></div></Dialog>}
    {showPassword && <Dialog title="修改管理员密码" onClose={() => setShowPassword(false)}><form onSubmit={event => { event.preventDefault(); void action('password', async () => { await post('/api/settings/password', { password }); setPassword(''); setShowPassword(false); common.notify('密码已更新，其他登录会话已退出。') }) }}><div className="field"><label htmlFor={`${passwordFieldError.id}-input`}>新密码</label><input id={`${passwordFieldError.id}-input`} ref={passwordInput} {...passwordFieldError.props} data-initial-focus="true" type="password" required minLength={10} maxLength={200} autoComplete="new-password" value={password} onChange={event => { setPassword(event.target.value); setPasswordError('') }} placeholder="至少 10 个字符" />{passwordError && <span id={passwordFieldError.id} className="field-error" role="alert">{passwordError}</span>}</div><div className="dialog-actions"><Button variant="link" onClick={() => setShowPassword(false)}>取消</Button><Button variant="primary" type="submit" busy={busy === 'password'}>保存</Button></div></form></Dialog>}
  </>
}
