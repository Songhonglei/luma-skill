import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { FeedbackDrawer, FeedbackList } from '@/features/feedback/feedback'
import { DashboardPageHeader } from '@/shared/components/dashboard-page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'

export function FeedbackPage() {
  const { t } = useTranslation()
  const { issue } = useSearch({ from: '/dashboard/feedback' })
  const navigate = useNavigate()
  const [selected, setSelected] = useState<number>()
  const id = selected ?? issue
  return <div className="min-w-0 space-y-5">
    <DashboardPageHeader title={t('feedback.title')} />
    <Tabs defaultValue="received">
      <TabsList>{['received','submitted'].map(s => <TabsTrigger key={s} value={s}>{t('feedback.'+s)}</TabsTrigger>)}</TabsList>
      {(['received','submitted'] as const).map(s => <TabsContent key={s} value={s}><FeedbackList scope={s} open={setSelected} /></TabsContent>)}
    </Tabs>
    {id && <FeedbackDrawer key={id} id={id} close={() => {
      setSelected(undefined)
      if (issue) void navigate({ to: '/dashboard/feedback', search: {}, replace: true })
    }} />}
  </div>
}
