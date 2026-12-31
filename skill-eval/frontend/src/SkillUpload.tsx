import { useRef, useState } from 'react'
import { Button, Dialog } from './ui'

export type Upload = { files: File[]; directory: boolean; skillId?: string }

async function directoryFiles(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
    Object.defineProperty(file, 'webkitRelativePath', {value: entry.fullPath.slice(1)})
    return [file]
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const files: File[] = []
  while (true) {
    const items = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (!items.length) return files
    for (const item of items) files.push(...await directoryFiles(item))
  }
}

export function SkillUpload({skillId, upload, busy, error, close}: {
  skillId?: string; upload: (value: Upload) => Promise<void>; busy: boolean; error: string; close: () => void
}) {
  const directory = useRef<HTMLInputElement>(null)
  const zip = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  const [reading, setReading] = useState(false)
  const locked = busy || reading
  const submit = async (files: File[], folder: boolean) => {
    if (!files.length || (!folder && (files.length !== 1 || !/\.zip$/i.test(files[0].name)))) {
      setProblem('请选择一个 ZIP 或包含 SKILL.md 的目录。')
      return
    }
    setProblem('')
    await upload({files, directory: folder, skillId})
  }
  const pick = (input: HTMLInputElement, folder: boolean) => {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length) void submit(files, folder)
  }
  return <Dialog title={skillId ? '新增版本' : '上传 Skill'} onClose={() => { if (!locked) close() }}>
    <div className="upload-drop" onDragOver={event => event.preventDefault()} onDrop={async event => {
      event.preventDefault()
      if (locked) return
      const transfer = event.dataTransfer
      const entry = transfer.items[0]?.webkitGetAsEntry?.()
      if (transfer.items.length !== 1) { setProblem('每次上传一个 ZIP 或目录。'); return }
      if (!entry?.isDirectory) { await submit(Array.from(transfer.files), false); return }
      setReading(true)
      try { await submit(await directoryFiles(entry), true) }
      catch { setProblem('无法读取目录，请重新选择。') }
      finally { setReading(false) }
    }}>
      <p>拖入包含 SKILL.md 的 ZIP 或目录</p>
      <input type="file" hidden ref={zip} accept=".zip" onChange={event => pick(event.target, false)}/>
      <input type="file" hidden multiple ref={node => { directory.current = node; node?.setAttribute('webkitdirectory','') }}
        onChange={event => pick(event.target, true)}/>
      <div className="actions">
        <Button variant="link" disabled={locked} onClick={() => zip.current?.click()}>选择 ZIP</Button>
        <Button variant="link" disabled={locked} onClick={() => directory.current?.click()}>选择目录</Button>
      </div>
      {locked && <p role="status">{reading ? '读取中…' : '上传中…'}</p>}
      {(problem || error) && <p role="alert" className="field-error">{problem || error}</p>}
    </div>
  </Dialog>
}
