export const MAX_SEARCH_QUERY_LENGTH = 240
export const MAX_NAMESPACE_SLUG_LENGTH = 64
export const MAX_SEARCH_INPUT_LENGTH = MAX_NAMESPACE_SLUG_LENGTH + MAX_SEARCH_QUERY_LENGTH + 2

export function normalizeSearchQuery(query: string): string {
  return query.trim().slice(0, MAX_SEARCH_QUERY_LENGTH)
}

export interface NamespaceSearchInput {
  namespace: string
  query: string
}

const LEADING_NAMESPACE_PATTERN = /^@([a-zA-Z0-9][a-zA-Z0-9-]{0,63})(?:\s+|$)(.*)$/

export interface NamespaceSearchOption {
  slug: string
  displayName: string
}

export function parseNamespaceSearchInput(input: string, namespaces: readonly NamespaceSearchOption[] = []): NamespaceSearchInput {
  const trimmed = input.trim()
  const match = trimmed.match(LEADING_NAMESPACE_PATTERN)
  if (trimmed.startsWith('@')) {
    const term = trimmed.slice(1).trimStart().toLowerCase()
    if (!namespaces.some(space => space.slug === term)) {
      const byName = namespaces.filter(space => space.displayName.toLowerCase() === term)
      if (byName.length === 1) return { namespace: byName[0].slug, query: '' }
      if (byName.length > 1) return { namespace: '', query: normalizeSearchQuery(trimmed) }
    }
  }
  if (!match) {
    return { namespace: '', query: normalizeSearchQuery(trimmed) }
  }

  return {
    namespace: match[1].toLowerCase(),
    query: normalizeSearchQuery(match[2] ?? ''),
  }
}

export function formatNamespaceSearchInput(namespace: string, query: string): string {
  const normalizedNamespace = namespace.trim().replace(/^@/, '')
  const normalizedQuery = normalizeSearchQuery(query)
  if (!normalizedNamespace) {
    return normalizedQuery
  }
  return normalizedQuery ? `@${normalizedNamespace} ${normalizedQuery}` : `@${normalizedNamespace}`
}
