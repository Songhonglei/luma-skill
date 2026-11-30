import i18n from '@/i18n/config'

/** Formats a timestamp for skill cards and notification UI in the selected language. */
export function formatRelativeTime(dateStr: string, lang: string, withAgo = false): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const minutes = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  const t = i18n.getFixedT(lang)

  if (minutes < 1) return t('relativeTime.justNow')
  if (days >= 30) return new Date(dateStr).toLocaleDateString(lang)

  const time = minutes < 60
    ? t('relativeTime.minutes', { count: minutes })
    : hours < 24
      ? t('relativeTime.hours', { count: hours })
      : t('relativeTime.days', { count: days })
  return withAgo ? t('notification.timeAgo', { time }) : time
}
