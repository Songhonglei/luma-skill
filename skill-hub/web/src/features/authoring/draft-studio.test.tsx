// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { DraftStudio } from './draft-studio'
import { draftApi } from './draft-api'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('./draft-api', () => ({
  compareFiles: () => [],
  draftApi: {
    list: vi.fn(async () => [{ id: 42, namespaceId: 1, name: 'notes', revision: 2 }]),
    create: vi.fn(async () => ({ id: 43, namespaceId: 1, name: 'summary', revision: 1 })),
    files: vi.fn(async () => [{ path: 'SKILL.md' }]),
    history: vi.fn(async () => []),
    manifest: vi.fn(async () => []),
    runs: vi.fn(async () => []),
    read: vi.fn(async () => ({ content: 'saved' })),
    save: vi.fn(),
  },
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('keeps the new form and each unsaved editor separate when switching tabs', async () => {
  render(<QueryClientProvider client={new QueryClient()}>
    <DraftStudio viewer="writer" spaces={[{ id: 1, slug: 'global', displayName: 'Global', type: 'GLOBAL', status: 'ACTIVE', createdAt: '' }]}
      namespace="global" locked disabled={false} onUse={vi.fn()} />
  </QueryClientProvider>)
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('studio.open')
  const notes = await screen.findByRole('tab', { name: 'notes' })
  fireEvent.change(screen.getByLabelText('studio.name'), { target: { value: 'summary' } })
  fireEvent.change(screen.getByLabelText('studio.requirement'), { target: { value: 'summarize' } })
  expect(screen.getByRole('button', { name: 'studio.create' }).querySelector('svg')).toBeNull()
  fireEvent.click(notes)
  fireEvent.change(await screen.findByDisplayValue('saved'), { target: { value: 'editing notes' } })
  expect(screen.getByRole('combobox', { name: 'studio.history' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('tab', { name: /studio.new/ }))
  expect(screen.getByDisplayValue('summarize')).toBeTruthy()
  click('studio.create')
  expect((await screen.findByRole('tab', { name: 'summary' })).getAttribute('aria-selected')).toBe('true')
  expect(await screen.findByDisplayValue('saved')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: /notes/ }))
  expect(await screen.findByDisplayValue('editing notes')).toBeTruthy()
  expect(draftApi.save).not.toHaveBeenCalled()
})

it('keeps inactive spaces disabled and lets authors switch revisions in the dialog', async () => {
  Element.prototype.scrollIntoView ??= () => {}
  vi.mocked(draftApi.history).mockResolvedValueOnce([1])
  render(<QueryClientProvider client={new QueryClient()}>
    <DraftStudio viewer="writer" spaces={[
      { id: 1, slug: 'global', displayName: 'Global', type: 'GLOBAL', status: 'ACTIVE', createdAt: '' },
      { id: 2, slug: 'team', displayName: 'Team', type: 'TEAM', status: 'ACTIVE', createdAt: '' },
      { id: 3, slug: 'frozen', displayName: 'Frozen', type: 'TEAM', status: 'FROZEN', createdAt: '' },
    ]} namespace="global" locked={false} disabled={false} onUse={vi.fn()} />
  </QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'studio.open' }))
  const space = screen.getByRole('combobox', { name: 'publish.namespace' })
  fireEvent.keyDown(space, { key: 'ArrowDown' })
  expect((await screen.findByRole('option', { name: 'Frozen' })).getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(screen.getByRole('option', { name: 'Team' }))
  expect(space.textContent).toBe('Team')
  fireEvent.click(await screen.findByRole('tab', { name: 'notes' }))
  await screen.findByDisplayValue('saved')
  const history = screen.getByRole('combobox', { name: 'studio.history' })
  fireEvent.keyDown(history, { key: 'ArrowDown' })
  fireEvent.click(await screen.findByRole('option', { name: 'studio.compare' }))
  expect(await screen.findByText('studio.same')).toBeTruthy()
  fireEvent.keyDown(history, { key: 'ArrowDown' })
  fireEvent.click(await screen.findByRole('option', { name: 'studio.current' }))
  expect(await screen.findByDisplayValue('saved')).toBeTruthy()
  expect(draftApi.save).not.toHaveBeenCalled()
})
