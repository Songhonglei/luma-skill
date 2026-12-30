import { useEffect, useState } from 'react'
import { useData } from './ui'
import { pageWindow } from './pageWindow'
import type { Skill, SkillDetail, EvalSet } from './types'

type Directory = {
  items: { key: string; skill: Skill; suite?: EvalSet }[]
  total: number; library_size: number; skills: number; drafts: number; ready: number
}

export function useDirectory(view: 'skills' | 'sets', query: string, revision: number, status = 'all', enabled = true) {
  const [page, setPage] = useState(0)
  const [pageSize, resize] = useState(20)
  const [term, setTerm] = useState(query)
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query), query ? 180 : 0)
    return () => clearTimeout(timer)
  }, [query])
  const params = new URLSearchParams({ view, status, query: term.trim(), limit: String(pageSize), offset: String(page * pageSize) })
  const pending = term !== query
  const result = useData<Directory | undefined>(enabled && !pending ? '/api/directory?' + params : null, undefined, revision)
  const total = result.data?.total
  useEffect(() => {
    if (total !== undefined) setPage(pageWindow(total, page, pageSize).page)
  }, [total, page, pageSize])
  return { ...result, loading: pending || result.loading, page, pageSize, setPage, total,
    setPageSize: (size: number) => { resize(size); setPage(0) } }
}

export function useSkill(id: string | undefined, revision: number) {
  return useData<SkillDetail | undefined>(id ? '/api/skills/' + id : null, undefined, revision)
}
