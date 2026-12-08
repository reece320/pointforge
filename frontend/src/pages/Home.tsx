import { useMemo, useState } from 'react'
import { go } from '../App'
import { useData } from '../data'
import type { Job } from '../engine/types'
import { nowIso, uid } from '../platform'
import { Confirm } from '../ui/kit'

export function newJob(site = ''): Job {
  const t = nowIso()
  return {
    id: uid(), name: site || 'New job', site, location: ['HVAC'], created_at: t, updated_at: t, stage: 'setup',
    controllers: [{ id: uid(), name: 'Controller 1', model: 'OptiFlex', ports: [{ id: uid(), name: 'S1', kind: 'rtu', prefix: 'modbus', word_order_setting: 'unset' }] }],
    instances: [],
  }
}

const STAGE: Record<Job['stage'], string> = { setup: 'Setting up', entry: 'Entering in EIKON', commissioning: 'Commissioning', closed: 'Closed out' }

export default function Home() {
  const d = useData()
  const [site, setSite] = useState('')
  const [del, setDel] = useState<Job | null>(null)
  const stats = useMemo(() => {
    let pts = 0, fv = 0
    for (const dev of d.devices) for (const p of dev.points) { pts++; if (p.status === 'field_verified') fv++ }
    return { devs: d.devices.length, pts, fv, custom: d.devices.filter(x => x.custom).length }
  }, [d.devices])

  const create = async () => {
    const j = newJob(site.trim())
    await d.saveJob(j)
    go(`job-${j.id}`)
  }

  return <>
    <section className="panel" style={{ borderTop: '6px solid var(--brick)' }}>
      <h1>Modbus points schedules for WebCTRL, ready to type into EIKON</h1>
      <p className="mut" style={{ maxWidth: 760 }}>Pick devices from the library (or add one from the manufacturer's register map), set the unit IDs, and get
        checked ALC addresses with ref and display names. Every address is built and parsed back before you see it.</p>
      <form className="row" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); create() }}>
        <label className="f" style={{ flex: '1 1 280px' }}>Site name for a new job
          <input type="text" value={site} placeholder="e.g. 42 Example St" onChange={e => setSite(e.target.value)} /></label>
        <button className="btn primary" type="submit" style={{ alignSelf: 'flex-end' }}>Start a job</button>
        <a className="btn" href="#library" style={{ alignSelf: 'flex-end' }}>Find a device</a>
      </form>
    </section>

    <div className="grid3" style={{ marginBottom: 16 }}>
      <div className="stat"><b>{d.loading ? '…' : stats.devs}</b><span>devices in the library{stats.custom ? ` (${stats.custom} added by techs)` : ''}</span></div>
      <div className="stat"><b>{d.loading ? '…' : stats.pts.toLocaleString()}</b><span>Modbus points, all ALC-syntax checked</span></div>
      <div className="stat"><b>{d.loading ? '…' : stats.fv}</b><span>points verified on a live site</span></div>
    </div>

    <section className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}>Your jobs</h2>
        <span className="tiny mut">{d.storage.jobs === 'local' ? 'Saved in this browser only' : 'Saved privately to your account'}</span></div>
      {d.jobs.length === 0 ? <div className="empty" style={{ marginTop: 12 }}>No jobs yet. Enter a site name above and start one.</div> :
        <div className="scroll"><table className="stack" style={{ marginTop: 8 }}>
          <thead><tr><th>Site</th><th>Stage</th><th className="num">Devices</th><th className="num">Points</th><th>Updated</th><th></th></tr></thead>
          <tbody>{d.jobs.map(j => {
            const pts = j.instances.reduce((n, i) => n + i.points.length, 0)
            return <tr key={j.id} className="clickable" onClick={() => go(`job-${j.id}`)}>
              <td><b>{j.site || j.name}</b><div className="tiny mut">{j.location.join(' / ')}</div></td>
              <td>{STAGE[j.stage]}</td><td className="num">{j.instances.length}</td><td className="num">{pts}</td>
              <td className="tiny">{new Date(j.updated_at).toLocaleString()}</td>
              <td><button className="btn sm ghost" onClick={e => { e.stopPropagation(); setDel(j) }}>Delete</button></td>
            </tr>
          })}</tbody></table></div>}
    </section>

    <section className="grid2">
      <div className="panel"><h3>How the addresses are made</h3>
        <p className="small">Library points are stored as table, register offset and data type. The ALC string
          (<code>modbus://Uint/40104/4</code>, <code>mtcpip://Float/43000/255/10.1.2.3</code>) is generated for your port and unit ID, then parsed back and compared.
          Syntax errors can't reach the schedule; what's left to prove is the device's register map, which the probe points check on site.</p></div>
      <div className="panel"><h3>Status of library devices</h3>
        <p className="small"><span className="b fv">Field verified</span> value confirmed in WebCTRL on a live site.{' '}
          <span className="b rv">Reviewed</span> checked by an engineer, corrected where needed.{' '}
          <span className="b dr">Draft</span> built from the manufacturer's register map, not yet tested on site. Verify the probe points on your job and the library learns.</p></div>
    </section>
    {del && <Confirm text={`Delete the job "${del.site || del.name}"? This can't be undone.`} onNo={() => setDel(null)} onYes={() => { d.deleteJob(del.id); setDel(null) }} />}
  </>
}
