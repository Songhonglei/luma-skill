import { useEffect, useId, useRef, useState } from 'react'
import { useDirectory, useSkill } from './directory'
import type { Skill } from './types'
import { skillIdentity } from './presentation'

export function SkillSearch({ value, onChange, label = '所属 Skill', placeholder = '输入 Skill 名称或描述', showHint = true }: {
  value: string; onChange: (id: string) => void; label?: string; placeholder?: string; showHint?: boolean
}) {
  const selection = useSkill(value, 0)
  const selected = selection.data
  const [query, setQuery] = useState(selected?.name || '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const typing = useRef(false)
  const id = useId()
  useEffect(() => {
    if (value && selection.loading) return
    if (selected) setQuery(selected.name)
    else if (!typing.current) setQuery('')
    typing.current = false
  }, [value, selected?.name, selection.loading])
  const matches = useDirectory('skills', query, 0, 'all', open)
  const visible = matches.data?.items.map(row => row.skill) ?? []
  const move = (offset: number) => { matches.setPage(matches.page + offset); setActive(0) }
  const choose = (skill: Skill) => { typing.current = false; onChange(skill.id); setQuery(skill.name); setOpen(false); input.current?.focus() }
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active])
  return <div className="skill-search"><label htmlFor={id}>{label}</label><div className="skill-search-input"><input ref={input} id={id} role="combobox" aria-expanded={open} aria-controls={open ? `${id}-results` : undefined} aria-autocomplete="list" aria-activedescendant={open && visible[active] ? `${id}-${active}` : undefined}
    data-initial-focus="true" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={placeholder} value={query} maxLength={200} onFocus={() => { matches.setPage(0); setActive(0); setOpen(true) }} onBlur={() => setOpen(false)} onChange={event => { typing.current = !!value; matches.setPage(0); setQuery(event.target.value); onChange(''); setActive(0); setOpen(true) }} onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
      if (event.key === 'PageDown' && (matches.page + 1) * matches.pageSize < (matches.total ?? 0)) { event.preventDefault(); move(1); return }
      if (event.key === 'PageUp' && matches.page) { event.preventDefault(); move(-1); return }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive(index => Math.max(0, Math.min(visible.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))) }
      if (event.key === 'Enter' && open) { event.preventDefault(); if (visible[active]) choose(visible[active]) }
      if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
    }} />{(value || query) && <button type="button" className="close" aria-label="清除所选 Skill" onMouseDown={event => event.preventDefault()} onClick={() => { typing.current = false; onChange(''); matches.setPage(0); setQuery(''); setActive(0); setOpen(true); input.current?.focus() }}>×</button>}</div>
    {open && <div className="skill-search-results" ref={list} role="listbox" id={`${id}-results`} aria-label="匹配的 Skills">{visible.length ? visible.map((skill, index) => <div role="option" key={skill.id} id={`${id}-${index}`} aria-selected={index === active} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => choose(skill)}><strong>{skill.name}</strong><small>{skillIdentity(skill)}</small><small>{skill.description || '暂无描述'}</small></div>) : <p className="padded muted">{matches.loading ? '正在查找…' : matches.error || '没有匹配的 Skill'}</p>}
      {(matches.total ?? 0) > matches.pageSize && <div className="search-limit actions" onMouseDown={event => event.preventDefault()}>
        <button type="button" className="text-button" disabled={!matches.page} onClick={() => move(-1)}>上一页</button>
        <span>{matches.page + 1} / {Math.ceil((matches.total ?? 0) / matches.pageSize)}</span>
        <button type="button" className="text-button" disabled={(matches.page + 1) * matches.pageSize >= (matches.total ?? 0)} onClick={() => move(1)}>下一页</button>
      </div>}</div>}
    {selection.error && <small className="error-text">{selection.error}</small>}
    {showHint && <small className="muted">{selected ? `已选择 ${selected.name} · ${skillIdentity(selected)}` : '输入名称或 ID，用方向键和 Enter 选择。'}</small>}
  </div>
}
