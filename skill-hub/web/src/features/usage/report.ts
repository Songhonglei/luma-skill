export function canSeeSearchReport(roles?: readonly string[]) {
  return roles?.some(role => role === 'SKILL_ADMIN' || role === 'SUPER_ADMIN') ?? false
}

type Cell = string | number | null | undefined
export function reportCsv(rows: Cell[][]) {
  return '\uFEFF' + rows.map(row => row.map(cell => {
    const text = String(cell ?? '')
    const safe = /^[\s]*[=+@-]/u.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
}

export function downloadReport(name: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob([reportCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function percent(value: number, total: number) {
  return total ? (value * 100 / total).toFixed(1) + '%' : '—'
}
