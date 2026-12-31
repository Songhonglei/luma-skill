import type { components } from '@/api/generated/schema'
import { buildApiUrl, fetchJson, ensureCsrfHeaders, WEB_API_PREFIX } from '@/api/client'

type Schema = components['schemas']
export type Draft = Schema['DraftResponse']
export type DraftEntry = Schema['DraftFileResponse']
export type Finding = Schema['ValidationFindingResponse']
type Run = Schema['ValidationRunResponse']
type Content = Schema['DraftFileContentResponse']
const base = WEB_API_PREFIX + '/authoring'
const drafts = base + '/drafts'

async function write<T>(path: string, body: unknown = {}, method = 'POST') {
  return fetchJson<T>(path, {
    method, headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  })
}

export const draftApi = {
  list: () => fetchJson<Draft[]>(drafts),
  create: (body: Schema['CreateDraftRequest']) => write<Draft>(drafts, body),
  files: (id: number) => fetchJson<Schema['DraftFileResponse'][]>(`${drafts}/${id}/files`),
  read: (id: number, path: string, revision?: number) => fetchJson<Content>(
    `${drafts}/${id}/${revision ? 'history/' + revision : 'files'}/content?path=${encodeURIComponent(path)}`),
  save: (id: number, body: Schema['SaveDraftFileRequest']) =>
    write<Schema['SaveDraftFileResponse']>(`${drafts}/${id}/files`, body, 'PUT'),
  remove: (id: number, path: string, revision: number) =>
    write<void>(`${drafts}/${id}/files?path=${encodeURIComponent(path)}&expectedRevision=${revision}`, {}, 'DELETE'),
  history: (id: number) => fetchJson<number[]>(`${drafts}/${id}/history`),
  manifest: (id: number, revision: number) => fetchJson<DraftEntry[]>(`${drafts}/${id}/history/${revision}`),
  restore: (id: number, revision: number, name: string) =>
    write<Draft>(`${drafts}/${id}/history/${revision}/restore?name=${encodeURIComponent(name)}`),
  validate: (id: number) => write<Run>(`${drafts}/${id}/runs`),
  runs: (id: number) => fetchJson<Run[]>(`${drafts}/${id}/runs`),
  findings: (run: number) => fetchJson<Finding[]>(`${base}/runs/${run}/findings`),
  async pack(id: number, revision: number) {
    const response = await fetch(buildApiUrl(`${drafts}/${id}/package?revision=${revision}`), {
      method: 'POST', headers: await ensureCsrfHeaders(),
    })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/zip')) {
      const error = await response.json().catch(() => null)
      throw new Error(error?.msg || 'HTTP ' + response.status)
    }
    return new File([await response.blob()], `draft-${id}-r${revision}.zip`, { type: 'application/zip' })
  },
}

export function compareFiles(oldFiles: DraftEntry[], files: DraftEntry[]) {
  const before = new Map(oldFiles.map(f => [f.path, f.sha256]))
  const now = new Map(files.map(f => [f.path, f.sha256]))
  return [...new Set([...before.keys(), ...now.keys()])].filter((path): path is string =>
    !!path && before.get(path) !== now.get(path)).sort().map(path => ({
      path, kind: !before.has(path) ? '+' : !now.has(path) ? '-' : '~',
    }))
}
