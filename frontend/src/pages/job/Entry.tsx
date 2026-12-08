import { useCallback, useEffect, useMemo, useState } from 'react'
import { generate } from '../../engine/schedule'
import type { GeneratedPoint, Program } from '../../engine/types'
import { copyText } from '../../platform'
import { CopyBtn, Issues, StatusBadge, toast } from '../../ui/kit'
import type { JobCtx } from '../JobPage'

type Gen = ReturnType<typeof generate>
type Item = { kind: 'program'; prog: Program; key: string } | { kind: 'point'; prog: Program; g: GeneratedPoint; idx: number; key: string }

export default function Entry({ job, update, gen, next }: JobCtx & { gen: Gen; next(): void }) {
  const items = useMemo<Item[]>(() => gen.programs.flatMap(prog => [
    { kind: 'program' as const, prog, key: `${prog.instance_id}:prog` },
    ...prog.points.map((g, idx) => ({ kind: 'point' as const, prog, g, idx, key: `${prog.instance_id}:${g.ref}` }))]), [gen])
  const entered = useMemo(() => {
    const m: Record<string, boolean> = {}
    for (const i of job.instances) for (const [k, v] of Object.entries(i.entered ?? {})) m[`${i.id}:${k}`] = v
    return m
  }, [job.instances])
  const firstOpen = items.findIndex(it => !entered[it.key])
  const [pos, setPos] = useState(firstOpen < 0 ? 0 : firstOpen)
  const [view, setView] = useState<'cards' | 'table'>('cards')
  const it = items[Math.min(pos, items.length - 1)]
  const done = items.filter(x => entered[x.key]).length

  const mark = useCallback((key: string, v: boolean) => {
    const [iid, ...rest] = key.split(':'); const k = rest.join(':')
    update(j => ({ ...j, instances: j.instances.map(i => i.id === iid ? { ...i, entered: { ...(i.entered ?? {}), [k]: v } } : i) }))
  }, [update])

  const go = useCallback((d: number) => {
    if (d > 0 && it && !entered[it.key]) mark(it.key, true)
    setPos(p => Math.max(0, Math.min(items.length - 1, p + d)))
  }, [it, entered, items.length, mark])

  useEffect(() => {
    if (view !== 'cards') return
    const h = async (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const copy = async (t: string, w: string) => toast((await copyText(t)) ? `Copied ${w}` : 'Copy failed')
      if (k === 'n' || e.key === 'ArrowRight') { e.preventDefault(); go(1) }
      else if (k === 'p' || e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      else if (it?.kind === 'point') {
        if (k === 'c') copy(it.g.address, 'address')
        else if (k === 'r') copy(it.g.ref, 'ref name')
        else if (k === 'd') copy(it.g.display, 'display name')
      } else if (it?.kind === 'program') {
        if (k === 'r') copy(it.prog.ref, 'program ref')
        else if (k === 'd') copy(it.prog.display, 'program name')
      }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [it, go, view])

  if (!items.length) return <div className="empty">Add devices first.</div>
  const pct = Math.round(100 * done / items.length)
  return <div className="stack">
    <div className="row between">
      <div style={{ flex: '1 1 300px' }}><div className="small"><b>{done}</b> of {items.length} entered</div><div className="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div></div>
      <div className="seg"><button aria-pressed={view === 'cards'} onClick={() => setView('cards')}>One at a time</button><button aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button></div>
    </div>
    {view === 'cards' && it && <>
      <div className="card" key={it.key}>
        <div className="row between" style={{ marginBottom: 4 }}>
          <span className="small mut">{it.prog.location}</span>
          <span className="small mut">{pos + 1} / {items.length}</span>
        </div>
        {it.kind === 'program' ? <>
          <h2>Create the control program</h2>
          <div className="field"><span className="k">Display name</span><span className="v">{it.prog.display}</span><CopyBtn text={it.prog.display} what="name" hotkey="D" /></div>
          <div className="field"><span className="k">Ref name</span><span className="v mono">{it.prog.ref}</span><CopyBtn text={it.prog.ref} what="ref" hotkey="R" /></div>
          <div className="field"><span className="k">Location</span><span className="v" style={{ fontSize: 17 }}>{it.prog.location}</span><span /></div>
          <p className="small mut" style={{ marginTop: 10 }}>{it.prog.device} on {it.prog.controller} / {it.prog.port}. {it.prog.points.length} microblocks follow.</p>
        </> : <>
          <div className="row between"><h2 style={{ margin: 0 }}>{it.g.microblock} <span className="mut" style={{ fontWeight: 400 }}>· point {it.idx + 1} of {it.prog.points.length}</span></h2><StatusBadge s={it.g.status} /></div>
          <div className="field"><span className="k">Address</span><span className="v addr">{it.g.address}</span><CopyBtn className="btn primary" text={it.g.address} what="address" hotkey="C" /></div>
          <div className="field"><span className="k">Ref name</span><span className="v mono" style={{ fontSize: 18 }}>{it.g.ref}</span><CopyBtn text={it.g.ref} what="ref" hotkey="R" /></div>
          <div className="field"><span className="k">Display name</span><span className="v">{it.g.display}</span><CopyBtn text={it.g.display} what="name" hotkey="D" /></div>
          {(it.g.logic || it.g.notes) && <div className="field"><span className="k">Logic</span><span className="small">{it.g.logic}{it.g.notes && <div className="tiny mut">{it.g.notes.slice(0, 220)}</div>}</span><span /></div>}
          <Issues issues={it.g.issues.filter(i => i.sev !== 'info')} />
        </>}
      </div>
      <div className="row between">
        <button className="btn" onClick={() => go(-1)} disabled={pos === 0}>Previous <span className="kbd">P</span></button>
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={!!entered[it.key]} onChange={e => mark(it.key, e.target.checked)} />Entered</label>
        {pos < items.length - 1 ? <button className="btn dark" onClick={() => go(1)}>Done, next <span className="kbd" style={{ color: 'inherit' }}>N</span></button>
          : <button className="btn primary" onClick={() => { mark(it.key, true); next() }}>Finished: commission</button>}
      </div>
      <p className="tiny mut">Keys: C copy address · R copy ref · D copy display · N next · P previous. Spares use <code>bacnet://</code> with no address.</p>
    </>}
    {view === 'table' && <div className="panel"><div className="scroll"><table className="stack"><thead><tr><th>✓</th><th>Program</th><th>Microblock</th><th>Display</th><th>Ref</th><th>Address</th><th></th></tr></thead>
      <tbody>{items.filter((x): x is Extract<Item, { kind: 'point' }> => x.kind === 'point').map(x => <tr key={x.key} className={entered[x.key] ? 'sel' : ''}>
        <td><input type="checkbox" checked={!!entered[x.key]} onChange={e => mark(x.key, e.target.checked)} aria-label="Entered" /></td>
        <td className="tiny">{x.prog.display}</td><td>{x.g.microblock}</td><td>{x.g.display}</td><td className="mono tiny">{x.g.ref}</td><td className="addr-inline">{x.g.address}</td>
        <td><CopyBtn text={x.g.address} what="address" /></td></tr>)}</tbody></table></div></div>}
  </div>
}
