import { useState } from 'react'
import { useData } from '../../data'
import { generate, setupChecklist } from '../../engine/schedule'
import type { Issue } from '../../engine/types'
import { scheduleCsv, scheduleTsv, scheduleXlsx } from '../../export'
import { saveFile, today } from '../../platform'
import { CopyBtn, Issues, StatusBadge, count, toast } from '../../ui/kit'
import type { JobCtx } from '../JobPage'

type Gen = ReturnType<typeof generate>

const FIX: Record<string, string> = {
  V29: 'Enter the unit ID (and IP for TCP) in the Devices step.',
  V28: 'Move devices with the other word order to their own port or gateway (Site & ports step).',
  V17: 'Two points overlap. Check the register list; drop the wrong one.',
  V16: 'Switch the point to In, or untick it.',
  V05: 'The device documents this as read-only: switch to In.',
  V01: 'Remove the duplicate point.',
  V26: 'ALC cannot read strings or 64-bit values: untick the point.',
  V25: 'Edit the display name to shorten the ref name.',
  V18: 'Unit IDs: 1-247 on RS-485, 0-255 on TCP.',
  V19: 'Check the IP address or IP index.',
  V32: 'Verify the probe point when the device is online.',
  V07: 'Check a 32-bit probe point; the diagnosis helper finds the word order.',
}

export default function Preflight({ job, update, gen, next }: JobCtx & { gen: Gen; next(): void }) {
  const d = useData()
  const [reason, setReason] = useState('')
  const all: (Issue & { where: string })[] = [
    ...gen.issues.map(i => ({ ...i, where: 'Job' })),
    ...gen.programs.flatMap(p => [...p.issues.map(i => ({ ...i, where: p.display })), ...p.points.flatMap(g => g.issues.map(i => ({ ...i, where: `${p.display} · ${g.display}` })))]),
  ]
  const errors = all.filter(i => i.sev === 'error')
  const warns = all.filter(i => i.sev === 'warning')
  const blocked = errors.length > 0 && !job.override_reason
  const checklist = setupChecklist(job, d.library)
  const name = `${(job.site || 'job').replace(/[^\w -]+/g, '').trim() || 'job'} points schedule ${today()}`

  const doExport = async (kind: 'xlsx' | 'csv') => {
    const r = kind === 'xlsx' ? await saveFile(`${name}.xlsx`, scheduleXlsx(job.site, gen.programs, checklist)) : await saveFile(`${name}.csv`, scheduleCsv(gen.programs))
    toast(r === 'saved' ? 'Schedule saved' : r === 'declined' ? 'Save cancelled' : 'Saving isn\'t available here: use Copy')
  }

  return <div className="stack">
    <div className="grid3">
      <div className="stat"><b style={{ color: errors.length ? 'var(--brick-ink)' : 'var(--ok)' }}>{errors.length}</b><span>errors (block export)</span></div>
      <div className="stat"><b>{warns.length}</b><span>checks for site</span></div>
      <div className="stat"><b>{gen.programs.reduce((n, p) => n + p.points.length, 0)}</b><span>points in {gen.programs.length} programs</span></div>
    </div>
    {errors.length > 0 && <div className="panel" style={{ borderColor: 'var(--brick)' }}><h2>Fix before entering in EIKON</h2>
      {errors.map((i, k) => <div className="issue" key={k}><span className="b err">{i.rule}</span><span><b>{i.where}:</b> {i.msg}{FIX[i.rule] && <div className="tiny mut">Fix: {FIX[i.rule]}</div>}</span></div>)}
      <details style={{ marginTop: 10 }}><summary className="small">Export anyway (reason is recorded on the job)</summary>
        <div className="row" style={{ marginTop: 8 }}><input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Unit IDs not known yet: print for review" style={{ maxWidth: 480 }} />
          <button className="btn sm" disabled={reason.trim().length < 5} onClick={() => update(j => ({ ...j, override_reason: reason.trim() }))}>Record and allow export</button></div></details>
    </div>}
    {warns.length > 0 && <details className="panel"><summary>{warns.length} checks to do on site</summary>
      <div style={{ marginTop: 8 }}>{Object.entries(groupBy(warns, i => `${i.rule}|${i.msg}`)).map(([k, list]) => <div className="issue" key={k}><span className="b warn">{list[0].rule}</span>
        <span>{list[0].msg} <span className="tiny mut">({list.length === 1 ? list[0].where : `${list.length} points, e.g. ${list[0].where}`})</span>{FIX[list[0].rule] && <div className="tiny mut">{FIX[list[0].rule]}</div>}</span></div>)}</div></details>}

    <div className="panel"><h2>Device and driver setup checklist</h2>
      {checklist.length === 0 ? <p className="mut">Add devices first.</p> : checklist.map((s, k) => <div key={k} style={{ marginBottom: 12 }}><h3>{s.title}</h3>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{s.items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
    </div>

    <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}>Schedule</h2>
        <div className="row"><button className="btn" disabled={blocked} onClick={() => doExport('xlsx')}>Save XLSX</button><button className="btn" disabled={blocked} onClick={() => doExport('csv')}>Save CSV</button>
          <button className="btn primary" disabled={blocked} onClick={next}>Start entry mode</button></div></div>
      {gen.programs.map(p => <div key={p.instance_id} style={{ marginTop: 18 }}>
        <div className="row between"><div><h3 style={{ margin: 0 }}>{p.display} <span className="mut small">#{p.ref}</span></h3><div className="tiny mut">{p.location} · {p.device} · {p.controller} / {p.port}</div></div>
          <CopyBtn text={scheduleTsv(p)} label="Copy table" what="table" /></div>
        <div className="scroll"><table className="stack" style={{ marginTop: 6 }}><thead><tr><th>Microblock</th><th>Display name</th><th>Ref name</th><th>Address</th><th>Logic note</th><th>Status</th></tr></thead>
          <tbody>{p.points.map((g, i) => <tr key={i}><td>{g.microblock}</td><td>{g.display}</td><td className="mono">{g.ref}</td><td className="addr-inline">{g.address}</td>
            <td className="tiny">{g.logic}</td><td><StatusBadge s={g.status} />{count(g.issues, 'error') > 0 && <Issues issues={g.issues.filter(x => x.sev === 'error')} />}</td></tr>)}</tbody></table></div>
      </div>)}
    </div>
  </div>
}

function groupBy<T>(xs: T[], key: (x: T) => string) {
  const out: Record<string, T[]> = {}
  for (const x of xs) (out[key(x)] ??= []).push(x)
  return out
}
