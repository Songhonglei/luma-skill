import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Search, X } from 'lucide-react'
import { formatNamespaceSearchInput, MAX_SEARCH_INPUT_LENGTH, type NamespaceSearchOption } from '@/shared/lib/search-query'
import { Input } from '@/shared/ui/input'
import { Button } from '@/shared/ui/button'
import { cn } from '@/shared/lib/utils'

interface SearchBarProps {
  variant?: 'default' | 'market'
  analyticsId?: string
  defaultValue?: string
  value?: string
  placeholder?: string
  isSearching?: boolean
  spaces?: NamespaceSearchOption[]
  onChange?: (query: string) => void
  onSearch?: (query: string) => void
}

/**
 * Shared search bar used by search-driven pages and landing surfaces.
 *
 * It supports both controlled and uncontrolled usage so page-level containers can decide whether
 * query text should be driven from URL state or local form state.
 */
export function SearchBar({ defaultValue = '', value, placeholder, isSearching = false, onChange, onSearch, analyticsId, variant = 'default', spaces }: SearchBarProps) {
  const { t } = useTranslation()
  const isMarket = variant === 'market'
  const [query, setQuery] = useState(defaultValue)
  const inputRef = useRef<HTMLInputElement>(null)
  const [showSpaces, setShowSpaces] = useState(false)
  const isControlled = value !== undefined
  const currentQuery = isControlled ? value : query
  const spaceTerm = currentQuery.trimStart().slice(1).trim().toLowerCase()
  const matchingSpaces = showSpaces && currentQuery.trimStart().startsWith('@')
    ? spaces?.filter(space => space.slug.includes(spaceTerm) || space.displayName.toLowerCase().includes(spaceTerm))
    : undefined

  useEffect(() => {
    if (!isControlled) {
      setQuery(defaultValue)
    }
  }, [defaultValue, isControlled])

  const handleChange = (nextQuery: string) => {
    if (!isControlled) {
      setQuery(nextQuery)
    }
    onChange?.(nextQuery)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setShowSpaces(false)
    onSearch?.(currentQuery)
  }

  const handleClear = () => {
    handleChange('')
  }

  return (
    <form data-analytics-id={onSearch ? analyticsId : undefined} onSubmit={handleSubmit}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setShowSpaces(false) }}
      onKeyDown={event => {
        if (event.key === 'Escape' && matchingSpaces?.length) {
          event.preventDefault()
          inputRef.current?.focus()
          setShowSpaces(false)
        }
      }}
      className={cn('relative flex items-center gap-2 rounded-lg border border-border/60 bg-card', isMarket ? 'h-14 px-3 py-2 focus-within:border-ring sm:h-16 sm:px-4 sm:py-3' : 'p-1.5 shadow-[var(--shadow-card)]')}>
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden="true" className={cn('absolute top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none', isMarket ? 'left-1 h-4 w-4 sm:h-5 sm:w-5' : 'left-3 h-5 w-5')} />
        <Input
          ref={inputRef}
          type="text"
          value={currentQuery}
          onFocus={() => setShowSpaces(true)}
          onChange={(e) => { handleChange(e.target.value); setShowSpaces(true) }}
          maxLength={MAX_SEARCH_INPUT_LENGTH}
          placeholder={placeholder || t('searchBar.placeholder')}
          aria-label={placeholder || t('searchBar.placeholder')}
          className={cn('pr-10 border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0', isMarket ? 'h-9 pl-8 text-sm sm:pl-10 sm:text-base' : 'h-10 pl-10')}
        />
        {!!matchingSpaces?.length && (
          <ul aria-label={t('searchBar.spaces')} className="absolute inset-x-0 top-full z-30 mt-2 max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
            {matchingSpaces.map(space => (
              <li key={space.slug}>
                <button type="button" aria-label={`${space.displayName} @${space.slug}`} className="flex w-full flex-wrap items-baseline gap-x-2 rounded-md px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  onClick={() => {
                    const selection = formatNamespaceSearchInput(space.slug, '')
                    inputRef.current?.focus()
                    handleChange(selection)
                    setShowSpaces(false)
                    onSearch?.(selection)
                  }}>
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{space.displayName}</span>
                  <span className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">@{space.slug}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {currentQuery ? (
          <button data-analytics-id={analyticsId ? 'search.query.clear' : undefined}
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
            aria-label={t('searchBar.clear')}
            title={t('searchBar.clear')}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <Button type="submit" size={isMarket ? 'lg' : 'default'} className={cn('rounded-md', isMarket ? 'h-8 min-w-[4.5rem] px-3 sm:h-9 sm:min-w-24' : 'px-5 min-w-24')} disabled={isSearching}>
        {isSearching && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
        {t('searchBar.button')}
      </Button>
    </form>
  )
}
