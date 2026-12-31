import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select'
import { cn } from '@/shared/lib/utils'

interface OptionSelectProps {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string; disabled?: boolean }[]
  disabled?: boolean
  className?: string
}

// Keep empty filter values out of Radix's reserved empty SelectItem value.
const empty = '__empty__'

export function OptionSelect({ id, label, value, onChange, disabled, options, className }: OptionSelectProps) {
  return (
    <Select value={value || empty} disabled={disabled} onValueChange={next => onChange(next === empty ? '' : next)}>
      <SelectTrigger id={id} aria-label={label} title={options.find(option => option.value === value)?.label}
        className={cn('w-40 min-w-0 max-w-full text-left [&>span]:truncate', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" className="min-w-[var(--radix-select-trigger-width)]">
        {options.map(option => (
          <SelectItem key={option.value} value={option.value || empty} disabled={option.disabled}
            className="pr-3 [overflow-wrap:anywhere]">{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
