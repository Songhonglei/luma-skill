import { avatarAssetUrl } from '@/shared/lib/avatar-asset-url'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, ShieldAlert, Star } from 'lucide-react'
import { useAuth } from '@/features/auth/use-auth'
import { Button } from '@/shared/ui/button'
import { Textarea } from '@/shared/ui/textarea'
import { formatLocalDateTime } from '@/shared/lib/date-time'
import { toast } from '@/shared/lib/toast'
import { cn } from '@/shared/lib/utils'
import {
  type MySkillReview,
  type SkillReview,
  useClearSkillReview,
  useModerateSkillReview,
  useMySkillReview,
  useSkillReviews,
  useUpsertSkillReview,
} from './use-skill-reviews'

interface SkillReviewsProps {
  skillId: number
  canInteract: boolean
  onRequireLogin: () => void
}

function ReviewStars({ value, onChange, disabled = false }: {
  value: number
  onChange?: (value: number) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const ratingName = useId()

  if (!onChange) {
    return (
      <div
        className="flex items-center gap-1"
        role="img"
        aria-label={t('skillReviews.ratingDisplay', { score: value })}
      >
        {[1, 2, 3, 4, 5].map((score) => (
          <Star
            key={score}
            aria-hidden="true"
            className={cn(
              'h-4 w-4',
              score <= value ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground/40',
            )}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label={t('skillReviews.scoreLabel')}>
      {[1, 2, 3, 4, 5].map((score) => (
        <span key={score}>
          <input data-analytics-id={score === 1 ? 'skill.comment.rating.one' : score === 2 ? 'skill.comment.rating.two' : score === 3 ? 'skill.comment.rating.three' : score === 4 ? 'skill.comment.rating.four' : 'skill.comment.rating.five'}
            id={`${ratingName}-${score}`}
            className="peer sr-only"
            type="radio"
            name={ratingName}
            value={score}
            checked={score === value}
            onChange={() => onChange(score)}
            disabled={disabled}
            aria-label={t('skillReviews.ratingOption', { score })}
          />
          <label
            htmlFor={`${ratingName}-${score}`}
            className="block cursor-pointer rounded p-0.5 transition-transform hover:scale-110 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"
          >
            <Star aria-hidden="true" className={cn(
              'h-4 w-4',
              score <= value ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground/40',
            )} />
          </label>
        </span>
      ))}
    </div>
  )
}

function ReviewEditor({ skillId, review, onDone }: {
  skillId: number
  review?: MySkillReview
  onDone: () => void
}) {
  const { t } = useTranslation()
  const reviewTextId = useId()
  const [score, setScore] = useState(review?.rated ? review.score : 5)
  const [reviewText, setReviewText] = useState(review?.reviewText ?? '')
  const save = useUpsertSkillReview(skillId)
  const clear = useClearSkillReview(skillId)
  const pending = save.isPending || clear.isPending

  const handleSave = () => {
    const normalized = reviewText.trim()
    if (!normalized) {
      toast.error(t('skillReviews.textRequired'))
      return
    }
    save.mutate({ score, reviewText: normalized }, {
      onSuccess: () => {
        toast.success(t('skillReviews.saved'))
        onDone()
      },
      onError: (error) => toast.error(t('skillReviews.saveFailed'), error.message),
    })
  }

  const handleDelete = () => {
    clear.mutate(undefined, {
      onSuccess: () => {
        toast.success(t('skillReviews.deleted'))
        onDone()
      },
      onError: (error) => toast.error(t('skillReviews.deleteFailed'), error.message),
    })
  }

  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-secondary/20 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{t('skillReviews.scoreLabel')}</span>
        <ReviewStars value={score} onChange={setScore} disabled={pending} />
      </div>
      <label htmlFor={reviewTextId} className="sr-only">{t('skillReviews.reviewTextLabel')}</label>
      <Textarea
        id={reviewTextId}
        value={reviewText}
        onChange={(event) => setReviewText(event.target.value)}
        maxLength={2000}
        placeholder={t('skillReviews.placeholder')}
        disabled={pending}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{reviewText.length}/2000</span>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {review?.reviewed ? (
            <Button data-analytics-id="skill.comment.delete" variant="ghost" size="sm" onClick={handleDelete} disabled={pending}>
              {t('skillReviews.delete')}
            </Button>
          ) : null}
          <Button data-analytics-id="skill.comment.cancel" variant="outline" size="sm" onClick={onDone} disabled={pending}>
            {t('skillReviews.cancel')}
          </Button>
          <Button data-analytics-id="skill.comment.save" size="sm" onClick={handleSave} disabled={pending || !reviewText.trim()}>
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t('skillReviews.save')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function ReviewRow({ skillId, review, canModerate }: {
  skillId: number
  review: SkillReview
  canModerate: boolean
}) {
  const { t, i18n } = useTranslation()
  const moderation = useModerateSkillReview(skillId)
  const hidden = review.status === 'HIDDEN'
  const initials = review.displayName.trim().slice(0, 1).toUpperCase() || '?'

  const moderate = () => {
    moderation.mutate({ reviewId: review.id, action: hidden ? 'restore' : 'hide' }, {
      onSuccess: () => toast.success(t(hidden ? 'skillReviews.restored' : 'skillReviews.hidden')),
      onError: (error) => toast.error(t('skillReviews.moderationFailed'), error.message),
    })
  }

  return (
    <div className={cn('space-y-3 py-5 first:pt-0 last:pb-0', hidden && 'opacity-60')}>
      <div className="flex items-start gap-3">
        {review.avatarUrl ? (
          <img src={avatarAssetUrl(review.avatarUrl)} alt="" className="h-9 w-9 rounded-full object-cover" />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 max-w-full flex flex-wrap items-center gap-2">
              <span className="min-w-0 max-w-full break-words font-medium text-foreground [overflow-wrap:anywhere]">{review.displayName}</span>
              <ReviewStars value={review.score} />
              {hidden ? (
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
                  {t('skillReviews.hiddenStatus')}
                </span>
              ) : null}
            </div>
            <span className="text-xs text-muted-foreground">
              {formatLocalDateTime(review.updatedAt, i18n.language)}
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-foreground/90 [overflow-wrap:anywhere]">{review.reviewText}</p>
          {hidden && review.moderationReason ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t('skillReviews.moderationReason', { reason: review.moderationReason })}
            </p>
          ) : null}
        </div>
      </div>
      {canModerate ? (
        <div className="flex justify-end">
          <Button data-analytics-id={hidden ? 'skill.comment.restore' : 'skill.comment.hide'} variant="ghost" size="sm" onClick={moderate} disabled={moderation.isPending}>
            <ShieldAlert className="mr-2 h-4 w-4" />
            {t(hidden ? 'skillReviews.restore' : 'skillReviews.hide')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function SkillReviews({ skillId, canInteract, onRequireLogin }: SkillReviewsProps) {
  const { t } = useTranslation()
  const { isAuthenticated, hasRole } = useAuth()
  const [requestedPages, setRequestedPages] = useState(0)
  const [editing, setEditing] = useState(false)
  const { preview, pages } = useSkillReviews(skillId, requestedPages)
  const lastPage = pages.at(-1)
  const loadedPages = pages.flatMap(page => page.data ? [page.data] : [])
  const latestPage = loadedPages.at(-1)
  const reviewItems = latestPage
    ? [...new Map(loadedPages.flatMap(page => page.items.map(item => [item.id, item] as const))).values()]
    : preview.data?.items
  const reviewTotal = latestPage?.total ?? preview.data?.total
  const mine = useMySkillReview(skillId, isAuthenticated)
  const clearMine = useClearSkillReview(skillId)
  const canModerate = hasRole('SKILL_ADMIN') || hasRole('SUPER_ADMIN')
  const hasMore = latestPage
    ? latestPage.items.length > 0 && (latestPage.page + 1) * latestPage.size < latestPage.total
    : Boolean(preview.data && preview.data.total > preview.data.items.length)
  const showMore = hasMore || lastPage?.isFetching || lastPage?.isError

  const finishEditing = () => {
    setEditing(false)
    setRequestedPages(0)
  }

  const startEditing = () => {
    if (!isAuthenticated) {
      onRequireLogin()
      return
    }
    setEditing(true)
  }

  const deleteUnavailableReview = () => {
    clearMine.mutate(undefined, {
      onSuccess: () => {
        toast.success(t('skillReviews.deleted'))
        setRequestedPages(0)
      },
      onError: (error) => toast.error(t('skillReviews.deleteFailed'), error.message),
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {reviewTotal !== undefined && t('skillReviews.count', { count: reviewTotal })}
        </p>
        {canInteract && !editing ? (
          <Button data-analytics-id="skill.comment.edit" variant="outline" onClick={startEditing}>
            {mine.data?.reviewed ? t('skillReviews.edit') : t('skillReviews.write')}
          </Button>
        ) : !canInteract && isAuthenticated && mine.data?.reviewed ? (
          <Button data-analytics-id="skill.comment.delete" variant="outline" onClick={deleteUnavailableReview} disabled={clearMine.isPending}>
            {t('skillReviews.delete')}
          </Button>
        ) : null}
      </div>

      {mine.data?.status === 'HIDDEN' ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-muted-foreground">
          {t('skillReviews.yourReviewHidden')}
          {mine.data.moderationReason ? ` ${t('skillReviews.moderationReason', { reason: mine.data.moderationReason })}` : ''}
        </div>
      ) : null}

      {editing ? (
        <ReviewEditor
          key={`${mine.data?.reviewId ?? 'new'}-${mine.data?.updatedAt ?? ''}`}
          skillId={skillId}
          review={mine.data}
          onDone={finishEditing}
        />
      ) : null}

      {!reviewItems && preview.isLoading ? (
        <div className="flex items-center justify-center py-10 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          {t('skillReviews.loading')}
        </div>
      ) : !reviewItems && preview.isError ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
          {t('skillReviews.loadFailed')}
        </div>
      ) : reviewItems?.length ? (
        <div className="divide-y divide-border/50">
          {reviewItems.map((review) => (
            <ReviewRow key={review.id} skillId={skillId} review={review} canModerate={canModerate} />
          ))}
        </div>
      ) : (
        <div className="py-10 text-center text-sm text-muted-foreground">
          {t('skillReviews.empty')}
        </div>
      )}

      {showMore && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {lastPage?.isError && <span role="alert" className="text-sm text-destructive">{t('skillReviews.loadFailed')}</span>}
          <Button data-analytics-id="skill.comment.more" variant="outline" size="sm"
            disabled={lastPage?.isFetching}
            onClick={() => lastPage?.isError ? void lastPage.refetch() : setRequestedPages(requestedPages + 1)}>
            {lastPage?.isFetching ? t('skillReviews.loading') : t('skillReviews.more')}
          </Button>
        </div>
      )}
    </div>
  )
}
