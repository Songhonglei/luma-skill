import { expect, it, vi } from 'vitest'
import { markSearch, takeSearchIntent } from './search-intent'

it('counts one explicit submission once, never a browse, other query or a refresh', () => {
  markSearch('')
  expect(takeSearchIntent('')).toBeUndefined()
  markSearch('pdf')
  expect(takeSearchIntent('word')).toBeUndefined()
  expect(takeSearchIntent('pdf')).toMatch(/^[0-9a-f-]{36}$/)
  expect(takeSearchIntent('pdf')).toBeUndefined()
  vi.useFakeTimers()
  try {
    markSearch('pdf')
    vi.advanceTimersByTime(16000)
    expect(takeSearchIntent('pdf')).toBeUndefined()
  } finally { vi.useRealTimers() }
})
