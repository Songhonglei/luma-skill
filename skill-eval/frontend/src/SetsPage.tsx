import { Availability } from './Availability'
import { Pagination, usePagination } from './Pagination'
import { routeHash } from './workspaceRoute'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, message, post } from './api'
import { Badge, Button, date, Dialog, Empty, MoreActions, useData, Loading, LoadError, TableScroll } from './ui'
import { CaseEditor } from './CaseEditor'
import { TaskDialog } from './TaskDialog'
import { SetImportDialog } from './SetImportDialog'
import { SkillSearch } from './SkillSearch'
import { useDirectory, useSkill } from './directory'
import type { Common, EditorView, Files, SetDetail, SetVersion, Skill, Selection } from './types'

export function SetsPage(common: Common) {
  const setId = common.selection.setId || ''
  const historyView = common.selection.setsView === 'history'
  const [query, setQuery] = useState('')
  const status = common.selection.setFilter || 'all'
  const [creating, setCreating] = useState(false)
  const [evaluation, setEvaluation] = useState<Skill>()
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState('')
  const [showInfo, setShowInfo] = useState(false)
  const [createSkillId, setCreateSkillId] = useState('')
  const [importSkill, setImportSkill] = useState<Skill | null>(null)
  const [generateSkill, setGenerateSkill] = useState<Skill | null>(null)
  const [editorBusy, setEditorBusy] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [defaultBusy, setDefaultBusy] = useState(false)
  const savedView = useRef<{ id: string; view?: EditorView; activationError?: string } | null>(null)
  const libraryScroll = useRef(0)
  const handledImport = useRef<Selection | null>(null)
  const lastVersion = useRef(new Map<string, string>())
  const search = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const paging = useDirectory('sets', query, common.revision, status, !setId)
  const targetId = creating ? createSkillId : common.selection.action === 'import' ? common.selection.skillId : ''
  const target = useSkill(importSkill?.id || generateSkill?.id || targetId, common.revision)
  const detail = useData<SetDetail | undefined>(setId ? `/api/sets/${setId}` : null, undefined, common.revision)
  const item = detail.data?.id === setId ? detail.data : undefined
  const owner = useSkill(item?.skill_disabled ? undefined : item?.skill_id, common.revision)
  const skill = owner.data
  const versionMismatch = !!item && !!common.selection.setVersionId && !item.versions.some(value => value.id === common.selection.setVersionId)
  const versionId = common.selection.setVersionId || item?.versions.find(value => value.kind === 'DRAFT' && !value.archived)?.id || item?.active_version_id || item?.versions[0]?.id || ''
  const version = useData<(SetVersion & { files: Files }) | undefined>(item && !historyView && !versionMismatch && versionId ? `/api/set-versions/${versionId}` : null, undefined, common.revision)
  const displayedVersion = version.data?.id === versionId ? version.data : undefined
  useEffect(() => {
    if (!setId) return
    const name = item ? `${item.name} · ${item.skill_name}` : '评测集详情'
    const versionLabel = displayedVersion ? ` · ${displayedVersion.kind === 'DRAFT' ? '草稿' : '版本'} ${displayedVersion.revision}` : ''
    document.title = `${historyView ? '版本记录 · ' : ''}${name}${versionLabel} · LumaSkill`
  }, [setId, item?.name, item?.skill_name, historyView, displayedVersion?.kind, displayedVersion?.revision])
  const updateEditorBusy = useCallback((value: boolean) => setEditorBusy(value), [])
  const updateImportBusy = useCallback((value: boolean) => setImportBusy(value), [])
  const [dirty, setDirty] = useState(false)
  const updateDirty = useCallback((value: boolean) => {
    setDirty(value)
    common.setDirty(value)
  }, [common.setDirty])
  useEffect(() => { common.setEditingBusy(editorBusy || importBusy); return () => common.setEditingBusy(false) }, [editorBusy, importBusy, common.setEditingBusy])
  useEffect(() => {
    if (common.selection.action !== 'import' || handledImport.current === common.selection) return
    const selected = target.data
    if (selected && selected.id === common.selection.skillId) { handledImport.current = common.selection; setImportSkill(selected) }
  }, [common.selection, target.data])
  useLayoutEffect(() => {
    if (!setId) { window.scrollTo({ top: libraryScroll.current, behavior: 'instant' }); document.getElementById('workspace-content')?.focus({ preventScroll: true }) }
    else { window.scrollTo({ top: 0, behavior: 'instant' }); heading.current?.focus({ preventScroll: true }) }
  }, [setId, historyView])
  useEffect(() => { if (setId && !historyView && version.data?.id === versionId) lastVersion.current.set(setId, versionId) }, [setId, historyView, version.data, versionId])
  const { page: currentPage, setPage, pageSize } = paging
  const visible = paging.data?.items ?? []
  useEffect(() => { setPage(0) }, [status])
  const filterBy = (filter?: Selection['setFilter']) => common.navigate('sets', { setFilter: filter })
  const historyPaging = usePagination(item?.versions.length)
  useEffect(() => { historyPaging.setPage(0) }, [setId])
  const openSet = (id: string, nextVersion?: string) => {
    if (!setId) libraryScroll.current = window.scrollY
    savedView.current = null
    common.navigate('sets', { setId: id, setVersionId: nextVersion })
  }
  const openVersion = (id: string, view?: EditorView, activationError?: string) => { savedView.current = { id, view, activationError }; common.navigate('sets', { setId, setVersionId: id }, { saved: true }) }
  const [changing, setChanging] = useState(false)
  const changeVersion = async (value: SetVersion, archive: boolean) => {
    const action = archive ? '归档' : '恢复为草稿'
    const description = archive ? '历史报告和文件将保留，可从版本记录恢复为新草稿。' : '将新建独立草稿，保留当前启用版本和已有草稿。'
    if (!await common.confirm({title: '将版本 ' + value.revision + action + '？', description, confirmLabel: action, cancelLabel: '取消'})) return
    setChanging(true)
    try {
      if (archive) {
        await api('/api/set-versions/' + value.id, {method: 'DELETE'})
        common.notify('已归档')
      } else {
        const draft = await post<SetVersion>('/api/sets/' + setId + '/drafts', {source_version_id: value.id})
        openVersion(draft.id)
        common.notify('已恢复为新草稿')
      }
      common.refresh()
    } catch (error) { common.notify(message(error), true) }
    finally { setChanging(false) }
  }
  const rename = async () => {
    if (!item || changing) return
    if (!newName.trim()) { setRenameError('填写评测集名称'); return }
    setChanging(true)
    try {
      await api('/api/sets/' + item.id, {method:'PATCH', body:JSON.stringify({name:newName, previous:item.name})})
      setRenaming(false)
      common.refresh()
      common.notify('名称已更新')
    } catch (error) { setRenameError(message(error)) }
    finally { setChanging(false) }
  }
  const create = (id = '') => { setCreateSkillId(id); setCreating(true) }
  const selectedCreateSkill = target.data?.latest_version_id ? target.data : undefined
  const listLoading = paging.loading
  const listError = paging.error
  return <>
    {!setId ? <>
      <div className="page-heading creation-heading">
        <h1>评测集管理</h1>
        <Button variant="link" disabled={!paging.data?.library_size} onClick={() => create(common.selection.skillId)}>添加评测集</Button>
      </div>
      <section className="set-directory panel" aria-label="评测集目录">
        <div className="list-tools">
          <input ref={search} id="set-library-search" type="search" className="search" aria-label="搜索 Skill 或评测集"
            value={query} maxLength={200} placeholder="搜索 Skill 或评测集"
            onChange={event => { setQuery(event.target.value); setPage(0) }}/>
          <div className="filter-chips" aria-label="评测集状态">
            {([['all', '全部'], ['pending', '待准备'], ['drafts', '有草稿'], ['active', '已启用'], ['disabled', '已停用']] as const)
              .map(([value, label]) => <button key={value} aria-pressed={status === value} className={status === value ? 'active' : ''}
                onClick={() => filterBy(value === 'all' ? undefined : value)}>{label}</button>)}
          </div>
          <span className="list-count muted" role="status">共 {paging.total ?? '—'} 条 · {paging.data?.skills ?? '—'} 个 Skill</span>
        </div>
        {listError && visible.length > 0 && <div className="notice error" role="alert"><span>当前保留上次读取的目录。{listError}</span><Button variant="link" onClick={common.refresh}>重试</Button></div>}
        {listLoading ? <Loading label="正在读取评测集目录…" /> : listError && !visible.length ? <LoadError message={listError} retry={common.refresh} /> : visible.length ? <TableScroll compact tall={pageSize > 20} label="评测集结果"><table className="directory-table" role="table">
          <thead><tr><th>Skill</th><th>评测集</th><th>状态</th><th>案例数</th><th>草稿</th><th className="align-right">操作</th></tr></thead>
          <tbody>{visible.map(({key,skill: rowSkill,suite}) => {
            const link = routeHash('sets', {setId:suite?.id, setVersionId:suite?.active_version_id})
            return <tr key={key}>
              <td className="directory-skill"><strong title={rowSkill.name}>{rowSkill.name}</strong></td>
              <td className="directory-name">{suite && !suite.archived ?
                <a className="row-title" title={suite.name} target="_blank" rel="noopener noreferrer" href={link}>{suite.name}</a> :
                <span className="muted">{suite?.name || '—'}</span>}</td>
              <td className="directory-version"><Badge value={suite?.archived ? 'DISABLED' : suite?.active_version_id ? 'ENABLED' : suite?.draft_count ? 'DRAFT' : 'NOT_PREPARED'}/></td>
              <td className="directory-cases"><span className="mobile-field-label">案例</span>{suite?.case_count ?? '—'}</td>
              <td className="directory-drafts"><span className="mobile-field-label">草稿</span>{suite?.draft_count || '—'}</td>
              <td className="align-right directory-actions">
                {suite?.archived ? <Availability kind="sets" id={suite.id} stopped common={common}/> : suite ? <>
                  <a className="text-link" target="_blank" rel="noopener noreferrer" href={link}>详情</a>
                  {suite.draft_id && <a className="text-link" target="_blank" rel="noopener noreferrer"
                    href={routeHash('sets', {setId:suite.id, setVersionId:suite.draft_id})}>继续编辑</a>}
                  {suite.active_version_id && rowSkill.latest_version_id && <Button variant="link" onClick={() => setEvaluation({
                    ...rowSkill, default_set_id:suite.id, default_set_name:suite.name,
                    active_version_id:suite.active_version_id, case_count:suite.case_count
                  })}>评测</Button>}
                </> : rowSkill.latest_version_id ? <>
                  <Button variant="link" onClick={() => setImportSkill(rowSkill)}>导入</Button>
                  <Button variant="link" onClick={() => setGenerateSkill(rowSkill)}>生成</Button>
                </> : <Button variant="link" onClick={() => common.navigate('skills', {skillId:rowSkill.id})}>上传版本</Button>}
              </td>
            </tr>
          })}</tbody></table></TableScroll> : <Empty title={query || status !== 'all' ? '没有匹配的评测集' : '先添加一个 Skill'} description={query || status !== 'all' ? '换个关键词，或清除筛选条件。' : '上传 Skill 后，就可以在这里准备案例。'}><Button variant="link" onClick={() => { if (query || status !== 'all') { setQuery(''); setPage(0); if (status !== 'all') filterBy() } else common.navigate('skills') }}>{query || status !== 'all' ? '清除筛选' : '添加 Skill'}</Button></Empty>}
        <Pagination label="评测集分页" total={listLoading ? undefined : paging.total} page={currentPage} pageSize={pageSize} onPage={setPage} onPageSize={paging.setPageSize} disabled={listLoading} />
      </section>
    </> : <>
      <nav className="detail-breadcrumb" aria-label="评测集位置"><button onClick={() => common.navigate('sets')}>评测集管理</button>{historyView && <><span aria-hidden="true">/</span><span>{item?.name || '评测集详情'}</span></>}</nav>
      <div className="page-heading set-detail-heading"><div><h1 ref={heading} tabIndex={-1}>{historyView ? '版本记录' : item?.name || '评测集详情'}</h1>{item && <p className="set-title-context">{item.skill_name}</p>}</div><div className="actions wrap">{historyView ? <Button variant="link" onClick={() => openSet(setId, lastVersion.current.get(setId))}>返回案例</Button> : <Button variant="link" disabled={editorBusy} onClick={() => common.navigate('sets', { setId, setsView: 'history' })}>版本记录</Button>}{item && <button className="text-button" onClick={() => setShowInfo(true)}>信息</button>}
        {item && !item.skill_disabled && <MoreActions>
          {!item.archived && <Button variant="link" onClick={() => {
            setNewName(item.name); setRenameError(''); setRenaming(true)
          }}>重命名</Button>}
          <Availability kind="sets" id={setId} common={common}
            disabled={dirty || editorBusy || changing} stopped={!!item.archived}/>
        </MoreActions>}</div></div>
      {detail.error && item && <div className="notice error" role="alert"><span>当前保留上次读取的详情。{detail.error}</span><Button variant="link" onClick={common.refresh}>重试</Button></div>}
      {version.error && version.data && <div className="notice error" role="alert"><span>案例暂时无法更新，当前内容已保留。{version.error}</span><Button variant="link" onClick={common.refresh}>重试</Button></div>}
      {detail.loading ? <section className="panel"><Loading label="正在读取评测集详情…" /></section> : detail.error && !item ? <section className="panel"><LoadError message={detail.error} retry={common.refresh} /><div className="padded"><Button variant="link" onClick={() => common.navigate('sets')}>返回目录</Button></div></section> : item?.skill_disabled || item?.archived ? <section className="panel padded">
        {item.skill_disabled ? '所属 Skill 已停用，请先在 Skills 恢复。' : '评测集已停用，恢复后可继续使用。'}
      </section> : item && historyView ? <section className="panel"><TableScroll tall={historyPaging.pageSize > 20} label="评测集版本记录"><table className="versions-table"><thead><tr><th>版本</th><th>状态</th><th>案例</th><th>来源 Skill</th><th>创建时间</th><th className="align-right">操作</th></tr></thead><tbody>{item.versions.slice(historyPaging.start, historyPaging.end).map(value => <tr key={value.id}><td><strong>{value.kind === 'DRAFT' ? '草稿' : '版本'} {value.revision}</strong></td><td>{value.id === item.active_version_id ? <Badge value="ENABLED" /> : value.archived ? <Badge value="ARCHIVED" /> : <Badge value={value.kind} />}</td><td><span className="narrow-only">案例 </span>{value.validation.valid === false ? '待修复' : value.validation.cases?.length ?? '待校验'}</td><td className="muted"><span className="narrow-only">Skill </span>修订 {value.source_skill_revision}</td><td className="muted">{date(value.created_at)}</td><td className="align-right"><a className="text-link" target="_blank" rel="noopener noreferrer" href={routeHash('sets', { setId, setVersionId: value.id })}>{value.kind === 'DRAFT' && !value.archived ? '维护' : '查看'}</a>
        {(value.kind === 'SAVED' || value.archived) && <Button variant="link" disabled={changing} onClick={() => changeVersion(value, false)}>恢复草稿</Button>}
        {value.kind === 'SAVED' && !value.archived && item.active_version_id !== value.id &&
          <Button variant="link" disabled={changing} onClick={() => changeVersion(value, true)}>归档</Button>}</td></tr>)}</tbody></table></TableScroll><Pagination label="版本分页" total={item.versions.length} page={historyPaging.page} pageSize={historyPaging.pageSize} onPage={historyPaging.setPage} onPageSize={historyPaging.setPageSize} /></section> : item && versionMismatch ? <section className="panel"><Empty title="这个版本不属于当前评测集" description="请从当前评测集的版本记录中选择。"><Button variant="link" onClick={() => common.navigate('sets', { setId, setsView: 'history' })}>版本记录</Button></Empty></section> : item && <section className="panel set-workspace focused-editor" aria-label="评测集详情">{version.data?.id === versionId && version.data.set_id === setId ? <CaseEditor key={versionId} version={version.data} common={common} onVersion={openVersion} initialView={savedView.current?.id === versionId ? savedView.current.view : undefined} initialActivationError={savedView.current?.id === versionId ? savedView.current.activationError : undefined} active={item.active_version_id === versionId} onBusy={updateEditorBusy} onDirty={updateDirty} /> : version.error ? <LoadError message={version.error} retry={common.refresh} /> : <Loading label="正在读取案例…" />}</section>}
    </>}
    {renaming && item && <Dialog title="重命名评测集" onClose={() => { if (!changing) setRenaming(false) }}>
      <form onSubmit={event => {event.preventDefault(); void rename()}}>
        <label className="field">评测集名称<input data-initial-focus="true" maxLength={120} value={newName}
          onChange={event => {setNewName(event.target.value); setRenameError('')}}/></label>
        {renameError && <p role="alert" className="field-error">{renameError}</p>}
        <div className="dialog-actions"><Button variant="link" disabled={changing} onClick={() => setRenaming(false)}>取消</Button>
          <Button type="submit" variant="primary" busy={changing}>保存</Button></div>
      </form>
    </Dialog>}
    {evaluation && <TaskDialog common={common} skill={evaluation} versionId={evaluation.latest_version_id}
      revision={evaluation.latest_revision} kind="evaluate" onClose={() => setEvaluation(undefined)}/>}
    {showInfo && item && <Dialog drawer="regular" title="评测集信息" onClose={() => setShowInfo(false)}><dl className="set-info-list"><dt>评测集</dt><dd>{item.name}</dd><dt>所属 Skill</dt><dd>{item.skill_name}</dd><dt>Skill 说明</dt><dd>{skill ? skill.description || '暂无说明' : '暂未读取'}</dd><dt>默认评测集</dt><dd>{skill ? skill.default_set_id === setId ? '是' : '否' : '暂未读取'}</dd><dt>启用版本</dt><dd>{item.active_version_id ? `版本 ${item.versions.find(value => value.id === item.active_version_id)?.revision}` : '尚未启用'}</dd><dt>启用案例数</dt><dd>{item.active_version_id ? item.versions.find(value => value.id === item.active_version_id)?.validation.cases?.length ?? '待校验' : '尚未启用'}</dd><dt>草稿数</dt><dd>{item.versions.filter(value => value.kind === 'DRAFT' && !value.archived).length}</dd></dl><div className="dialog-actions">{skill && !item.archived && skill.default_set_id !== setId && <Button variant="link" busy={defaultBusy} onClick={async () => { setDefaultBusy(true); try { await post(`/api/skills/${skill.id}/default-set`, { set_id: setId }); common.refresh(); common.notify('默认评测集已更新。') } catch (error) { common.notify(message(error), true) } finally { setDefaultBusy(false) } }}>设为默认</Button>}<Button variant="link" data-initial-focus="true" onClick={() => setShowInfo(false)}>关闭</Button></div></Dialog>}
    {!creating && (target.error || owner.error) && <LoadError message={target.error || owner.error} retry={common.refresh} />}
    {creating && <Dialog title="添加评测集" onClose={() => setCreating(false)}><p className="muted">选择 Skill，导入案例或生成草稿。</p><SkillSearch value={createSkillId} onChange={setCreateSkillId} />{target.data && !target.data.latest_version_id && <p className="field-error">请先上传 Skill 版本。</p>}{target.error && <LoadError message={target.error} retry={common.refresh} />}<div className="create-set-methods"><Button variant="link" disabled={!selectedCreateSkill} onClick={() => { setCreating(false); setImportSkill(selectedCreateSkill || null) }}>导入案例</Button><Button variant="link" disabled={!selectedCreateSkill} onClick={() => { setCreating(false); setGenerateSkill(selectedCreateSkill || null) }}>生成草稿</Button></div><p className="small-note">生成草稿会调用模型；导入不会。</p></Dialog>}
    {importSkill && target.data && <SetImportDialog common={common} skill={importSkill} sets={target.data?.sets ?? []} onClose={() => setImportSkill(null)} onBusy={updateImportBusy} onImported={(target, nextVersion) => { libraryScroll.current = window.scrollY; savedView.current = null; setImportSkill(null); common.navigate('sets', { setId: target, setVersionId: nextVersion }, { saved: true }) }} />}
    {generateSkill && target.data && <TaskDialog common={common} skill={generateSkill} versionId={generateSkill.latest_version_id} revision={generateSkill.latest_revision} kind="generate" generationSets={target.data?.sets ?? []} onClose={() => setGenerateSkill(null)} />}
  </>
}
