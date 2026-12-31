// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchJson } from '@/api/client'
import { FeedbackList } from './feedback'

vi.mock('@/api/client', () => ({ fetchJson: vi.fn() }))
vi.mock('@/features/auth/use-auth', () => ({ useAuth: () => ({ user: { userId: 'viewer' } }) }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

afterEach(cleanup)
describe('dashboard feedback', () => {
  it.each(['received','submitted'] as const)('keeps %s headers during loading and after an empty response', async scope => {
    vi.mocked(fetchJson).mockResolvedValueOnce({ items: [], total: 0 })
    const { container } = render(<QueryClientProvider client={new QueryClient()}>
      <FeedbackList scope={scope} open={vi.fn()} />
    </QueryClientProvider>)
    expect(screen.getByRole('combobox', { name: 'feedback.state' }).tagName).toBe('BUTTON')
    expect(screen.getByText('common.loading')).toBeDefined()
    const headers = screen.getAllByRole('columnheader')
    expect(headers).toHaveLength(7)
    expect(headers[3].textContent).toBe(scope === 'received' ? 'feedback.author' : 'feedback.owner')
    await screen.findByText('feedback.empty')
    expect(screen.getAllByRole('columnheader')).toEqual(headers)
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0)
  })
})
