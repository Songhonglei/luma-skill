import type { components } from '@/api/generated/schema'

export type InvitationRow = components['schemas']['MemberInvitationResult']

export function parseInvitationList(text: string, csv = false) {
  const entries = text.split(csv ? /[\r\n]+/ : /[\r\n,;，；]+/).map(value => value.trim()).filter(Boolean)
  if (csv && entries.some(value => /[,;\t]/.test(value))) return { error: 'csvFormat' } as const
  const emails = entries.map(value => value.replace(/^"([^"]*)"$/, '$1').trim())
  if (/^(email|邮箱)$/i.test(emails[0] ?? '')) emails.shift()
  if (emails.length === 0 || emails.length > 100 || emails.some(value => value.length > 1024)) {
    return { error: 'sizeError' } as const
  }
  return { emails } as const
}

export function replaceInvitationRows(rows: InvitationRow[], updates: InvitationRow[]) {
  const byEmail = new Map(updates.map(row => [row.email, row]))
  return rows.map(row => row.outcome === 'READY' || row.outcome === 'FAILED'
    ? byEmail.get(row.email) ?? row
    : row)
}

export function invitationReport(rows: InvitationRow[], label: (row: InvitationRow) => string) {
  function field(value: string) {
    const safe = /^[\s=+@-]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  // A result file is for tracking, never for distributing credentials.
  return '\uFEFF' + ['email,status', ...rows.map(row =>
    [field(row.email ?? ''), field(label(row))].join(','))].join('\r\n')
}
