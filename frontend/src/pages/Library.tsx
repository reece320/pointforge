import { deviceLabel } from '../engine/naming'
import { useMemo, useState } from 'react'
import { go } from '../App'
import { useData, type ChangeReq } from '../data'
import { build, dtypeLabel } from '../engine/address'
import type { LibDevice, LibPoint } from '../engine/types'
import { nowIso, saveFile, today, uid } from '../platform'
import { Issues, Modal, StatusBadge, toast } from '../ui/kit'
import AddInstance from './job/AddInstance'

export const previewAddr = (p: LibPoint) => {
  try { return build({ table: p.table, offset: p.offset, dtype: p.dtype, bit: p.bit }, p.fixed_unit ?? '{unit}', p.transport === 'tcp' ? 'mtcpip' : 'modbus', p.transport === 'tcp' ? '{ip}' : null) }
  catch { return '(invalid)' }
}
const WO: Record<string, string> = { high_first: 'High word first (Reverse = Yes)', low_first: 'Low word first (Reverse = No)', 'n/a': 'No 32-bit points', unknown: 'Unknown: check on site' }

export function deviceStatus(d: LibDevice) {
  const fv = d.points.filter(p => p.status === 'field_verified').length
  return { fv, total: d.points.length, blocked: d.points.filter(p => p.blocked).length }
}

export function searchDevices(devices: LibDevice[], q: string, cat = '', status = '') {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return devices.filter(d => {
    if (cat && d.category !== cat) return false
    if (status === 'field_verified' && !d.points.some(p => p.status === 'field_verified')) return false
    if (status === 'reviewed' && d.status !== 'reviewed') return false
    if (status === 'custom' && !d.custom) return false
    const hay = `${d.manufacturer} ${d.name} ${d.title} ${d.category} ${d.register_id}`.toLowerCase()
    return words.every(w => hay.includes(w))
  })
}

export default function Library({ deviceId }: { deviceId?: string }) {
  const d = useData()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [st, setSt] = useState('')
  const cats = useMemo(() => [...new Set(d.devices.map(x => x.category))].sort(), [d.devices])
  const list = useMemo(() => searchDevices(d.devices, q, cat, st), [d.devices, q, cat, st])
  const openChanges = d.changes.filter(c => c.state === 'open')

  if (deviceId) {
    const dev = d.library[deviceId]
    if (d.loading) return <p className="mut">{d.loading}</p>
    if (!dev) return <div className="panel"><p>That device isn't in the library.</p><a className="btn" href="#library">Back to library</a></div>
    return <DeviceDetail dev={dev} />
  }

  return <>
    <h1>Device library</h1>
    <p className="mut">Modbus devices ready to schedule, plus devices added by technicians. Search by make, model or type.</p>
    <div className="panel">
      <div className="row">
        <label className="f" style={{ flex: '2 1 260px' }}>Search<input type="search" autoFocus value={q} placeholder="ACH550, PM5300, energy valve…" onChange={e => setQ(e.target.value)} /></label>
        <label className="f" style={{ flex: '1 1 160px' }}>Type<select value={cat} onChange={e => setCat(e.target.value)}><option value="">All types</option>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="f" style={{ flex: '1 1 160px' }}>Status<select value={st} onChange={e => setSt(e.target.value)}>
          <option value="">Any</option><option value="field_verified">Has field-verified points</option><option value="reviewed">Reviewed</option><option value="custom">Added by techs</option></select></label>
      </div>
    </div>
    {d.loading ? <p className="mut">{d.loading}</p> :
      <div className="panel"><div className="tiny mut" style={{ marginBottom: 6 }}>{list.length} of {d.devices.length} devices</div>
        <div className="scroll"><table className="stack"><thead><tr><th>Device</th><th>Type</th><th>Protocol</th><th className="num">Points</th><th>Status</th><th>32-bit word order</th></tr></thead>
          <tbody>{list.slice(0, 300).map(x => {
            const s = deviceStatus(x)
            return <tr key={x.id} className="clickable" onClick={() => go(`device-${x.id}`)}>
              <td><b>{deviceLabel(x)}</b>{x.custom && <> <span className="b info">Added by tech</span></>}</td>
              <td>{x.category}</td><td className="tiny">{x.protocol}</td><td className="num">{s.total}</td>
              <td><StatusBadge s={x.status} />{s.fv > 0 && <> <span className="b fv">{s.fv} verified</span></>}{s.blocked > 0 && <> <span className="b err">{s.blocked} blocked</span></>}</td>
              <td className="tiny">{WO[x.word_order.value]}{x.word_order.confidence === 'low' && x.word_order.value !== 'unknown' ? ' (verify)' : ''}</td>
            </tr>
          })}</tbody></table></div>
        {list.length > 300 && <p className="tiny mut">Showing the first 300. Narrow the search.</p>}
      </div>}
    {d.storage.shared === 'local' && !d.loading && <SharePanel />}
    {d.isLead && openChanges.length > 0 && <div className="panel"><h2>Open change requests ({openChanges.length})</h2><ChangeList items={openChanges} /></div>}
  </>
}

