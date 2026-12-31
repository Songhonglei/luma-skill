import type { Assertion } from './types.ts'

const labels: Record<string, string> = {
  'expect.exit_code': '程序退出状态',
  'expect.must_contain': '输出包含指定内容',
  'expect.must_not_contain': '输出排除指定内容',
  'expect.files_exist': '指定文件生成检查',
  'expect.files_not_exist': '禁止文件检查',
  'expect.file_contains': '文件内容检查',
  'expect.golden_file': '基准文件比对',
}

export function ruleName(text: string) {
  if (/^script\s*:|^(?:[A-Za-z]:)?[./\\].*\.(py|sh|js|ps1)$/i.test(text)) return '脚本判分'
  if (text.startsWith('output_contains')) return '输出内容检查'
  return Object.hasOwn(labels, text) ? labels[text] : text
}

export function readableEvidence(text: string) {
  if (text.startsWith('not evaluated: expect gate failed')) return '前置条件未满足，已跳过'
  if (/^script passed \(exit code 0\)$/i.test(text)) return '脚本执行通过'
  if (/script timed out/i.test(text)) return '判分超时'
  if (/Traceback \(most recent|[/\\].*\.(py|sh|js|ps1)\b/.test(text)) return '技术信息见原文'
  const contains = text.match(/^output satisfies all contains checks \(all:\[(.*)\]\)$/)
  if (contains) return '输出包含「' + contains[1] + '」'
  return text
}

export function validAssertion(value: Assertion | null | undefined): value is Assertion {
  return !!value && typeof value.text === 'string' && !!value.text.trim() &&
    typeof value.passed === 'boolean' && (value.skipped === undefined || typeof value.skipped === 'boolean') &&
    !(value.skipped && value.passed)
}

export function caseMeta(ms: number | undefined, assertions?: Assertion[]) {
  const parts = []
  if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
    const seconds = Math.floor(ms / 1000)
    if (seconds >= 60) parts.push(Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒')
    else parts.push((ms / 1000).toLocaleString('zh-CN', {maximumFractionDigits: 2}) + ' 秒')
  }
  if (Array.isArray(assertions) && assertions.length) {
    const passed = assertions.filter(a => validAssertion(a) && a.passed).length
    parts.push(passed + '/' + assertions.length + ' 条断言满足')
  }
  return parts.join(' · ')
}

// Split only plain prose. Rich text, structured data and source mode have their own renderers.
const sectionStart = /(?:^|\n|(?<=[。！？；]))[ \t]*(评测范围|业务请求|原请求|任务目标|任务描述|输入数据|输入内容|输入|执行要求|操作范围|文件回放规则|文件回放|结果记录|返回数据解析|返回数据|输出格式|输出要求|回复要求|最终回复说明|结果自检|提交前检查|提交前自检|注意事项|核对结果|处理结果|结论|异常说明|明细|建议)[ \t]*(?:[：:]|(?=\n))[ \t]*/g
const aliases: Record<string, string> = {
  原请求: '业务请求', 文件回放规则: '文件回放', 最终回复说明: '回复要求', 提交前自检: '提交前检查',
}
const richText = /^(?:\s{0,3}(?:#{1,6}\s|>|~~~|[-*+]\s|\d+[.)]\s|\|)| {4}\S)|\x60|\*\*|\]\(|\|[-: ]+\|/m

export function proseSections(text: string) {
  if (!text.trim() || richText.test(text) || text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) return []
  // Some replay prompts introduce requirements as sentences rather than explicit headings.
  const replay = text.includes('回放') && text.includes('原请求')
  const content = replay ? text
    .replace(/(^|[。！？；\n])([ \t]*)(?=每条调用必须使用)/g, '$1$2执行要求：')
    .replace(/(^|[。！？；\n])([ \t]*)(?=解析全部连续 JSON)/g, '$1$2返回数据解析：') : text
  const headings = [...content.matchAll(sectionStart)]
  if (!headings.length && (text.length < 180 || !text.includes('。'))) return []
  const blocks: { title: string; lines: string[] }[] = []
  function append(title: string, body: string) {
    const lines = body.trim().split(/\n+|(?<=。)(?=\S)/).filter(line => line.trim())
    if (title || lines.length) blocks.push({title, lines})
  }
  const intro = content.slice(0, headings[0]?.index ?? content.length)
  append(replay && intro.trim() ? '评测范围' : '', intro)
  headings.forEach((match, index) => {
    append(aliases[match[1]] ?? match[1], content.slice(match.index + match[0].length, headings[index + 1]?.index))
  })
  return blocks
}
