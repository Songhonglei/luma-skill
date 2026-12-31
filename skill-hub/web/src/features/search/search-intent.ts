// One-shot, in-memory only. Never include search text or an event ID in shared URLs.
let pending: { text: string; id: string; expires: number } | undefined

export function markSearch(text: string) {
  pending = undefined
  if (!text.trim() || !globalThis.crypto?.getRandomValues) return
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  const id = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-')
  pending = { text, id, expires: Date.now() + 15000 }
}

export function hasSearchIntent(text?: string) {
  return !!pending && pending.text === text && pending.expires > Date.now()
}

export function takeSearchIntent(text?: string) {
  if (!hasSearchIntent(text)) return undefined
  const id = pending?.id
  pending = undefined
  return id
}
