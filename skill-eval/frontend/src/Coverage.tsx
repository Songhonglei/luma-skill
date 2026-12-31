import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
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
  const rate = valid ? Math.round(1000 * covered / total) / 10 : null
  const gaps = ['正常', '异常', '边界'].filter(name => !scenarios[name as keyof typeof scenarios])
  if (!inputs.空输入) gaps.push('空输入')
  return { groups: { 场景: scenarios, 输入: inputs, 判分: judges }, issues, gaps, rate, covered, total,
    count: entries.length, missing: valid ? missing : [], invalid: !!files['evals/coverage.yaml'] && !valid }
}

const explanations = {
  核验口径: '通过率按有明确结果的案例计算，覆盖率按应检案例计算。点击卡片查看证据。未配置的分项可在 evals/checks.yaml 中声明。',
  能力覆盖: '已关联案例的能力数 ÷ 能力总数。能力清单来自 evals/coverage.yaml，未提供清单或引用无效时显示“未量化”。',
  场景: '按案例名称和编号识别正常、异常和边界场景。无法识别的案例归入“待分类”。',
  输入: '按上下文中的文件和附件数分类。无附件时，根据案例名称、编号和提示词识别空输入。',
  判分: '按每个案例使用的裁判统计。案例未指定裁判时，沿用评测集的判分方式。',
}

export function CardHeading({ name }: { name: keyof typeof explanations }) {
  const id = useId()
  const [placement, setPlacement] = useState<'above' | 'below' | null>(null)
  const visible = placement !== null
  const trigger = useRef<HTMLButtonElement>(null)
  const show = () => {
    const top = trigger.current?.getBoundingClientRect().top ?? 0
    setPlacement(top > 150 ? 'above' : 'below')
  }
  useEffect(() => {
    if (!visible) return
    const dismiss = (event: PointerEvent) => {
      if (!trigger.current?.parentElement?.contains(event.target as Node)) setPlacement(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPlacement(null)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [visible])
  return <div className="coverage-heading">
    <strong>{name}</strong>
    <span className="coverage-help"
      onPointerEnter={event => { if (event.pointerType === 'mouse') show() }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setPlacement(null) }}>
      <button ref={trigger} type="button" aria-label={name + '说明'} aria-describedby={visible ? id : undefined}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show() }}
        onBlur={() => setPlacement(null)}
        onClick={event => {
          if (event.detail && visible) setPlacement(null)
          else show()
        }}>
        <span aria-hidden="true">i</span>
      </button>
      {visible && <span id={id} role="tooltip" data-placement={placement}>{explanations[name]}</span>}
    </span>
  </div>
}

function rateTone(rate: number | null) {
  if (rate === null) return 'unknown'
  if (rate < 40) return 'low'
  if (rate < 60) return 'partial'
  return rate < 95 ? 'medium' : 'high'
}

function MissingCapabilities({ names }: { names: string[] }) {
  const [expanded, setExpanded] = useState(false)
  const long = names.length > 3 || names.join('、').length > 30
  return <span className="coverage-gap">
    <span>未覆盖能力</span>
    {long ? <button type="button" className="text-button" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : names.length + ' 项'}</button> : names.join('、')}
    {long && expanded && <span className="coverage-names">{names.join('、')}</span>}
  </span>
}

export function Coverage({ files, revision, locate, editing }: { editing: boolean; files: Files; revision?: number; locate: (path: string) => void }) {
  const [open, setOpen] = useState(!editing)
  const deferredFiles = useDeferredValue(files)
  const report = useMemo(() => analyze(deferredFiles), [deferredFiles])
  const paging = usePagination(report?.issues.length)
  const groups = report?.groups
  return <section className="coverage" aria-label="覆盖分析">
    <div className="coverage-header">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>覆盖分析</button>
      <span className="muted">{open ? report.count + ' 个案例 · 来源 Skill 修订 ' + (revision ?? '未知') : report.count + ' 个案例 · ' + (report.gaps.length + report.missing.length) + ' 项缺口 · ' + report.issues.length + ' 项待核对'}</span>
    </div>
    {open && <>
      <div className="coverage-grid">
        <section className="coverage-card coverage-rate" data-tone={rateTone(report.rate)}>
          <div>
            <CardHeading name="能力覆盖"/>
            {report.rate === null ? <b className="coverage-unknown">未量化</b> :
              <div className="coverage-value"><b>{report.rate}%</b><span>{report.covered} / {report.total} 项</span></div>}
          </div>
          {report.rate !== null && <span className="coverage-ring" aria-hidden="true"
            style={{ backgroundImage: 'conic-gradient(currentColor ' + report.rate + '%, var(--track) 0)' }}/>}
        </section>
        {(Object.keys(groups) as (keyof typeof groups)[]).map(name =>
          <section className="coverage-card" key={name}>
            <CardHeading name={name}/>
            <dl>{Object.entries(groups[name]).map(([label, count]) =>
              <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
          </section>)}
      </div>
      {(report.invalid || report.missing.length > 0 || report.gaps.length > 0) &&
        <div className="coverage-gaps">
          {report.invalid && <Button variant="link" onClick={() => locate('evals/coverage.yaml')}>检查能力清单和案例编号</Button>}
          {report.missing.length > 0 && <MissingCapabilities names={report.missing}/>}
          {report.gaps.length > 0 && <span className="coverage-gap"><span>未识别场景</span>{report.gaps.join('、')}</span>}
        </div>}
      {report.issues.length > 0 && <details className="coverage-issues">
        <summary>待核对 {report.issues.length} 项</summary>
        {report.issues.slice(paging.start, paging.end).map(({path, reason}, index) =>
          <div className="coverage-issue" key={index}>
            <Button variant="link" onClick={() => locate(path)}>{path}</Button><span>{reason}</span>
          </div>)}
        {report.issues.length > 20 && <Pagination {...paging} total={report.issues.length} onPage={paging.setPage} onPageSize={paging.setPageSize}/>}
      </details>}
    </>}
  </section>
}
