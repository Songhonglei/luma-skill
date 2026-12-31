import { useId, useState } from 'react'
import { Badge, Button } from './ui'
import { Preview } from './Preview'
import { assertionStatus } from './presentation'
import type { CaseInfo, CaseResult, Common } from './types'

const labels: Record<string, string> = {
  'expect.exit_code': '程序退出状态',
  'expect.must_contain': '输出包含指定内容',
  'expect.must_not_contain': '输出排除指定内容',
  'expect.files_exist': '指定文件生成检查',
  'expect.files_not_exist': '禁止文件检查',
  'expect.file_contains': '文件包含指定内容',
  'expect.golden_file': '基准文件比对',
}

export function ruleName(text: string) {
  if (/^script\s*:|^[/\\].*\.(py|sh|js)/i.test(text)) return '脚本判分'
  if (text.startsWith('output_contains')) return '输出内容检查'
  return labels[text] || text
}

function explanation(raw?: string) {
  if (!raw) return ''
  if (raw.startsWith('not evaluated: expect gate failed')) return '前置条件未满足，已跳过'
  if (/^script passed \(exit code 0\)$/i.test(raw)) return '脚本执行通过'
  if (/script timed out/i.test(raw)) return '判分超时'
  if (/Traceback \(most recent|\/.*\.(py|sh|js)\b/.test(raw)) return '技术信息见原文'
  return raw
}

export function CaseEvidence({ item, result, notify, missing, responseFirst = false }: {
  item: CaseInfo; result?: CaseResult; notify: Common['notify']; missing: string; responseFirst?: boolean
}) {
  const id = useId()
  const [tab, setTab] = useState(responseFirst ? 1 : 0)
  const [source, setSource] = useState(false)
  const raw = result?.raw
  const assertions = raw?.grading?.assertion_results
  const documents = [item.prompt, raw?.response === undefined ? raw?.output : raw.response]
  const names = ['任务输入', '实际回复']
  const basis = JSON.stringify({ assertions, reason: result?.reason, error: raw?.error }, null, 2)
  return <div className="case-result-body">
    <div className="case-tabs" role="tablist" aria-label="案例内容">
      {names.map((name, index) => <button key={name} type="button" role="tab"
        id={id + '-tab-' + index} aria-controls={id + '-panel-' + index}
        tabIndex={tab === index ? 0 : -1} aria-selected={tab === index}
        onClick={() => setTab(index)} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index
          setTab(next)
          document.getElementById(id + '-tab-' + next)?.focus()
        }}>{name}</button>)}
    </div>
    {names.map((name, index) => <div key={name} role="tabpanel" id={id + '-panel-' + index}
      aria-labelledby={id + '-tab-' + index} hidden={index !== tab}>
      <Preview title={name} value={documents[index]} notify={notify} compact/>
    </div>)}
    <section className="basis">
      <div className="preview-head">
        <strong>判定依据</strong>
        {result && <>
          <Button variant="link" aria-pressed={source} onClick={() => setSource(!source)}>{source ? '预览' : '原文'}</Button>
          <Button variant="link" onClick={async () => {
            try { await navigator.clipboard.writeText(basis); notify('已复制') }
            catch { notify('复制失败，请手动选择文本', true) }
          }}>复制</Button>
        </>}
      </div>
      {source ? <pre>{basis}</pre> : <>
        {!result && <p className="muted">{missing}</p>}
        {result?.reason && <p>{explanation(String(result.reason))}</p>}
        {result && !result.reason && (!Array.isArray(assertions) || !assertions.length) && <p>未记录判定依据</p>}
        {Array.isArray(assertions) && assertions.map((assertion, index) => {
          if (!assertion || typeof assertion.text !== 'string' || !assertion.text.trim() ||
            typeof assertion.passed !== 'boolean' || (assertion.skipped && assertion.passed)) {
            return <p key={index} className="small-note">断言 {index + 1} 格式异常，请查看原文。</p>
          }
          const evidence = typeof assertion.evidence === 'string' ? explanation(assertion.evidence) : ''
          const rule = ruleName(assertion.text)
          return <div className="assertion" key={index}>
            <Badge value={assertionStatus(assertion)}>{assertion.skipped ? '未执行' : assertion.passed ? '已通过' : '未通过'}</Badge>
            <div><p>{rule}</p>{evidence && <p className="muted">{evidence}</p>}
              {rule === '脚本判分' && (!evidence || evidence === '脚本执行通过') && <small>未记录具体检查项</small>}
            </div>
          </div>
        })}
      </>}
    </section>
  </div>
}
