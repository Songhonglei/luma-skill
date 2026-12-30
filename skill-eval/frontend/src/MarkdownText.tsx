import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export default function MarkdownText({ text }: {text: string}) {
  return <div className="prose"><Markdown remarkPlugins={[remarkGfm]} components={{
        img: ({ alt }) => <span>{alt || '图片'}</span>,
        a: ({ href, children }) => href && /^https?:\/\//i.test(href)
          ? <a href={href} rel="noreferrer" target="_blank">{children}</a> : <>{children}</>,
        table: ({ children }) => <div className="markdown-table" tabIndex={0}><table>{children}</table></div>
      }}>{text}</Markdown></div>
}
