import { lazy, Suspense, useState } from 'react'
import { Button } from './ui'

const MarkdownText = lazy(() => import('./MarkdownText'))

export function Preview({ title, value, notify }: {
  title: string; value: unknown; notify: (message: string, error?: boolean) => void
}) {
  const [source, setSource] = useState(false)
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const markdown = typeof value === 'string' && !!text.trim()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      notify('已复制')
    } catch { notify('复制失败，请手动选择文本', true) }
  }
  return <section className="preview">
    <div className="preview-head"><strong>{title}</strong>
      {markdown && <Button variant="link" aria-pressed={source} onClick={() => setSource(!source)}>{source ? '预览' : '原文'}</Button>}
      {value !== undefined && <Button variant="link" onClick={copy}>复制</Button>}
    </div>
    {value === undefined ? <span className="muted">未记录</span> :
      !text.length ? <span className="muted">空字符串（长度 0）</span> :
      !markdown || source ? <pre>{text}</pre> :
      <Suspense fallback={<pre>{text}</pre>}><MarkdownText text={text}/></Suspense>}
  </section>
}