/** Without a shared server, library updates travel as a file: tech exports, lead commits it to library_updates/. */
function SharePanel() {
  const d = useData()
  const [who, setWho] = useState(() => { try { return localStorage.getItem('pointforge:name') ?? '' } catch { return '' } })
  const u = d.exportUpdates()
  const n = u.devices.length + u.verifications.length + u.changes.length
  const exp = async () => {
    try { localStorage.setItem('pointforge:name', who) } catch { /* optional */ }
    const name = `pointforge-updates ${today()}${who ? ` ${who.replace(/[^\w -]+/g, '')}` : ''}.json`
    if (await saveFile(name, new Blob([JSON.stringify({ ...u, from: who || undefined }, null, 1)], { type: 'application/json' })) === 'saved') toast('Saved. Send the file to your lead.')
  }
  const imp = async (f: File | undefined) => {
    if (!f) return
    try { const r = await d.importUpdates(JSON.parse(await f.text())); toast(`Imported ${r.devices} devices, ${r.verifications} verifications, ${r.changes} change requests`) }
    catch (e) { toast((e as Error).message || 'That file could not be read.') }
  }
  return <div className="panel">
    <h2>Share what you've found on site</h2>
    <p className="small" style={{ maxWidth: 820 }}>Devices you add, points you verify and corrections you report are saved on this device. Send them to your lead as a file: once it is added to the repository, everyone gets them with the next update.</p>
    <div className="row">
      <span className="small"><b>{u.devices.length}</b> new devices · <b>{u.verifications.length}</b> verified points · <b>{u.changes.length}</b> change requests</span>
      <label className="f" style={{ flex: '0 1 220px' }}>Your name<input type="text" value={who} onChange={e => setWho(e.target.value)} placeholder="e.g. Sam" /></label>
      <button className="btn primary" disabled={!n} onClick={exp}>Save updates file</button>
      <label className="btn ghost">Import a file<input type="file" accept=".json,application/json" hidden onChange={e => { imp(e.target.files?.[0]); e.target.value = '' }} /></label>
    </div>
  </div>
}

function ChangeList({ items }: { items: ChangeReq[] }) {
  const d = useData()
  return <div className="scroll"><table className="stack"><thead><tr><th>Device / point</th><th>Correction</th><th>Evidence</th><th></th></tr></thead><tbody>
    {items.map(c => <tr key={c.id}><td><a href={`#device-${c.device_id}`}>{c.device_name}</a><div className="tiny">{c.point_name}</div></td><td>{c.text}</td><td className="tiny">{c.evidence}</td>
      <td><div className="row"><button className="btn sm" onClick={() => d.saveChange({ ...c, state: 'applied' })}>Mark applied</button>
        <button className="btn sm ghost" onClick={() => d.saveChange({ ...c, state: 'dismissed' })}>Dismiss</button></div></td></tr>)}
  </tbody></table></div>
}

