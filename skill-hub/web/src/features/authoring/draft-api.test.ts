import { describe, expect, it, vi } from 'vitest'
import { compareFiles, draftApi } from './draft-api'
import { fetchJson } from '@/api/client'

vi.mock('@/api/client', () => ({ WEB_API_PREFIX: '/api/web', fetchJson: vi.fn(), ensureCsrfHeaders: async () => ({}) }))

describe('draft editing', () => {
  it('distinguishes changes, additions and removals without comparing by list position', () => {
    const old = [{ path: 'x', sha256: '1' }, { path: 'z', sha256: '2' }, { path: 'a', sha256: '3' }]
    const files = [{ path: 'a', sha256: '3' }, { path: 'x', sha256: '2' }, { path: 'n', sha256: '4' }]
    expect(compareFiles(old, files)).toEqual([{ path: 'n', kind: '+' }, { path: 'x', kind: '~' }, { path: 'z', kind: '-' }])
  })

  it('addresses history separately and submits the expected revision with edits', async () => {
    await draftApi.read(5, 'docs/a b.md', 2)
    expect(fetchJson).toHaveBeenCalledWith('/api/web/authoring/drafts/5/history/2/content?path=docs%2Fa%20b.md')
    await draftApi.save(5, { path: 'SKILL.md', content: 'test', expectedRevision: 7 })
    expect(fetchJson).toHaveBeenCalledWith('/api/web/authoring/drafts/5/files',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ path: 'SKILL.md', content: 'test', expectedRevision: 7 }) }))
  })
})
