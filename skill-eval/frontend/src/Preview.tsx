import { lazy, Suspense, useState } from 'react'
import { Button } from './ui'

const MarkdownText = lazy(() => import('./MarkdownText'))

export function Preview({ title, value, notify, compact = false }: {
  compact?: boolean; title: string; value: unknown; notify: (message: string, error?: boolean) => void
}) {
  const [source, setSource] = useState(false)
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const markdown = typeof value === 'string' && !!text.trim()
  const [expanded, setExpanded] = useState(false)
  let preview = text
  if (markdown && /^[{[]/.test(text.trim())) {
    try { preview = JSON.stringify(JSON.parse(text), null, 2) } catch { /* Keep prose intact. */ }
  }
  const formatted = preview !== text
  if (compact && markdown && text.length > 250 && !formatted && !/[\n`|]/.test(text)) {
    preview = text.replace(/。(?=\S)/g, '。\n\n')
  }
  const long = compact && !!text && (text.length > 450 || text.split('\n').length > 9)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      notify('已复制')
    } catch { notify('复制失败，请手动选择文本', true) }
  }
  return <section className={compact ? 'preview report-copy' : 'preview'}>
    <div className="preview-head"><strong className={compact ? 'hidden' : ''}>{title}</strong>
      {long && <Button variant="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : '展开'}</Button>}
      {markdown && <Button variant="link" aria-pressed={source} onClick={() => setSource(!source)}>{source ? '预览' : '原文'}</Button>}
      {value !== undefined && <Button variant="link" onClick={copy}>复制</Button>}
    </div>
    <div className={long && !expanded ? 'preview-content limited' : 'preview-content'}>
    {value === undefined ? <span className="muted">未记录</span> :
      !text.length ? <span className="muted">空字符串（长度 0）</span> :
      !markdown || source || formatted ? <pre>{source ? text : preview}</pre> :
      <Suspense fallback={<pre>{text}</pre>}><MarkdownText text={preview}/></Suspense>}
    </div>
  </section>
}
