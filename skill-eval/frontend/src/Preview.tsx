import { lazy, Suspense, useMemo, useState } from 'react'
import { proseSections } from './casePresentation'
import type { Common } from './types'

const MarkdownText = lazy(() => import('./MarkdownText'))

export function SourceTools({ text, source, toggle, notify, compact = true, expanded, onExpand }: {
  expanded?: boolean; onExpand?: () => void
  text?: string; source: boolean; toggle?: () => void; notify: Common['notify']; compact?: boolean
}) {
  if (text === undefined) return null
  const label = source ? '预览' : '原文'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      notify('已复制')
    } catch { notify('复制失败，请手动选择文本', true) }
  }
  return <div className="source-tools">
    {onExpand && <button type="button" title={expanded ? '收起' : '展开全文'} aria-expanded={expanded}
      aria-label={expanded ? '收起' : '展开全文'} onClick={onExpand}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={expanded ? 'M3 9h6V3m6 18v-6h6M9 9 3 3m12 12 6 6' : 'M9 3H3v6m12 12h6v-6M3 3l7 7m4 4 7 7'}/>
      </svg>
    </button>}
    {toggle && <button type="button" title={label} aria-label={label} aria-pressed={source} onClick={toggle}>
      {compact ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18"/></svg> : label}
    </button>}
    <button type="button" title="复制原文" aria-label="复制" onClick={copy}>
      {compact ? <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>
      </svg> : '复制'}
    </button>
  </div>
}

export function CaseText({ text }: {text: string}) {
  const sections = useMemo(() => proseSections(text), [text])
  if (!sections.length) return <Suspense fallback={<pre>{text}</pre>}><MarkdownText text={text}/></Suspense>
  return <div className="case-prose">
    {sections.map(({ title, lines }, i) => <div key={i}>
      {title && <h4>{title}</h4>}
      {lines.length > 1 ? <ul>{lines.map((line, j) => <li key={j}>{line}</li>)}</ul> : <p>{lines[0]}</p>}
    </div>)}
  </div>
}

export function Preview({ title, value, notify, compact = false }: {
  compact?: boolean; title: string; value: unknown; notify: Common['notify']
}) {
  const [source, setSource] = useState(false)
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const markdown = typeof value === 'string' && !!text.trim()
  const [expanded, setExpanded] = useState(false)
  let preview = text
  if (markdown && (text.trimStart().startsWith('{') || text.trimStart().startsWith('['))) {
    try { preview = JSON.stringify(JSON.parse(text), null, 2) } catch { /* Keep prose intact. */ }
  }
  const long = compact && !!preview && (preview.length > 200 || preview.split('\n').length > 8)
  const tools = <SourceTools expanded={expanded} onExpand={long ? () => setExpanded(!expanded) : undefined} text={text} source={source} toggle={markdown ? () => setSource(!source) : undefined}
    notify={notify} compact={compact}/>
  return <section className={compact ? 'preview report-copy' : 'preview'}>
    {compact ? tools : <div className="preview-head"><strong>{title}</strong>{tools}</div>}
    <div key={String(source)} className={expanded ? 'preview-content expanded' : 'preview-content'} tabIndex={compact && !expanded ? 0 : undefined} aria-label={title}>
      {value === undefined ? <span className="muted">未记录</span> :
        !text.length ? <span className="muted">空字符串（长度 0）</span> :
        !markdown || source || preview !== text ? <pre>{source ? text : preview}</pre> :
        <CaseText text={text}/>}
    </div>
  </section>
}
