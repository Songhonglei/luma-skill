import type { Assertion, Model, Skill, TaskDetail, Worker } from './types'

type Tone = 'good' | 'bad' | 'warm' | 'info' | 'muted'
const states: Record<string, [string, Tone]> = {
  QUEUED: ['等待执行', 'warm'], RUNNING: ['执行中', 'info'], ACTIVE: ['执行中', 'info'],
  CANCEL_REQUESTED: ['停止中', 'warm'], CANCELLED: ['已停止', 'muted'],
  SUCCEEDED: ['已完成', 'muted'], COMPLETED: ['已结束', 'muted'],
  INTERRUPTED: ['已中断', 'bad'], EXPIRED: ['已中断', 'bad'],
  ERROR: ['执行异常', 'bad'], REVIEW: ['待确认', 'warm'],
  PASSED: ['全部通过', 'good'], FAILED: ['未通过', 'bad'], INCOMPLETE: ['未完成', 'warm'],
  DISABLED: ['已停用', 'muted'], DRAFT: ['草稿', 'warm'], SAVED: ['已保存', 'muted'], ENABLED: ['已启用', 'good'], ARCHIVED: ['已归档', 'muted'],
  ONLINE: ['在线', 'good'], OFFLINE: ['离线', 'muted'], REVOKED: ['已撤销', 'muted'],
  NOT_PREPARED: ['待准备', 'muted'], PENDING: ['未开始', 'muted'], WAITING_RESULT: ['等待结果', 'info'], SKIPPED: ['未执行', 'muted'],
  PROBE_PENDING: ['检查中', 'info'], PROBE_PASSED: ['检查通过', 'good'], PROBE_FAILED: ['检查失败', 'bad'],
  PROBE_STALE: ['待重新检查', 'warm'], UNCHECKED: ['未检查', 'muted'],
}
export function statusOf(value?: string, context?: 'execution') {
  const [label, tone] = states[value || ''] || [value || '—', 'muted']
  return { label: value === 'FAILED' && context === 'execution' ? '执行失败' : label, tone }
}
export const taskStates = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'INTERRUPTED', 'CANCEL_REQUESTED', 'CANCELLED']
export const isRunning = (state: string) => ['QUEUED', 'RUNNING', 'CANCEL_REQUESTED'].includes(state)

// After a retry the current attempt is deliberately empty. Never substitute its predecessor.
export function taskView(task: TaskDetail, attemptId: string) {
  const selected = task.attempts.find(item => item.id === attemptId)
  const current = !selected || selected.id === task.current_attempt_id
  const attempt = selected || task.attempts.find(item => item.id === task.current_attempt_id)
  const summary = attempt?.summary || (current ? task.summary : undefined)
  // COMPLETED means the receipt arrived; its recorded execution outcome can
  // still be FAILED. Never infer execution success from the quality verdict.
  const state = current ? task.state : attempt?.state === 'COMPLETED'
    ? summary?.execution_state || attempt.state : attempt?.state || task.state
  return { attempt, current, state, summary, artifacts: task.artifacts.filter(item => item.attempt_id === attempt?.id) }
}
export function missingResult(state: string) {
  if (state === 'QUEUED') return { status: 'PENDING', text: '等待执行。' }
  if (state === 'CANCEL_REQUESTED') return { status: 'CANCEL_REQUESTED', text: '正在停止，已收到的结果会保留。' }
  if (isRunning(state)) return { status: 'WAITING_RESULT', text: '等待结果。' }
  if (state === 'CANCELLED') return { status: 'INCOMPLETE', text: '任务已停止，未收到完整结果。' }
  return { status: 'INCOMPLETE', text: '本次执行已结束，未收到完整结果。' }
}
export function cancelNotice(state: string) {
  if (state === 'CANCELLED') return '任务已停止。'
  if (state === 'CANCEL_REQUESTED') return '正在停止，已有记录会保留。'
  return `任务${statusOf(state, 'execution').label}。`
}

// Normalize only legacy system defaults; preserve named provider connections.
export function agentConnectionLabel(value?: string) {
  return value && !['Codex', 'Codex 登录'].includes(value) ? value : 'Agent 登录'
}

export function assertionStatus(assertion: Assertion) {
  return assertion.skipped ? 'SKIPPED' : assertion.passed ? 'PASSED' : 'FAILED'
}

export function skillIdentity(skill: Skill, revision = skill.latest_revision) {
  return revision ? `修订 ${revision} · ${skill.id.slice(0, 8)}` : '暂无版本'
}

export function connectionCheckStatus(worker: Worker, model?: Model) {
  const check = worker.probe_request || worker.probe_result
  if (!check) return 'UNCHECKED'
  if (!model || check.model_id !== model.id || check.model !== model.name ||
      check.connection_fingerprint !== model.connection_fingerprint ||
      worker.capabilities.connection_fingerprint !== model.connection_fingerprint) return 'PROBE_STALE'
  if (worker.probe_request) return 'PROBE_PENDING'
  return check.success ? 'PROBE_PASSED' : 'PROBE_FAILED'
}
