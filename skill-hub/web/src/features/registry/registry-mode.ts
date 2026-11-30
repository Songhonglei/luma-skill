import { useQuery } from '@tanstack/react-query'
import { ensureCsrfHeaders, fetchJson } from '@/api/client'

export const registryModes = ['AGILE', 'STANDARD', 'ADVANCED'] as const
export type RegistryMode = typeof registryModes[number]
export type SpaceContent = 'RETAIN' | 'PUBLISH_GLOBAL'

export interface RegistryState {
  mode: RegistryMode | null
  revision: number
  release: string
}

export interface RegistryPreview {
  downgrade: boolean
  singleSpaceTransition: boolean
  reviews: number
  promotions: number
  joins: number
  invitations: number
  distributions: number
  skills: { skillId: number; namespace: string; slug: string; version: string; eligible: boolean; reason?: string }[]
  conflicts: string[]
  suites: string[]
  fingerprint: string
}

export const registryModeKey = ['registry-mode'] as const

export function useRegistryMode() {
  return useQuery({
    queryKey: registryModeKey,
    queryFn: () => fetchJson<RegistryState>('/api/v1/registry-mode'),
    staleTime: 15_000,
    retry: false,
  })
}

export function getModePreview(target: RegistryMode) {
  return fetchJson<RegistryPreview>(`/api/v1/admin/system-config/registry-mode/preview?target=${target}`)
}

export async function changeMode(target: RegistryMode, spaceContent: SpaceContent, fingerprint: string) {
  return fetchJson<RegistryState>('/api/v1/admin/system-config/registry-mode', {
    method: 'PUT',
    headers: await ensureCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ target, spaceContent, fingerprint }),
  })
}

export function isSingleSpace(mode?: RegistryMode | null) {
  return mode === 'AGILE' || mode === 'STANDARD'
}
