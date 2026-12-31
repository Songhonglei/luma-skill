import { useId, useState } from 'react'
import { Badge } from './ui'
import { CaseText, Preview, SourceTools } from './Preview'
import { assertionStatus } from './presentation'
import { readableEvidence, ruleName, validAssertion } from './casePresentation'
import type { Assertion, CaseInfo, CaseResult, Common } from './types'

function Basis({ assertion, index }: { assertion: Assertion; index: number }) {
  if (!validAssertion(assertion)) {
    return <div className="basis-card small-note">断言 {index + 1} 格式异常，请查看原文。</div>
  }
  const title = ruleName(assertion.text)
  const evidence = typeof assertion.evidence === 'string' ? readableEvidence(assertion.evidence) : ''
  const showEvidence = evidence && evidence !== title && !(assertion.passed && evidence === 'all checks passed')
  return <div className="basis-card">
    <div className="basis-title">
      <strong>{title}</strong>
      <Badge value={assertionStatus(assertion)}>{assertion.skipped ? '未执行' : assertion.passed ? '通过' : '未通过'}</Badge>
    </div>
    {showEvidence && <CaseText text={evidence}/>}
    {title === '脚本判分' && (!showEvidence || evidence === '脚本执行通过') &&
      <p className="muted">未记录具体检查项</p>}
  </div>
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
  const reason = result?.reason || (typeof raw?.error === 'string' ? raw.error : '')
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
        {result && <SourceTools text={basis} source={source} toggle={() => setSource(!source)} notify={notify}/>}
      </div>
      {source ? <pre>{basis}</pre> : <>
        {!result && <p className="muted">{missing}</p>}
        {reason && <p>{readableEvidence(String(reason))}</p>}
        {result && !reason && (!Array.isArray(assertions) || !assertions.length) && <p>未记录判定依据</p>}
        {Array.isArray(assertions) && assertions.map((assertion, index) =>
          <Basis key={index} assertion={assertion} index={index}/>)}
      </>}
    </section>
  </div>
}
