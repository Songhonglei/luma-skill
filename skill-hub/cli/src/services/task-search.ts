import type { SearchItem } from '../clients/skillhub-client'
import { EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'

// Trim request framing only. Never infer authorization, availability or compatibility locally.
const filler = new Set([
  'please', 'i', 'we', 'my', 'me', 'our', 'need', 'want', 'help', 'can', 'you', 'could', 'would',
  'a', 'an', 'the', 'to', 'of', 'for', 'from', 'with', 'in', 'and', 'into', 'find', 'skill', 'that',
  '请', '请帮', '帮', '我', '我们', '需要', '想', '要', '想要', '一个', '可以', '能', '帮忙',
  '找', '个', '把', '将', '从', '中', '的', '和', '用', '来', '一下', '技能', '一下子'
])

export function taskTerms(text: string): string[] {
  if (text.length > 240) throw new CliError('Use a task of up to 240 characters.', EXIT.usage)
  const terms = new Set<string>()
  // ICU can join a request prefix (e.g. 我想) into one word. Strip it before segmentation.
  const task = text.normalize('NFKC').trim().toLowerCase()
    .replace(/^(?:麻烦|请问|请|帮我|我想要|我想|我需要|我要|我们需要|我们想|能否|可否|帮忙)+/u, '')
  const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
  for (const part of segmenter.segment(task)) {
    if (part.isWordLike && !filler.has(part.segment)) terms.add(part.segment)
  }
  if (!terms.size) throw new CliError('Describe a task or use search without --task.', EXIT.usage)
  if (terms.size > 8) throw new CliError('Shorten the task to eight keywords or fewer.', EXIT.usage)
  return [...terms]
}

export function taskMatch(item: SearchItem, terms: string[]) {
  const words = [item.slug, item.summary].join(' ').normalize('NFKC').toLowerCase()
  const matchedTerms = terms.filter(term => words.includes(term))
  return { ...item, matchedTerms }
}
