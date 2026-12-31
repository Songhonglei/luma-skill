import { useTranslation } from 'react-i18next'

export function SearchMode({ keywordOnly, onToggle, provider }: {
  keywordOnly: boolean
  onToggle: () => void
  provider?: string
}) {
  const { t } = useTranslation()
  return (
    <div className="text-xs">
      <label className="inline-flex min-h-7 cursor-pointer items-center gap-2 text-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={keywordOnly} onChange={onToggle}
          title={provider ? t('search.market.provider', { provider }) : undefined} />
        {t('search.market.keywordOnly')}
      </label>
    </div>
  )
}