function DeviceDetail({ dev }: { dev: LibDevice }) {
  const d = useData()
  const [add, setAdd] = useState(false)
  const [fix, setFix] = useState<LibPoint | null | 'device'>(null)
  const [show, setShow] = useState<'all' | 'issues'>('all')
  const s = deviceStatus(dev)
  const changes = d.changes.filter(c => c.device_id === dev.id && c.state === 'open')
  const pts = show === 'issues' ? dev.points.filter(p => p.issues.some(i => i.sev !== 'info') || p.blocked || p.confidence !== 'vendor_doc' && p.confidence !== 'site_sheet') : dev.points
  return <>
    <a href="#library" className="small">← Library</a>
    <div className="row between" style={{ marginTop: 6 }}>
      <div><h1>{deviceLabel(dev)}</h1><p className="mut" style={{ maxWidth: 820 }}>{dev.title}</p></div>
      <div className="row"><button className="btn primary" onClick={() => setAdd(true)}>Add to a job</button>
        <button className="btn" onClick={() => setFix('device')}>Suggest a correction</button></div>
    </div>
    <div className="grid3" style={{ margin: '8px 0 16px' }}>
      <div className="stat"><b>{s.total}</b><span>Modbus points · {dev.protocol}</span></div>
      <div className="stat"><b>{s.fv}</b><span>verified on a live site</span></div>
      <div className="stat"><b style={{ fontSize: 22 }}>{WO[dev.word_order.value]}</b><span>32-bit word order{dev.word_order.confidence === 'low' ? ' (from notes: verify)' : ''}</span></div>
    </div>
    <div className="grid2">
      <div className="panel"><h3>Setup notes</h3>{dev.setup.length ? <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>{dev.setup.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="mut small">None recorded.</p>}</div>
      <div className="panel"><h3>Datasheet &amp; downloads</h3>
        {dev.docs?.length ? <ul className="small doclinks">{dev.docs.map(l => <li key={l.url}>
          <a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>{l.kind === 'search' ? <span className="tiny mut"> (web search)</span> : null}</li>)}</ul>
          : <p className="mut small">No document link recorded.</p>}
        <p className="tiny mut">Check the document's revision against the device's firmware before you rely on a register.</p>
      </div>
      <div className="panel"><h3>Status</h3>
        <p className="small"><StatusBadge s={dev.status} />{dev.custom && dev.created_at ? ` Added on site ${dev.created_at.slice(0, 10)}` : ''}</p>
        <p className="tiny mut">Word-order evidence: {dev.word_order.evidence}</p>
        {dev.custom && d.isLead && dev.review_state !== 'approved' && <button className="btn sm" onClick={async () => { await d.saveDevice({ ...dev, status: 'reviewed', review_state: 'approved' }); toast('Device approved') }}>Approve for the shared library</button>}
        {dev.custom && d.isLead && <button className="btn sm ghost" style={{ marginLeft: 8 }} onClick={async () => { await d.deleteDevice(dev.id); go('library') }}>Delete device</button>}
      </div>
    </div>
    {changes.length > 0 && <div className="panel"><h3>Open change requests</h3><ChangeList items={changes} /></div>}
    <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}>Points</h2>
        <div className="seg"><button aria-pressed={show === 'all'} onClick={() => setShow('all')}>All</button><button aria-pressed={show === 'issues'} onClick={() => setShow('issues')}>Needs attention</button></div></div>
      <p className="tiny mut">Addresses shown with <code>{'{unit}'}</code> / <code>{'{ip}'}</code>: the job fills these in for your port.</p>
      <div className="scroll"><table className="stack"><thead><tr><th>Point</th><th>ALC address</th><th>Type</th><th>R/W</th><th>Scaling</th><th>Status</th><th>Notes</th></tr></thead>
        <tbody>{pts.map(p => <tr key={p.id}>
          <td><b>{p.name}</b>{p.section && <div className="tiny mut">{p.section}</div>}</td>
          <td className="addr-inline">{previewAddr(p)}</td>
          <td className="tiny">{dtypeLabel[p.dtype]}</td><td>{p.access}</td>
          <td className="tiny">{[p.mult && p.mult !== '1' ? `x${p.mult}` : '', p.units].filter(Boolean).join(' ')}</td>
          <td><StatusBadge s={p.status} />{p.confidence === 'confirm_offset' && <div className="b warn" style={{ marginTop: 4 }}>Confirm offset</div>}{p.confidence === 'inferred' && <div className="b warn" style={{ marginTop: 4 }}>Inferred</div>}{p.blocked && <div className="b err" style={{ marginTop: 4 }}>Blocked</div>}</td>
          <td className="tiny" style={{ maxWidth: 380 }}>{p.notes}<Issues issues={p.issues} />{p.evidence.map((e, i) => <div key={i} className="mut">✓ {e}</div>)}
            <button className="btn sm ghost" style={{ marginTop: 4 }} onClick={() => setFix(p)}>Suggest a correction</button></td>
        </tr>)}</tbody></table></div>
    </div>
    {add && <AddInstanceFromLibrary dev={dev} onClose={() => setAdd(false)} />}
    {fix && <ChangeForm dev={dev} point={fix === 'device' ? null : fix} onClose={() => setFix(null)} />}
  </>
}

