import { describe, expect, it } from 'vitest'
import { canSeeSearchReport, reportCsv, percent } from './report'

describe('site analysis', () => {
  it.each(['USER','OWNER','ADMIN','NAMESPACE_ADMIN','USER_ADMIN','AUDITOR'])('hides search for %s', role => {
    expect(canSeeSearchReport([role])).toBe(false)
  })
  it('permits only the two platform roles and avoids divide-by-zero', () => {
    expect(canSeeSearchReport(['SKILL_ADMIN'])).toBe(true)
    expect(canSeeSearchReport(['USER','SUPER_ADMIN'])).toBe(true)
    expect(percent(2,3)).toBe('66.7%')
    expect(percent(0,0)).toBe('—')
  })
  it('escapes spreadsheet expressions, quotes and embedded line breaks', () => {
    expect(reportCsv([['=1+2','a"b','line\nbreak',null]])).toBe('\uFEFF"\'=1+2","a""b","line\nbreak",""')
  })
})
