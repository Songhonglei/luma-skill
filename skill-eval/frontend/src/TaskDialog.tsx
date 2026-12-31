import { useRef, useState } from 'react'
import { ChoiceSelect } from './ChoiceSelect'
import { message, post, validationIssue } from './api'
import { Button, Dialog, useFieldError } from './ui'
import { skillIdentity } from './presentation'
import type { Common, EvalSet, Skill, Task } from './types'

export function TaskDialog({ common, skill, versionId, revision, kind, generationSets, onClose, onImport }: {
  common: Common; skill: Skill; versionId: string; revision: number; kind: 'generate' | 'evaluate'; generationSets?: EvalSet[];
  onClose: () => void; onImport?: () => void
}) {
  const [model] = useState(common.settings?.model)
  const ready = common.workers.some(worker => worker.online && !worker.revoked && worker.capabilities.login_configured && worker.capabilities.connection_fingerprint === model?.connection_fingerprint)
  const [key] = useState(() => crypto.randomUUID())
  const [technical, setTechnical] = useState(false)
  const [countText, setCountText] = useState('5')
  const count = Number(countText)
  const countValid = Number.isInteger(count) && count >= 1 && count <= 30
  const [requirements, setRequirements] = useState('')
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState('')
  const [submission, setSubmission] = useState<Record<string, unknown> | null>(null)
  const countInput = useRef<HTMLInputElement>(null)
  const requirementsInput = useRef<HTMLTextAreaElement>(null)
  const countError = useFieldError(errorField === 'count' ? error : '', countInput)
  const requirementsError = useFieldError(errorField === 'requirements' ? error : '', requirementsInput)
  const submit = async () => {
    if (busy || !model || !versionId) return
    if (kind === 'generate' && !countValid) {
      setErrorField('count')
      setError('填写 1–30 的整数。')
      countInput.current?.focus()
      return
    }
    const body = submission || { kind, technical, skill_version_id: versionId,
      set_id: kind === 'evaluate' ? skill.default_set_id : destination || undefined,
      new_set: kind === 'generate' && !!generationSets && !destination,
      expected_set_version_id: kind === 'evaluate' ? skill.active_version_id : undefined,
      expected_model_id: model?.id, confirmed: kind === 'generate', count, requirements }
    setSubmission(body); setBusy(true); setError('')
    try {
      const result = await post<Task>('/api/tasks', body, key)
      common.refresh(); onClose(); common.navigate('tasks', { taskId: result.id })
    } catch (error) { const issue = validationIssue(error); if (issue) { setError(issue.message); setErrorField(issue.field); setSubmission(null) } else common.notify(message(error), true); common.refresh() }
    finally { setBusy(false) }
  }
  return <Dialog title={kind === 'generate' ? '生成草稿' : '标准评测'} onClose={() => { if (!busy) onClose() }}>
    <form noValidate onSubmit={event => { event.preventDefault(); void submit() }}>
    <dl className="review-list"><dt>Skill</dt><dd>{skill.name} <span className="muted">· {skillIdentity(skill, revision)}</span></dd><dt>模型</dt><dd>{model?.name || '尚未配置'}</dd>
      {kind === 'evaluate' && <><dt>案例</dt><dd>{skill.default_set_name || '已选评测集'} · {skill.case_count ?? skill.active_validation?.cases?.length ?? 0} 个 · 全部执行</dd></>}
    </dl>
    {!model && <div className="callout">请先配置模型。<button className="text-button" onClick={() => { onClose(); common.navigate('settings') }}>系统配置</button></div>}
    {model && !ready && <div className="callout" role="status">Worker 尚未就绪，任务将排队等待。无需重复提交。</div>}
    {kind === 'generate' ? <><div className="field"><span id={`${countError.id}-destination`}>草稿归属</span>
      {generationSets?.length ? <ChoiceSelect aria-labelledby={`${countError.id}-destination`} value={destination} disabled={busy || !!submission} onValueChange={setDestination}>
        <option value="">新建评测集</option>
        {generationSets.map(suite => <option key={suite.id} value={suite.id}>{suite.name}（{suite.id.slice(0, 8)}）</option>)}
      </ChoiceSelect> : <strong>新建评测集</strong>}
      </div><p className="muted">生成会调用所选模型。启用前请核对案例、断言和附件。</p>
      <div className="field narrow">
        <label htmlFor={`${countError.id}-input`}>目标案例数</label>
        <input ref={countInput} id={`${countError.id}-input`} {...countError.props} data-initial-focus="true" type="number" min="1" max="30" step="1" required value={countText} disabled={busy || !!submission} onChange={event => { setCountText(event.target.value); if (errorField === 'count') setError('') }} />
        {countError.props['aria-invalid'] && <span id={countError.id} className="field-error" role="alert">{error}</span>}
      </div>
      <div className="field">
        <label htmlFor={`${requirementsError.id}-input`}>补充要求 <small>选填</small></label>
        <textarea ref={requirementsInput} id={`${requirementsError.id}-input`} {...requirementsError.props} rows={3} value={requirements} maxLength={8000} disabled={busy || !!submission} onChange={event => { setRequirements(event.target.value); if (errorField === 'requirements') setError('') }} placeholder="例如：覆盖空字符串和中文，核对大小写与标点。" />
        {requirementsError.props['aria-invalid'] && <span id={requirementsError.id} className="field-error" role="alert">{error}</span>}
      </div>
    </> : <>
      <p className="muted">将调用所选模型，执行当前版本的全部案例。</p>
      <label className="inline"><input type="checkbox" checked={technical} disabled={!!submission || busy}
        onChange={event => setTechnical(event.target.checked)}/>技术对照（不计入质量统计）</label>
    </>}
    {error && (kind !== 'generate' || !['count', 'requirements'].includes(errorField)) && <p className="field-error" role="alert">{error}</p>}
    <div className="dialog-actions">{onImport && <Button variant="link" onClick={onImport}>导入案例</Button>}<Button variant="link" data-initial-focus={kind === 'evaluate' ? 'true' : undefined} disabled={busy} onClick={onClose}>取消</Button><Button type="submit" variant="primary" busy={busy} disabled={!model || !versionId}>{!ready && model ? '加入队列' : kind === 'generate' ? '生成草稿' : '开始评测'}</Button></div>
    </form>
  </Dialog>
}
