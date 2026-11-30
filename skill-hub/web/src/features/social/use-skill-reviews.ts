import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchJson, getCsrfHeaders, WEB_API_PREFIX } from '@/api/client'
import type { components } from '@/api/generated/schema'

type GeneratedSkillReview = components['schemas']['SkillReviewResponse']
type GeneratedMySkillReview = components['schemas']['SkillReviewMeResponse']
type GeneratedSkillReviewPage = components['schemas']['PageResponseSkillReviewResponse']
type GeneratedReviewInput = components['schemas']['SkillReviewRequest']

export interface SkillReview extends Omit<GeneratedSkillReview,
  'id' | 'userId' | 'displayName' | 'avatarUrl' | 'score' | 'reviewText' | 'status' |
  'authoredByViewer' | 'moderationReason' | 'createdAt' | 'updatedAt'> {
  id: number
  userId?: string | null
  displayName: string
  avatarUrl?: string | null
  score: number
  reviewText: string
  status: 'VISIBLE' | 'HIDDEN'
  authoredByViewer: boolean
  moderationReason?: string | null
  createdAt?: string | null
  updatedAt?: string | null
}

export interface MySkillReview extends Omit<GeneratedMySkillReview,
  'rated' | 'score' | 'reviewed' | 'reviewId' | 'reviewText' | 'status' |
  'moderationReason' | 'createdAt' | 'updatedAt'> {
  rated: boolean
  score: number
  reviewed: boolean
  reviewId?: number | null
  reviewText?: string | null
  status?: 'VISIBLE' | 'HIDDEN' | null
  moderationReason?: string | null
  createdAt?: string | null
  updatedAt?: string | null
}

interface SkillReviewPage extends Omit<GeneratedSkillReviewPage, 'items' | 'total' | 'page' | 'size'> {
  items: SkillReview[]
  total: number
  page: number
  size: number
}

interface ReviewInput extends Omit<GeneratedReviewInput, 'score' | 'reviewText'> {
  score: number
  reviewText: string
}

const PREVIEW_SIZE = 5
const MAX_REVIEW_PAGE_SIZE = 100

async function listReviews(skillId: number, page: number, size: number, signal: AbortSignal): Promise<SkillReviewPage> {
  return fetchJson<SkillReviewPage>(`${WEB_API_PREFIX}/skills/${skillId}/reviews?page=${page}&size=${size}`, { signal })
}

async function listAllReviews(skillId: number, signal: AbortSignal): Promise<SkillReviewPage> {
  const first = await listReviews(skillId, 0, MAX_REVIEW_PAGE_SIZE, signal)
  const reviews = new Map(first.items.map(item => [item.id, item]))
  for (let page = 1; page * MAX_REVIEW_PAGE_SIZE < first.total; page += 1) {
    const next = await listReviews(skillId, page, MAX_REVIEW_PAGE_SIZE, signal)
    if (next.items.length === 0) break
    for (const item of next.items) reviews.set(item.id, item)
    if ((page + 1) * MAX_REVIEW_PAGE_SIZE >= next.total) break
  }
  return { ...first, items: [...reviews.values()] }
}

async function getMyReview(skillId: number): Promise<MySkillReview> {
  return fetchJson<MySkillReview>(`${WEB_API_PREFIX}/skills/${skillId}/reviews/me`)
}

async function upsertReview(skillId: number, input: ReviewInput): Promise<MySkillReview> {
  return fetchJson<MySkillReview>(`${WEB_API_PREFIX}/skills/${skillId}/reviews/me`, {
    method: 'PUT',
    headers: getCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(input),
  })
}

async function clearReview(skillId: number): Promise<MySkillReview> {
  return fetchJson<MySkillReview>(`${WEB_API_PREFIX}/skills/${skillId}/reviews/me`, {
    method: 'DELETE',
    headers: getCsrfHeaders(),
  })
}

async function moderateReview(reviewId: number, action: 'hide' | 'restore'): Promise<SkillReview> {
  return fetchJson<SkillReview>(`/api/v1/admin/skill-reviews/${reviewId}/${action}`, {
    method: 'POST',
    headers: getCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: action === 'hide' ? JSON.stringify({}) : undefined,
  })
}

export function useSkillReviews(skillId: number, expanded: boolean) {
  const preview = useQuery({
    queryKey: ['skills', skillId, 'reviews', 'preview'],
    queryFn: ({ signal }) => listReviews(skillId, 0, PREVIEW_SIZE, signal),
    enabled: skillId > 0,
  })
  const full = useQuery({
    queryKey: ['skills', skillId, 'reviews', 'full'],
    queryFn: ({ signal }) => listAllReviews(skillId, signal),
    enabled: skillId > 0 && expanded,
  })
  return { preview, full }
}

export function useMySkillReview(skillId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['skills', skillId, 'reviews', 'me'],
    queryFn: () => getMyReview(skillId),
    enabled: enabled && skillId > 0,
  })
}

function useReviewMutationInvalidation(skillId: number) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['skills', skillId, 'reviews'] })
    queryClient.invalidateQueries({ queryKey: ['skills', skillId, 'rating'] })
    queryClient.invalidateQueries({ queryKey: ['skills'] })
  }
}

export function useUpsertSkillReview(skillId: number) {
  const invalidate = useReviewMutationInvalidation(skillId)
  return useMutation({
    mutationFn: (input: ReviewInput) => upsertReview(skillId, input),
    onSuccess: invalidate,
  })
}

export function useClearSkillReview(skillId: number) {
  const invalidate = useReviewMutationInvalidation(skillId)
  return useMutation({
    mutationFn: () => clearReview(skillId),
    onSuccess: invalidate,
  })
}

export function useModerateSkillReview(skillId: number) {
  const invalidate = useReviewMutationInvalidation(skillId)
  return useMutation({
    mutationFn: ({ reviewId, action }: { reviewId: number; action: 'hide' | 'restore' }) =>
      moderateReview(reviewId, action),
    onSuccess: invalidate,
  })
}
