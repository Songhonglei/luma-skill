import { Availability } from './Availability'
import { useDirectory } from './directory'
import { Pagination } from './Pagination'
import { routeHash } from './workspaceRoute'
import { ChoiceSelect } from './ChoiceSelect'
import { useEffect, useState } from 'react'
import { ApiError, api, message, validationIssue } from './api'
import { Badge, Button, date, Empty, Icon, Dialog, useData, Loading, LoadError, TableScroll } from './ui'
import { TaskDialog } from './TaskDialog'
import type { Common, Skill, SkillDetail, SkillVersion } from './types'

import { SkillUpload, type Upload } from './SkillUpload'
type UploadResult = { skill: Skill; version: SkillVersion; deduplicated: boolean; imported_draft?: unknown }

export function SkillsPage(common: Common) {
  const [selected, setSelected] = useState(common.selection.skillId || '')
  const [suiteId, setSuiteId] = useState('')
  const [versionId, setVersionId] = useState(common.selection.versionId || '')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadTarget, setUploadTarget] = useState<string | undefined>()
  const [collision, setCollision] = useState<{ upload: Upload; matches: { id: string; name: string }[] } | null>(null)
  const [collisionTarget, setCollisionTarget] = useState('')
  const [start, setStart] = useState<{ skill: Skill; versionId: string; revision: number; kind: 'evaluate' | 'generate' } | null>(null)
  const viewSkill = (id: string) => { setSelected(id); setSuiteId('') }
  const [showUpload, setShowUpload] = useState(false)
  const openUpload = (id?: string) => {
    setUploadTarget(id)
    setUploadError('')
    setShowUpload(true)
  }
  useEffect(() => { if (common.selection.skillId) setSelected(common.selection.skillId) }, [common.selection.skillId])
  const detail = useData<SkillDetail | undefined>(selected ? `/api/skills/${selected}` : null, undefined, common.revision)
  const [status, setStatus] = useState('all')
  const paging = useDirectory('skills', query, common.revision, status)
  const visible = paging.data?.items.map(row => row.skill) ?? []
  const current = detail.data ?? visible.find(skill => skill.id === selected && !skill.archived)
  const versions = detail.data?.id === selected ? detail.data.versions : []
  useEffect(() => {
    if (!versions.some(version => version.id === versionId)) setVersionId(versions.find(version => version.id === common.selection.versionId)?.id || versions[0]?.id || '')
  }, [detail.data, selected, common.selection.versionId, versionId])
  const chosen = versions.find(version => version.id === versionId)
  const suites = detail.data?.id === selected ? detail.data.sets : []
  const suite = suites.find(item => item.id === suiteId) || suites.find(item => item.id === current?.default_set_id)
  const selectedSkill: Skill | undefined = current && suite ? { ...current, case_count: suite.active_validation?.cases?.length, default_set_id: suite.id, default_set_name: suite.name, active_version_id: suite.active_version_id, active_validation: suite.active_validation } : current

  const upload = async (value: Upload, independent = false) => {
    setBusy(true); setUploadError('')
    const form = new FormData()
    if (value.directory) {
      value.files.forEach(file => form.append('files', file))
      form.append('paths', JSON.stringify(value.files.map(file => file.webkitRelativePath || file.name)))
    } else form.append('file', value.files[0])
    if (value.skillId) form.append('skill_id', value.skillId)
    if (independent) form.append('independent', 'true')
    try {
      const result = await api<UploadResult>(`/api/skills/import${value.directory ? '-directory' : ''}`, { method: 'POST', body: form })
      setShowUpload(false); setStatus('all'); setSuiteId(''); setSelected(result.skill.id); setVersionId(result.version.id); setCollision(null); common.refresh()
      common.notify(result.deduplicated ? '版本已存在，已选中。' : result.imported_draft ? 'Skill 已保存，随附案例已加入草稿。' : 'Skill 已保存。')
    } catch (error) {
      const detail = error instanceof ApiError ? error.detail as { matches?: { id: string; name: string }[] } : null
      if (detail?.matches?.length) { setShowUpload(false); setCollision({ upload: value, matches: detail.matches }); setCollisionTarget(detail.matches[0].id) }
      else if (validationIssue(error)) setUploadError(message(error))
      else common.notify(message(error), true)
    } finally { setBusy(false) }
  }
  const begin = (skill: Skill) => {
    const selectedVersion = skill.id === selected && chosen ? chosen : { id: skill.latest_version_id, revision: skill.latest_revision }
    if (!selectedVersion.id) { openUpload(skill.id); return }
    if (!skill.active_version_id && (Number(skill.set_count) || Number(skill.draft_count))) {
      window.open(routeHash('sets', { setId: skill.default_set_id }), '_blank', 'noopener,noreferrer'); return
    }
    setStart({ skill, versionId: selectedVersion.id, revision: selectedVersion.revision, kind: skill.active_version_id ? 'evaluate' : 'generate' })
  }
  const { page: currentPage, setPage, pageSize } = paging
  const disabledOnly = status === 'disabled'
  const draftCount = paging.data?.drafts ?? 0
  const filters = [['all','全部'], ['untested','未评测'], ['failed','未通过'], ['pending','待准备'], ['disabled','已停用']]
  return <>
    <div className="page-heading creation-heading">
      <h1>Skills</h1>
      <Button variant="link" busy={busy} onClick={() => openUpload()}>上传 Skill</Button>
    </div>

    {uploadError && !showUpload && <p className="field-error" role="alert">{uploadError}</p>}
    <section className="panel library-panel" aria-label="Skill 列表">
      <div className="list-tools">
        <input type="search" className="search" aria-label="搜索 Skill" placeholder="搜索名称或描述" maxLength={200}
          value={query} onChange={event => { setQuery(event.target.value); setPage(0) }}/>
        <div className="filter-chips">{filters.map(([key,label]) =>
          <button key={key} aria-pressed={status === key} className={status === key ? 'active' : ''}
            onClick={() => { setStatus(key); setPage(0) }}>{label}</button>)}</div>
        <span className="list-count muted">{!disabledOnly && !query && status === 'all' && '可评测 ' + (paging.data?.ready ?? '—') + ' · '}共 {paging.total ?? '—'} 个</span>
        {!disabledOnly && draftCount > 0 && <Button variant="link" onClick={() => common.navigate('sets', {setFilter: 'drafts'})}>草稿 {draftCount}</Button>}
      </div>
      {paging.loading ? <Loading label="正在读取 Skill 库…" /> : paging.error && !visible.length ? <LoadError message={paging.error} retry={common.refresh} /> : visible.length ? <TableScroll compact tall={pageSize > 20} label="Skill 搜索结果"><table className="skills-table" role="table">
        <thead><tr><th>Skill</th><th>最新版本</th><th>启用案例</th><th>最近评测</th><th>评测时间</th><th className="align-right">操作</th></tr></thead>
        <tbody>{visible.map(skill => {
          const last = skill.recent
          const stale = last && last.version_id !== skill.latest_version_id
          return <tr key={skill.id} className={selected === skill.id ? 'selected' : ''}
            onClick={() => { if (!skill.archived) viewSkill(skill.id) }}>
            <td className="skill-name">{skill.archived ? <strong>{skill.name}</strong> :
              <button className="row-title" title={skill.name} onClick={() => viewSkill(skill.id)}>{skill.name}</button>}</td>
            <td className="skill-version"><span className="mobile-field-label">版本</span>
              {skill.declared_version || (skill.latest_revision ? '修订 ' + skill.latest_revision : '—')}</td>
            <td className="skill-cases"><span className="mobile-field-label">案例</span>{skill.active_version_id ? skill.case_count ?? 0 : '—'}</td>
            <td className="skill-state">
              {last ? <button className="text-button" title={'查看修订 ' + last.revision + ' 的报告'}
                onClick={event => { event.stopPropagation(); common.navigate('tasks', {taskId:last.id, attemptId:last.attempt_id}) }}>
                <Badge value={last.outcome}>{last.outcome === 'PASSED' ? '通过' : '未通过'}</Badge>
              </button> : <span className="muted">{skill.latest_version_id ? '未评测' : '暂无版本'}</span>}
              {stale && <small className="small-note">{skill.evaluated ? '来自修订 ' + last.revision : '新版未评测'}</small>}
            </td>
            <td className="skill-time muted">{last ? date(last.finished_at) : '—'}</td>
            <td className="align-right skill-actions">{skill.archived ?
              <Availability kind="skills" id={skill.id} stopped common={common}/> : <>
              <Button variant="link" aria-label={skill.name + ' 详情'} onClick={event => {
                event.stopPropagation(); viewSkill(skill.id)
              }}>详情</Button>
              {skill.active_version_id && skill.default_set_id && <a className="text-link" target="_blank" rel="noopener noreferrer"
                href={routeHash('sets', { setId: skill.default_set_id, setVersionId: skill.active_version_id })}
                onClick={event => event.stopPropagation()}>案例</a>}
              <Button variant="link" onClick={event => { event.stopPropagation(); begin(skill) }}>
                {!skill.latest_version_id ? '上传版本' : skill.active_version_id ? '评测' : skill.set_count ? '维护' : '准备案例'}
              </Button>
            </>}</td>
          </tr>
        })}</tbody>
      </table></TableScroll> : status !== 'all' ? <Empty title="没有匹配的 Skill"><Button variant="link" onClick={() => { setStatus('all'); setQuery(''); setPage(0) }}>清除筛选</Button></Empty> : <Empty title={query ? '没有找到匹配的 Skill' : '添加第一个 Skill'} description={query ? '换个关键词试试。' : '上传包含 SKILL.md 的 ZIP 或目录，也可以先体验合成示例。'}>{query ? <Button variant="link" onClick={() => setQuery('')}>清除搜索</Button> : <Button variant="link" busy={busy} onClick={async () => {
        try { const response = await fetch('/api/examples/label-text.zip'); if (!response.ok) throw new Error('示例暂时无法读取'); await upload({ files: [new File([await response.blob()], 'label-text.zip')], directory: false }) } catch (error) { common.notify(message(error), true) }
      }}>添加示例</Button>}</Empty>}
      <Pagination label="Skills 分页" total={paging.total} page={currentPage} pageSize={pageSize} onPage={setPage} onPageSize={paging.setPageSize} disabled={paging.loading} />
    </section>
    {paging.error && visible.length > 0 && <LoadError message={paging.error} retry={common.refresh} />}
    {selected && !current && detail.error && <LoadError message={detail.error} retry={common.refresh} />}
    {current && <Dialog drawer="regular" title="Skill 详情" onClose={() => { setSelected(''); setUploadError('') }}><section className="skill-detail"><div className="panel-head"><div><h2>{current.name}</h2>{current.description && <p className="muted wrap-text">{current.description}</p>}</div><Button variant="link" onClick={() => openUpload(current.id)}>新增版本</Button></div>
      {detail.loading ? <Loading label="正在读取版本与评测集…" /> : detail.error ? <LoadError message={detail.error} retry={common.refresh} /> : <div className="skill-detail-grid"><div><div className="field"><span>Skill 版本</span><ChoiceSelect aria-label="Skill 版本" value={versionId} onValueChange={value => setVersionId(value)}>{versions.map(version => <option value={version.id} key={version.id}>{version.declared_version || '本地版本'} · 修订 {version.revision}</option>)}</ChoiceSelect></div>{chosen && <a className="text-link" href={`/api/skill-versions/${chosen.id}/download`}>下载</a>}</div>
        <div className="suite-summary"><div className="field"><span>本次评测集</span>{suites.length ? <ChoiceSelect aria-label="本次评测集" value={suite?.id || ''} onValueChange={value => setSuiteId(value)}>{suites.map(item => <option key={item.id} value={item.id}>{item.name}{item.id === current.default_set_id ? ' · 默认' : ''}{item.active_version_id ? '' : ' · 待启用'}</option>)}</ChoiceSelect> : <strong>尚未准备案例</strong>}</div><p className="muted">{selectedSkill?.active_version_id ? `${selectedSkill?.active_validation?.cases?.length || 0} 个启用案例，逐一执行。` : Number(current.set_count) ? '已有草稿或保存版本，启用后即可评测。' : '先生成案例草稿，或上传已有评测集。'}</p>{suite?.id === current.default_set_id && current.active_source_skill_version_id && chosen && current.active_source_skill_version_id !== chosen.id && <p className="small-note">当前案例基于较早的 Skill 版本，可以继续复用。</p>}</div>
        <div className="detail-actions">
          <Availability kind="skills" id={current.id} stopped={!!current.archived} common={common} onChanged={() => setSelected('')}/>
          <Button variant="primary" disabled={!chosen || detail.loading} onClick={() => begin(selectedSkill || current)}><Icon name="play" />{selectedSkill?.active_version_id ? '开始评测' : Number(current.set_count) ? '维护案例' : '准备案例'}</Button>{selectedSkill?.active_version_id && <a className="text-link" target="_blank" rel="noopener noreferrer" href={routeHash('sets', { setId: suite?.id || current.default_set_id })}>案例</a>}</div></div>}
    </section></Dialog>}
    {showUpload && <SkillUpload key={uploadTarget} skillId={uploadTarget} upload={upload} busy={busy}
      error={uploadError} close={() => { setShowUpload(false); setUploadError('') }}/>}
    {collision && <Dialog title="发现同名 Skill" onClose={() => setCollision(null)}><p>为已有 Skill 新增版本，或创建独立 Skill。</p><div className="field"><span>已有 Skill</span><ChoiceSelect aria-label="已有 Skill" value={collisionTarget} onValueChange={value => setCollisionTarget(value)}>{collision.matches.map(item => <option value={item.id} key={item.id}>{item.name} · {item.id.slice(0, 8)}</option>)}</ChoiceSelect></div><div className="dialog-actions"><Button variant="link" busy={busy} onClick={() => upload({ ...collision.upload, skillId: undefined }, true)}>独立创建</Button><Button variant="link" busy={busy} onClick={() => upload({ ...collision.upload, skillId: collisionTarget })}>新增版本</Button></div></Dialog>}
    {start && <TaskDialog common={common} {...start} onClose={() => setStart(null)} onImport={start.kind === 'generate' ? () => { setStart(null); common.navigate('sets', { skillId: start.skill.id, action: 'import' }) } : undefined} />}
  </>
}
