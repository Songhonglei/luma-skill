// Presentation only. Registry requests, install commands and coordinate copies use @namespace/slug.
export function skillLabel(namespace?: string | null, slug?: string | null) {
  const space = namespace?.replace(/^@/, '')
  if (!space) return slug || '—'
  return (slug || '') + '@' + space
}

export function skillLabelFromCoordinate(coordinate?: string) {
  const match = coordinate?.match(/^@?([^/@\s]+)\/([^/@\s]+)$/)
  return match ? skillLabel(match[1], match[2]) : coordinate || '—'
}

export function parseSkillLabel(value: string) {
  const match = value.match(/^([\w.-]+)@([a-zA-Z0-9][a-zA-Z0-9-]{0,63})$/)
  return match ? { slug: match[1], namespace: match[2] } : undefined
}

const order = new Intl.Collator('en', { numeric: true })
export function compareSkillLabels(a: string, b: string) {
  const [slugA, spaceA = ''] = a.split('@')
  const [slugB, spaceB = ''] = b.split('@')
  return order.compare(slugA, slugB) || order.compare(spaceA, spaceB)
}
