import { useState } from 'react'
import { api, post, message } from './api'
import { Button } from './ui'
import type { Common } from './types'

type Impact = {
  name: string; disabled: boolean; preview: string; sets: number; cases: number
  queued: number; running: number; default?: string; replacement?: { name: string }
}

export function Availability({kind, id, stopped, common, onChanged, disabled}: {
  kind: 'skills' | 'sets'; id: string; stopped: boolean; common: Common
  onChanged?: () => void; disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const action = stopped ? '恢复' : '停用'
  const change = async () => {
    setBusy(true)
    const url = '/api/availability/' + kind + '/' + id
    try {
      const info = await api<Impact>(url)
      if (info.disabled !== stopped) {
        common.refresh()
        common.notify('状态已更新，请重新查看。')
        return
      }
      const scope = info.sets + ' 个评测集，' + info.cases + ' 个启用案例。'
      const queue = '排队 ' + info.queued + ' 个，执行中 ' + info.running + ' 个。'
      let effect = stopped ? '恢复后可重新使用，历史报告保留。' : '已提交任务继续执行，暂停新建和重跑。可在「已停用」中恢复。'
      if (kind === 'sets' && !stopped && info.default === id) {
        effect += info.replacement ? '默认评测集改为「' + info.replacement.name + '」。' : '将清空默认评测集。'
      }
      if (kind === 'sets' && stopped && !info.default) effect += '恢复后设为默认评测集。'
      if (!await common.confirm({title: action + '「' + info.name + '」？', description: scope + queue + effect,
        confirmLabel: action, cancelLabel: '取消', danger: !stopped})) return
      await post(url, {disabled: !stopped, preview: info.preview})
      common.refresh()
      onChanged?.()
      common.notify('已' + action)
    } catch (error) { common.notify(message(error), true) }
    finally { setBusy(false) }
  }
  return <Button variant="link" busy={busy} disabled={disabled}
    onClick={event => { event.stopPropagation(); void change() }}>{action}</Button>
}
