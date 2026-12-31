import { describe, expect, it } from 'vitest'
import { invitationReport, parseInvitationList, replaceInvitationRows, type InvitationRow } from './invitation-list'

describe('bulk invitation list', () => {
  it('supports a spreadsheet header and preserves duplicate rows for server feedback', () => {
    expect(parseInvitationList('\uFEFF"邮箱"\r\n"alex@example.test"\r\n alex@example.test ', true))
      .toEqual({ emails: ['alex@example.test', 'alex@example.test'] })
    expect(parseInvitationList('aa@example.test，bb@example.test;cc@example.test').emails).toHaveLength(3)
    expect(parseInvitationList('email,name\ntest@example.test,alex', true).error).toBe('csvFormat')
    expect(parseInvitationList('email\n').error).toBe('sizeError')
    expect(parseInvitationList('a@example.test\n'.repeat(101)).error).toBe('sizeError')
  })

  it('only replaces the eligible or failed row, preserving earlier links and duplicate labels', () => {
    const ready: InvitationRow = { email: 'a@example.test', outcome: 'READY' }
    const duplicate: InvitationRow = { ...ready, outcome: 'DUPLICATE' }
    const created: InvitationRow = { ...ready, outcome: 'CREATED', token: 'first' }
    const failed: InvitationRow = { email: 'b@example.test', outcome: 'FAILED' }
    const retried: InvitationRow = { ...failed, outcome: 'CREATED', token: 'next' }
    const rows = replaceInvitationRows([ready, duplicate, failed], [created])
    expect(replaceInvitationRows(rows, [retried])).toEqual([created, duplicate, retried])
  })

  it('exports no tokens and prevents spreadsheet formulas in untrusted addresses', () => {
    const csv = invitationReport([
      { email: 'a@example.test', outcome: 'CREATED', token: 'secret-not-for-export' },
      { email: '=1+1', outcome: 'INVALID' },
      { email: '+user@example.test', outcome: 'CREATED', token: 'another-secret' },
    ], row => row.outcome ?? '')
    expect(csv).toContain('"a@example.test","CREATED"')
    expect(csv).not.toContain('secret')
    expect(csv).toContain("'=1+1")
    expect(csv).toContain("'+user")
  })
})
