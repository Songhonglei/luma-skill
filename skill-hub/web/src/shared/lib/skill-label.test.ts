import { describe, expect, it } from 'vitest'
import { compareSkillLabels, parseSkillLabel, skillLabel, skillLabelFromCoordinate } from './skill-label'

describe('skill labels', () => {
  it('formats both registry and report coordinates without changing standalone spaces or redactions', () => {
    expect(skillLabel('global', 'check-invoices')).toBe('check-invoices@global')
    expect(skillLabel('@team', 'demo')).toBe('demo@team')
    expect(skillLabelFromCoordinate('@team/demo')).toBe('demo@team')
    expect(skillLabelFromCoordinate('team/demo')).toBe('demo@team')
    expect(skillLabelFromCoordinate('@team')).toBe('@team')
    expect(skillLabelFromCoordinate(undefined)).toBe('—')
    expect(skillLabel(undefined, 'demo')).toBe('demo')
  })

  it('sorts by slug first, including prefixes, numeric suffixes and namespace ties', () => {
    const list = ['note-10@a','note@z','note-2@a','note@a','notes@a']
    expect([...list].sort(compareSkillLabels)).toEqual(['note@a','note@z','note-2@a','note-10@a','notes@a'])
  })

  it('recognizes display labels in the suite coordinate picker', () => {
    expect(parseSkillLabel('demo@team-a')).toEqual({ namespace: 'team-a', slug: 'demo' })
    expect(parseSkillLabel('@team-a/demo')).toBeUndefined()
    expect(parseSkillLabel('demo@team@1.0.0')).toBeUndefined()
  })
})
