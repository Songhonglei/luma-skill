import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReviewTask } from '@/api/types'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

type ReviewStatus = ReviewTask['status']

export function ReviewList({ reviewer, selection, label, children }: {
  reviewer?: boolean
  selection?: ReactNode
  label?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div role="region" aria-label={label ?? t('reviewCenter.results')} tabIndex={0}
      className="min-w-0 overflow-x-auto rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
      <table className="w-full min-w-[40rem] table-fixed text-sm">
        <colgroup>
          <col className="w-[18%]" />
          <col className="w-[20%]" />
          <col />
          <col className="w-[6rem]" />
          <col className="w-[10rem]" />
        </colgroup>
        <TableHeader>
          <TableRow className="bg-secondary hover:bg-secondary">
            <TableHead scope="col" className="px-3 text-xs">
              <div className="flex items-center gap-2">{selection}{t('reviewCenter.columns.kind')}</div>
            </TableHead>
            <TableHead scope="col" className="px-3 text-xs">{t(reviewer ? 'reviewCenter.columns.reviewer' : 'reviewCenter.columns.submitter')}</TableHead>
            <TableHead scope="col" className="px-3 text-xs">{t('reviewCenter.columns.content')}</TableHead>
            <TableHead scope="col" className="px-3 text-xs">{t('reviewCenter.columns.status')}</TableHead>
            <TableHead scope="col" className="px-3 text-right text-xs">{t('reviewCenter.columns.action')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </table>
    </div>
  )
}

export function ReviewListRow({ matter, person, content, status, actions, selection, selected }: {
  matter: ReactNode
  person?: ReactNode
  content: ReactNode
  status?: ReviewStatus
  actions?: ReactNode
  selection?: ReactNode
  selected?: boolean
}) {
  const { t } = useTranslation()
  return (
    <TableRow data-state={selected ? 'selected' : undefined}>
      <TableCell className="px-3 py-3 align-top">
        <div className="flex items-start gap-2">
          {selection}
          <div className="min-w-0 break-words font-medium">{matter}</div>
        </div>
      </TableCell>
      <TableCell className="break-words px-3 py-3 align-top">{person || <span className="text-muted-foreground">—</span>}</TableCell>
      <TableCell className="break-words px-3 py-3 align-top">{content}</TableCell>
      <TableCell className="px-3 py-3 align-top">{status ? t(`reviewCenter.status.${status}`) : '—'}</TableCell>
      <TableCell className="px-3 py-3 align-top">
        <div className="flex flex-wrap items-center justify-end gap-1.5">{actions}</div>
      </TableCell>
    </TableRow>
  )
}
