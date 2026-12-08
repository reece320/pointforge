import { deviceLabel } from '../../engine/naming'
import { useMemo, useState } from 'react'
import { useData } from '../../data'
import { isWritable } from '../../engine/address'
import { displayName, refName } from '../../engine/naming'
import { defaultDirection, generate } from '../../engine/schedule'
import type { Instance, LibDevice, Program } from '../../engine/types'
import { Issues, Modal, StatusBadge, count } from '../../ui/kit'
import { searchDevices, deviceStatus } from '../Library'
import type { JobCtx } from '../JobPage'
import AddInstance, { portCheck } from './AddInstance'

type Gen = ReturnType<typeof generate>

export default function Devices({ job, update, gen, next }: JobCtx & { gen: Gen; next(): void }) {
  const d = useData()
  const [picking, setPicking] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const setInst = (id: string, fn: (i: Instance) => Instance) => update(j => ({ ...j, instances: j.instances.map(i => i.id === id ? fn(i) : i) }))
  const progByInst = useMemo(() => Object.fromEntries(gen.programs.map(p => [p.instance_id, p])), [gen])
  const ports = job.controllers.flatMap(c => c.ports.map(p => ({ c, p })))

  return <div className="stack">
    <div className="row between">
      <p className="mut" style={{ margin: 0 }}>Each device becomes one control program. Spares (3 AI, 2 AO, 1 BI, 1 BO) are added to every program.</p>
      <div className="row"><button className="btn primary" onClick={() => setPicking(true)}>Add device from library</button><a className="btn" href="#add-device">New device from documentation</a></div>
    </div>
    {gen.issues.length > 0 && <div className="panel"><h3>Job checks</h3><Issues issues={gen.issues} /></div>}
    {job.instances.length === 0 && <div className="empty">No devices yet. Add one from the library: most jobs only need search, pick, and a unit ID.</div>}
    {job.instances.map(inst => {
      const dev = d.library[inst.device_id]
      const prog = progByInst[inst.id] as Program | undefined
      const port = ports.find(x => x.p.id === inst.port_id)?.p
      const all = prog ? [...prog.issues, ...prog.points.flatMap(g => g.issues)] : []
      const pc = dev ? portCheck(job, port, dev, d.library, inst.id) : []
      return <div className="panel" key={inst.id}>
        <div className="row between">
          <div><h3 style={{ margin: 0 }}>{prog?.display ?? `${inst.tag} ${inst.n}`} <span className="mut small">#{prog?.ref}</span></h3>
            <div className="small mut">{dev ? deviceLabel(dev) : 'Device missing from library'} · {inst.points.length} points + 7 spares</div></div>
          <div className="row">
            {count(all, 'error') > 0 && <span className="b err">{count(all, 'error')} errors</span>}
            {count(all, 'warning') > 0 && <span className="b warn">{count(all, 'warning')} checks</span>}
            <button className="btn sm" onClick={() => setOpen(open === inst.id ? null : inst.id)}>{open === inst.id ? 'Close' : 'Edit points'}</button>
            <button className="btn sm ghost" onClick={() => update(j => ({ ...j, instances: j.instances.filter(i => i.id !== inst.id) }))}>Remove</button>
          </div>
        </div>
        <div className="grid3" style={{ marginTop: 10, gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
          <label className="f">Tag<input type="text" value={inst.tag} onChange={e => setInst(inst.id, i => ({ ...i, tag: e.target.value }))} /></label>
          <label className="f">Number<input type="number" min={1} value={inst.n} onChange={e => setInst(inst.id, i => ({ ...i, n: Math.max(1, +e.target.value || 1) }))} /></label>
          <label className="f">Type<input type="text" value={inst.type} onChange={e => setInst(inst.id, i => ({ ...i, type: e.target.value }))} /></label>
          <label className="f">Port<select value={inst.port_id} onChange={e => { const pid = e.target.value; const cid = ports.find(x => x.p.id === pid)!.c.id; setInst(inst.id, i => ({ ...i, port_id: pid, controller_id: cid })) }}>
            {ports.map(({ c, p }) => <option key={p.id} value={p.id}>{c.name} / {p.name}</option>)}</select></label>
          <label className="f">Unit ID<input type="number" value={inst.unit ?? ''} placeholder="required" onChange={e => setInst(inst.id, i => ({ ...i, unit: e.target.value === '' ? null : +e.target.value }))} /></label>
        </div>
        {port?.kind === 'tcp' && <label className="f" style={{ marginTop: 8, maxWidth: 380 }}>IP address or IP Index number<input type="text" value={inst.ip ?? ''} placeholder="10.1.20.31" onChange={e => setInst(inst.id, i => ({ ...i, ip: e.target.value.trim() || null }))} /></label>}
        {pc.map((c, k) => <div key={k} className="issue"><span className="b err">Port</span><span>{c}</span></div>)}
        {prog && <div style={{ marginTop: 8 }}><Issues issues={prog.issues} /></div>}
        {inst.offset_shift !== 0 && <p className="small"><span className="b warn">Shifted</span> Registers shifted {inst.offset_shift > 0 ? '+' : ''}{inst.offset_shift} after a site diagnosis. <button className="btn sm ghost" onClick={() => setInst(inst.id, i => ({ ...i, offset_shift: 0 }))}>Undo shift</button></p>}
        {open === inst.id && dev && prog && <PointPicker inst={inst} dev={dev} prog={prog} onChange={fn => setInst(inst.id, fn)} />}
      </div>
    })}
    {job.instances.length > 0 && <div className="row"><button className="btn primary" onClick={next}>Next: pre-flight checks</button></div>}
    {picking && <Picker onClose={() => setPicking(false)} job={job} onDone={j => { update(() => j); setPicking(false) }} />}
  </div>
}

function Picker({ job, onClose, onDone }: { job: JobCtx['job']; onClose(): void; onDone(j: JobCtx['job']): void }) {
  const d = useData()
  const [q, setQ] = useState('')
  const [dev, setDev] = useState<LibDevice | null>(null)
  const list = useMemo(() => searchDevices(d.devices, q).slice(0, 40), [d.devices, q])
  const recent = useMemo(() => {
    const ids = [...new Set(d.jobs.flatMap(j => j.instances.map(i => i.device_id)))].slice(0, 6)
    return ids.map(id => d.library[id]).filter(Boolean)
  }, [d.jobs, d.library])
  return <Modal title={dev ? `Add ${deviceLabel(dev)}` : 'Add a device from the library'} onClose={onClose} wide>
    {dev ? <><button className="btn sm ghost" onClick={() => setDev(null)}>← Choose another device</button><div style={{ marginTop: 10 }}><AddInstance job={job} device={dev} onDone={onDone} /></div></> : <>
      <input type="search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search make, model or type: ACH550, PM5300, Belimo…" aria-label="Search devices" />
      {!q && recent.length > 0 && <p className="small" style={{ marginTop: 10 }}>Recently used: {recent.map(r => <button key={r.id} className="pill" style={{ cursor: 'pointer' }} onClick={() => setDev(r)}>{r.name}</button>)}</p>}
      <div className="scroll" style={{ marginTop: 10, maxHeight: '60vh', overflowY: 'auto' }}><table className="stack"><tbody>
        {list.map(x => { const s = deviceStatus(x); return <tr key={x.id} className="clickable" onClick={() => setDev(x)}>
          <td><b>{deviceLabel(x)}</b><div className="tiny mut">{x.category} · {x.protocol}</div></td>
          <td className="num">{s.total} pts</td><td><StatusBadge s={x.status} />{s.fv > 0 && <> <span className="b fv">{s.fv} verified</span></>}</td></tr> })}
      </tbody></table></div>
      <p className="small mut" style={{ marginTop: 10 }}>Not here? <a href="#add-device" onClick={onClose}>Add it from its Modbus documentation</a>.</p>
    </>}
  </Modal>
}

function PointPicker({ inst, dev, prog, onChange }: { inst: Instance; dev: LibDevice; prog: Program; onChange(fn: (i: Instance) => Instance): void }) {
  const [q, setQ] = useState('')
  const chosen = new Map(inst.points.map(c => [c.point_id, c]))
  const genBy = new Map(prog.points.filter(g => g.point_id).map(g => [g.point_id!, g]))
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = dev.points.filter(p => words.every(w => `${p.name} ${p.section ?? ''}`.toLowerCase().includes(w)))
  const toggle = (pid: string) => onChange(i => chosen.has(pid) ? { ...i, points: i.points.filter(c => c.point_id !== pid) } : { ...i, points: [...i.points, { point_id: pid }] })
  const setChoice = (pid: string, patch: Partial<Instance['points'][0]>) => onChange(i => ({ ...i, points: i.points.map(c => c.point_id === pid ? { ...c, ...patch } : c) }))
  return <div style={{ marginTop: 14 }}>
    <div className="row"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Filter points" style={{ maxWidth: 320 }} aria-label="Filter points" />
      <button className="btn sm" onClick={() => onChange(i => ({ ...i, points: dev.points.filter(p => !p.blocked).map(p => i.points.find(c => c.point_id === p.id) ?? { point_id: p.id }) }))}>Select all usable</button>
      <button className="btn sm ghost" onClick={() => onChange(i => ({ ...i, points: [] }))}>Clear</button>
      <span className="tiny mut">{inst.points.length} of {dev.points.length} selected</span></div>
    <div className="scroll" style={{ marginTop: 8 }}><table className="stack"><thead><tr><th></th><th>Point</th><th>In / Out</th><th>Display name</th><th>Address</th><th>Status</th></tr></thead>
      <tbody>{list.map(p => {
        const c = chosen.get(p.id); const g = genBy.get(p.id)
        const dir = c?.direction ?? defaultDirection(p)
        return <tr key={p.id} className={c ? 'sel' : ''}>
          <td><input type="checkbox" checked={!!c} disabled={p.blocked && !c} onChange={() => toggle(p.id)} aria-label={`Include ${p.name}`} /></td>
          <td><b>{p.name}</b><div className="tiny mut">{p.access} · {p.notes.slice(0, 90)}</div></td>
          <td>{c && isWritable(p.table) && p.access !== 'R' ? <div className="seg"><button aria-pressed={dir === 'in'} onClick={() => setChoice(p.id, { direction: 'in', display: c.display && displayName(c.display.replace(/ (In|Out)$/, ''), 'in') })}>In</button>
            <button aria-pressed={dir === 'out'} onClick={() => setChoice(p.id, { direction: 'out', display: c.display && displayName(c.display.replace(/ (In|Out)$/, ''), 'out') })}>Out</button></div> : <span className="tiny">{dir === 'out' ? 'Out' : 'In'}</span>}</td>
          <td>{c ? <input type="text" value={c.display ?? displayName(p.name, dir)} onChange={e => setChoice(p.id, { display: e.target.value, ref: refName(e.target.value.replace(/ (In|Out)$/, ''), dir) })} /> : <span className="tiny mut">{displayName(p.name, dir)}</span>}
            {c && g && <div className="tiny mut">#{g.ref}</div>}</td>
          <td className="addr-inline">{g?.address || '—'}{g && <Issues issues={g.issues.filter(i => i.sev === 'error')} />}</td>
          <td><StatusBadge s={p.status} />{p.blocked && <div className="b err" style={{ marginTop: 3 }}>Blocked</div>}</td>
        </tr>
      })}</tbody></table></div>
  </div>
}