function AddInstanceFromLibrary({ dev, onClose }: { dev: LibDevice; onClose(): void }) {
  const d = useData()
  const [jobId, setJobId] = useState(d.jobs[0]?.id ?? '')
  const job = d.jobs.find(j => j.id === jobId)
  return <Modal title={`Add ${dev.name} to a job`} onClose={onClose} wide>
    {d.jobs.length === 0 ? <><p>You have no jobs yet.</p><a className="btn primary" href="#jobs" onClick={onClose}>Start a job</a></> : <>
      <label className="f" style={{ maxWidth: 420, marginBottom: 12 }}>Job<select value={jobId} onChange={e => setJobId(e.target.value)}>{d.jobs.map(j => <option key={j.id} value={j.id}>{j.site || j.name}</option>)}</select></label>
      {job && <AddInstance job={job} device={dev} onDone={async j => { await d.saveJob(j); onClose(); go(`job-${j.id}`) }} />}
    </>}
  </Modal>
}

function ChangeForm({ dev, point, onClose }: { dev: LibDevice; point: LibPoint | null; onClose(): void }) {
  const d = useData()
  const [text, setText] = useState('')
  const [ev, setEv] = useState('')
  return <Modal title="Suggest a correction" onClose={onClose}>
    <p className="small">{dev.name}{point ? ` · ${point.name} (${previewAddr(point)})` : ''}. A lead reviews it before the shared library changes.</p>
    <label className="f">What's wrong, and the fix<textarea value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Reads motor current; drive temperature is 40511" /></label>
    <label className="f" style={{ marginTop: 10 }}>Evidence (value seen in WebCTRL vs device display, document page)<input type="text" value={ev} onChange={e => setEv(e.target.value)} /></label>
    <div className="row" style={{ marginTop: 14 }}><button className="btn primary" disabled={!text.trim()} onClick={async () => {
      await d.saveChange({ id: uid(), device_id: dev.id, point_id: point?.id ?? null, device_name: dev.name, point_name: point?.name ?? '(whole device)', text: text.trim(), evidence: ev.trim(), created_at: nowIso(), state: 'open' })
      toast('Correction sent for review'); onClose()
    }}>Send for review</button><button className="btn" onClick={onClose}>Cancel</button></div>
  </Modal>
}
