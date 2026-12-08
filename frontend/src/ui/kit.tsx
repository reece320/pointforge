import { useEffect, useState, type ReactNode } from 'react'
import type { Issue, PointStatus } from '../engine/types'
import { copyText } from '../platform'

let toastFn: ((m: string) => void) | null = null
export const toast = (m: string) => toastFn?.(m)

export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    toastFn = m => { setMsg(m); clearTimeout(t); t = setTimeout(() => setMsg(null), 2200) }
    return () => { toastFn = null }
  }, [])
  return msg ? <div className="toast" role="status">{msg}</div> : null
}

export function CopyBtn({ text, label = 'Copy', what, className = 'btn sm', hotkey }: { text: string; label?: string; what?: string; className?: string; hotkey?: string }) {
  return <button className={className} type="button" onClick={async () => toast((await copyText(text)) ? `Copied ${what ?? ''}`.trim() : 'Copy failed: select the text instead')}>
    {label}{hotkey && <span className="kbd">{hotkey}</span>}
  </button>
}

const STATUS: Record<string, [string, string]> = {
  field_verified: ['fv', 'Field verified'], reviewed: ['rv', 'Reviewed'], draft: ['dr', 'Draft'], spare: ['dr', 'Spare'],
}
export const StatusBadge = ({ s }: { s: PointStatus | 'spare' }) => <span className={`b ${STATUS[s]?.[0] ?? 'dr'}`}>{STATUS[s]?.[1] ?? s}</span>

export const SevBadge = ({ sev }: { sev: Issue['sev'] }) =>
  <span className={`b ${sev === 'error' ? 'err' : sev === 'warning' ? 'warn' : 'info'}`}>{sev === 'error' ? 'Error' : sev === 'warning' ? 'Check' : 'Note'}</span>

export function Issues({ issues, max }: { issues: Issue[]; max?: number }) {
  const list = max ? issues.slice(0, max) : issues
  if (!issues.length) return null
  return <div>{list.map((i, k) => <div className="issue" key={k}><SevBadge sev={i.sev} /><span><b>{i.rule}</b> {i.msg}</span></div>)}
    {max && issues.length > max && <div className="tiny mut">+{issues.length - max} more</div>}</div>
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 1180 } : undefined}>
      <div className="row between" style={{ marginBottom: 12 }}><h2 style={{ margin: 0 }}>{title}</h2><button className="btn sm ghost" onClick={onClose}>Close</button></div>
      {children}
    </div>
  </div>
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange(v: T): void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) =>
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}

export const count = (issues: Issue[], sev: Issue['sev']) => issues.filter(i => i.sev === sev).length

export function Confirm({ text, onYes, onNo }: { text: string; onYes(): void; onNo(): void }) {
  return <Modal title="Are you sure?" onClose={onNo}><p>{text}</p>
    <div className="row"><button className="btn primary" onClick={onYes}>Yes</button><button className="btn" onClick={onNo}>Cancel</button></div></Modal>
}
