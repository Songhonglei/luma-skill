import { useQuery } from '@tanstack/react-query'
import { fetchJson } from '@/api/client'

export function FeedbackCount({ viewer }: { viewer?: string }) {
  const { data } = useQuery({
    queryKey: ['feedback',viewer,'pending'], enabled: !!viewer, retry: false,
    queryFn: () => fetchJson<number>('/api/web/feedback/pending-count'),
    staleTime: 60_000, refetchInterval: 300_000, meta: { skipGlobalErrorHandler: true },
  })
  return data ? <span className="ml-auto rounded-full bg-primary/10 px-2 text-xs font-medium text-primary">{data}</span> : null
}
