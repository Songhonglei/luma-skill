import { useMemo, useState } from 'react'
import { formDocument, mapping } from './editorYaml'
import type { Files } from './types'
import { Button } from './ui'
import { Pagination, usePagination } from './Pagination'

function analyze(files: Files) {
  const config = formDocument(files['evals/eval.yaml']?.content || '').value
  const entries = Array.isArray(config.cases?.files) ? config.cases.files : []
  const scenarios = { 正常: 0, 异常: 0, 边界: 0, 待分类: 0 }
  const inputs = { 文本: 0, 单文件: 0, 多附件: 0, 空输入: 0 }
  const judges = { 规则: 0, 脚本: 0, 语义: 0, 未识别: 0 }
  const issues: { path: string; reason: string }[] = []
  const ids = new Set<string>()
  const seen = new Set<string>()
  const manifest = formDocument(files['evals/coverage.yaml']?.content || '')
  const capabilities = manifest.editable ? Object.entries(mapping(manifest.value.capabilities)) : []
  for (const path of entries) {
    if (typeof path !== 'string') continue
    const doc = formDocument(files[path]?.content || '')
    if (!doc.editable) {
      issues.push({path, reason: '案例文件缺失或无法解析'})
      continue
    }
    const item = doc.value
    const id = String(item.id ?? path.split('/').pop()?.replace(/\.ya?ml$/, ''))
    ids.add(id)
    const title = String(item.title || '') + ' ' + id
    const scenario = /边界|极限|空输入|空文本|boundary|empty|edge/i.test(title) ? '边界'
      : /异常|错误|缺少|无效|非法|拒绝|失败|invalid|error|exception|fail/i.test(title) ? '异常'
      : /正常|常规|基础|成功|normal|basic|success|happy/i.test(title) ? '正常' : '待分类'
    scenarios[scenario]++
    const prompt = String(item.input?.prompt ?? '')
    const context = mapping(item.context)
    const count = Object.keys(mapping(context.files)).length + Number(!!context.repo_fixture) +
      (Array.isArray(context.attachments) ? context.attachments.length : 0)
    const empty = !prompt || /空输入|空文本|空字符串|长度为?\s*0|empty (string|input|text)/i.test(title + prompt)
    inputs[count > 1 ? '多附件' : count ? '单文件' : empty ? '空输入' : '文本']++
    const judge = mapping(item.judge ?? config.judge)
    const group = judge.type === 'agent_judge' ? '语义' : judge.type === 'script' ? '脚本' :
      judge.type === 'rule_based' ? '规则' : '未识别'
    judges[group]++
    let key: string
    try {
      key = JSON.stringify([prompt, context])
    } catch {
      issues.push({path, reason: '上下文包含循环引用'})
      continue
    }
    if (seen.has(key)) issues.push({path, reason: '输入和上下文重复'})
    seen.add(key)
    const rules = Array.isArray(judge.success) ? judge.success : []
    const criteria = Array.isArray(judge.criteria) ? judge.criteria.map(String).join(' ').trim() : ''
    if (!Object.keys(mapping(item.expect)).length && !rules.length && !criteria && !judge.script_path) {
      issues.push({path, reason: '缺少明确预期'})
    } else if (/^(有回复|非空|有输出|返回结果|not empty)[。.]?$/i.test(criteria) ||
      (rules.length === 1 && Object.keys(rules[0] ?? {}).every(key => ['exit_code','output_not_empty'].includes(key)))) {
      issues.push({path, reason: '断言较弱，请核对关键结果'})
    }
  }
  const valid = ids.size === entries.length && capabilities.length && capabilities.every(([, list]) =>
    Array.isArray(list) && list.every(id => typeof id === 'string' && ids.has(id)))
  const missing = capabilities.filter(([, list]) => !list?.length).map(([name]) => name)
  const total = capabilities.length
  const covered = total - missing.length
  const rate = valid ? covered + '/' + total + '（' + Math.round(100 * covered / total) + '%）' : '未量化'
  const gaps = ['正常', '异常', '边界'].filter(name => !scenarios[name as keyof typeof scenarios])
  if (!inputs.空输入) gaps.push('空输入')
  return {groups: {场景: scenarios, 输入: inputs, 判分: judges}, issues, gaps, rate,
    missing: valid ? missing : [], invalid: !!files['evals/coverage.yaml'] && !valid}
}

export function Coverage({files, revision, locate}: {files: Files; revision?: number; locate: (path: string) => void}) {
  const [open, setOpen] = useState(false)
  const report = useMemo(() => open ? analyze(files) : null, [files, open])
  const paging = usePagination(report?.issues.length)
  return <details className="coverage" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>覆盖分析</summary>
    {report && <>
      <div className="coverage-grid">
        {Object.entries(report.groups).map(([name, counts]) => <section key={name}><strong>{name}</strong>
          <div>{Object.entries(counts).map(([key, value]) => <span key={key}>{key} <b>{value}</b></span>)}</div>
        </section>)}
      </div>
      <p>来源 Skill 修订 {revision ?? '未知'} · 能力覆盖 {report.rate}</p>
      {report.gaps.length > 0 && <p className="small-note">未识别到{report.gaps.join('、')}场景</p>}
      {report.invalid && <p className="small-note">请核对能力清单格式和案例编号。</p>}
      {report.missing.length > 0 && <p className="small-note">未覆盖能力 · {report.missing.join('、')}</p>}
      <p className="muted">场景和空输入按名称、编号或提示词识别。能力覆盖按 evals/coverage.yaml 中关联了案例的能力占比计算。</p>
      <strong>待核对 {report.issues.length}</strong>
      {report.issues.slice(paging.start, paging.end).map(({path, reason}, index) =>
        <div key={index}><Button variant="link" onClick={() => locate(path)}>{path}</Button> · {reason}</div>)}
      {report.issues.length > 20 && <Pagination {...paging} total={report.issues.length} onPage={paging.setPage} onPageSize={paging.setPageSize}/>}
    </>}
  </details>
}
