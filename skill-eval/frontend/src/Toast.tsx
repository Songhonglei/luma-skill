import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type Notice = { id: string; message: string; error: boolean }

function activeDialog() {
  const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]'))
  return dialogs.filter(dialog => dialog.matches(':modal')).at(-1) || document.body
}

function attachToast(host: HTMLElement, element: HTMLElement | null) {
  const target = activeDialog()
  if (host.parentElement !== target) target.append(host)
  if (element?.isConnected && typeof element.showPopover === 'function' && !element.matches(':popover-open')) element.showPopover()
}

// Popovers enter the browser top layer. Staying inside the active modal also
// keeps the dismiss control interactive while the rest of the page is inert.
export function Toast({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // React always owns the same portal host, even when a modal disappears in
  // the commit that creates the notice. Move the host before opening it.
  const [host] = useState(() => document.createElement('div'))
  useLayoutEffect(() => {
    const sync = () => attachToast(host, ref.current)
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    sync()
    return () => { observer.disconnect(); host.remove() }
  }, [host])
  useLayoutEffect(() => {
    const element = ref.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    attachToast(host, element)
    return () => {
      if (element?.contains(document.activeElement) && previous?.isConnected) previous.focus({ preventScroll: true })
      if (typeof element?.hidePopover === 'function' && element.matches(':popover-open')) element.hidePopover()
    }
  }, [host, notice.id])
  const nativePopover = typeof HTMLElement.prototype.showPopover === 'function'
  return createPortal(<div ref={ref} popover={nativePopover ? 'manual' : undefined} className={`toast ${notice.error ? 'toast-error' : ''}`} role={notice.error ? 'alert' : 'status'} aria-atomic="true">
    <span className="toast-icon" aria-hidden="true">{notice.error ? '!' : '✓'}</span><span className="toast-message">{notice.message}</span><button type="button" className="toast-close" aria-label="关闭提示" onClick={onDismiss}>×</button>
  </div>, host)
}
