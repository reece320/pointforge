import { useState } from 'react'
import { useData } from '../../data'
import { diagnose, type Hypothesis } from '../../engine/diagnose'
import { generate, setupChecklist } from '../../engine/schedule'
import type { GeneratedPoint, Instance, Program } from '../../engine/types'
import { scheduleXlsx } from '../../export'
import { nowIso, saveFile, today, uid } from '../../platform'
import { StatusBadge, toast } from '../../ui/kit'
import type { JobCtx } from '../JobPage'

type Gen = ReturnType<typeof generate>

export default function Commission({ job, update, gen }: JobCtx & { gen: Gen }) {
  const d = useData()
  const setInst = (id: string, fn: (i: Instance) => Instance) => update(j => ({ ...j, instances: j.instances.map(i => i.id === id ? fn(i) : i) }))
  const verifiedCount = job.instances.reduce((n, i) => n + Object.values(i.verified ?? {}).filter(v => v.result === 'ok').length, 0)
  const total = gen.programs.reduce((n, p) => n + p.points.filter(g => g.point_id).length, 0)

  const closeOut = async () => {
    const r = await saveFile(`${(job.site || 'job').replace(/[^\w -]+/g, '')} as-built ${today()}.xlsx`, scheduleXlsx(job.site, gen.programs.map(p => ({
      ...p, points: p.points.map(g => { const v = job.instances.find(i => i.id === p.instance_id)?.verified[g.point_id ?? '']; return v ? { ...g, status: v.result === 'ok' ? 'field_verified' as const : g.status, logic: `${g.logic}${v ? ` [site: ${v.result === 'ok' ? 'verified' : 'WRONG'} ${v.observed}]` : ''}` } : g })
    })), setupChecklist(job, d.library)))
    if (r === 'saved') { update(j => ({ ...j, stage: 'closed' })); toast('As-built saved; job closed') }
  }

  return <div className="stack">
    <div className="panel">
      <h2>Check values in WebCTRL</h2>
      <p className="small" style={{ maxWidth: 820 }}>Start with each device's <b>probe points</b>: values you can predict (mains frequency, voltage) or read on the device display. If a probe reads right, the register numbering and word order are right for the whole device. If it reads wrong, enter what you see and the app works out why.</p>
      <div className="row"><span className="b fv">{verifiedCount} verified</span><span className="small mut">of {total} points</span>
        <span className="spacer" style={{ flex: 1 }} /><button className="btn" onClick={closeOut}>Save as-built and close out</button></div>
    </div>
    {gen.programs.map(p => {
      const inst = job.instances.find(i => i.id === p.instance_id)!
      return <ProgramCommission key={p.instance_id} prog={p} inst={inst} site={job.site}
        onVerify={async (g, observed, ok) => {
          setInst(inst.id, i => ({ ...i, verified: { ...i.verified, [g.point_id!]: { observed, result: ok ? 'ok' : 'wrong', at: nowIso() } } }))
          if (ok) await d.recordVerification(p.device_id, g.point_id!, observed, job.site || 'site')
        }}
        onShift={(delta, why) => setInst(inst.id, i => ({ ...i, offset_shift: i.offset_shift + delta, entered: {}, findings: [...i.findings, `${new Date().toLocaleString()}: shifted registers ${delta > 0 ? '+' : ''}${delta} (${why})`] }))}
        onWordOrder={why => {
          const dev = d.library[inst.device_id]
          const now = dev?.word_order.value === 'low_first' ? 'high_first' : 'low_first'
          update(j => ({ ...j, controllers: j.controllers.map(c => ({ ...c, ports: c.ports.map(pt => pt.id === inst.port_id ? { ...pt, word_order_setting: now } : pt) })),
            instances: j.instances.map(i => i.id === inst.id ? { ...i, findings: [...i.findings, `${new Date().toLocaleString()}: 32-bit word order on site is ${now.replace('_', ' ')} (${why})`] } : i) }))
          if (dev) d.saveChange({ id: uid(), device_id: dev.id, point_id: null, device_name: dev.name, point_name: '(word order)', text: `Word order on site is ${now.replace('_', ' ')}, library says ${dev.word_order.value}.`, evidence: `${job.site}: ${why}`, created_at: nowIso(), state: 'open' })
          toast(`Port set to ${now.replace('_', ' ')}. Change the driver setting in WebCTRL.`)
        }} />
    })}
  </div>
}

function ProgramCommission({ prog, inst, site, onVerify, onShift, onWordOrder }: {
  prog: Program; inst: Instance; site: string
  onVerify(g: GeneratedPoint, observed: string, ok: boolean): void; onShift(delta: number, why: string): void; onWordOrder(why: string): void
}) {
  const [diag, setDiag] = useState<GeneratedPoint | null>(null)
  const [showAll, setShowAll] = useState(false)
  const probeIds = new Set(prog.probes.map(p => p.point_id))
  const points = prog.points.filter(g => g.point_id && (showAll || probeIds.has(g.point_id)))
  void site
  return <div className="panel">
    <div className="row between"><div><h3 style={{ margin: 0 }}>{prog.display}</h3><div className="tiny mut">{prog.device} · {prog.controller} / {prog.port}</div></div>
      <button className="btn sm" onClick={() => setShowAll(s => !s)}>{showAll ? 'Probe points only' : `All ${prog.points.filter(g => g.point_id).length} points`}</button></div>
    {inst.findings.length > 0 && <ul className="tiny mut" style={{ paddingLeft: 18 }}>{inst.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>}
    <div className="scroll"><table className="stack" style={{ marginTop: 8 }}><thead><tr><th>Point</th><th>Address</th><th>Expect</th><th>Result</th><th></th></tr></thead>
      <tbody>{points.map(g => {
        const probe = prog.probes.find(p => p.point_id === g.point_id)
        const v = inst.verified[g.point_id!]
        return <tr key={g.ref}>
          <td><b>{g.display}</b>{probe && <div><span className="b solid">Probe</span> <span className="tiny">{probe.kind}</span></div>}</td>
          <td className="addr-inline">{g.address}</td>
          <td className="small">{probe?.expected ? `${probe.expected[0]}–${probe.expected[1]} ${probe.units}` : 'As device display'}{g.logic && <div className="tiny mut">{g.logic}</div>}</td>
          <td>{v ? <span className={`b ${v.result === 'ok' ? 'fv' : 'err'}`}>{v.result === 'ok' ? 'Verified' : 'Wrong'} {v.observed}</span> : <StatusBadge s={g.status} />}</td>
          <td><div className="row" style={{ flexWrap: 'nowrap' }}>
            <button className="btn sm" onClick={() => onVerify(g, 'checked', true)}>Reads right</button>
            <button className="btn sm ghost" onClick={() => setDiag(g)}>Looks wrong?</button></div></td>
        </tr>
      })}</tbody></table></div>
    {diag && <Diagnose g={diag} prog={prog} onClose={() => setDiag(null)} onVerify={onVerify} onShift={onShift} onWordOrder={onWordOrder} />}
  </div>
}

function Diagnose({ g, prog, onClose, onVerify, onShift, onWordOrder }: {
  g: GeneratedPoint; prog: Program; onClose(): void
  onVerify(g: GeneratedPoint, observed: string, ok: boolean): void; onShift(delta: number, why: string): void; onWordOrder(why: string): void
}) {
  const probe = prog.probes.find(p => p.point_id === g.point_id)
  const [obs, setObs] = useState('')
  const [exp, setExp] = useState(probe?.expected ? String((probe.expected[0] + probe.expected[1]) / 2) : '')
  const [err, setErr] = useState('')
  const [hs, setHs] = useState<Hypothesis[] | null>(null)
  const mult = (() => { const m = parseFloat(g.logic.match(/Multiply by ([\d.]+)/)?.[1] ?? ''); const dv = parseFloat(g.logic.match(/Divide by ([\d.]+)/)?.[1] ?? ''); return m || (dv ? 1 / dv : null) })()
  const run = () => {
    const o = obs.trim() === '' ? null : Number(obs.replace(/,/g, ''))
    const e = exp.trim() === '' ? null : Number(exp.replace(/,/g, ''))
    const neighbours: Record<string, number> = {}
    for (const p of prog.probes) if (p.point_id !== g.point_id && p.expected) neighbours[p.kind] = (p.expected[0] + p.expected[1]) / 2
    Object.assign(neighbours, { 'Phase voltage (typical)': 235, 'Line voltage (typical)': 410, 'Mains frequency (typical)': 50 })
    if (probe?.expected) for (const k of Object.keys(neighbours)) if (k.toLowerCase().startsWith(probe.kind.toLowerCase())) delete neighbours[k]
    setHs(diagnose(o, e, g.dtype ?? 'uint16', { errorText: err, neighbours, mult }))
  }
  return <div className="panel" style={{ marginTop: 12, background: 'var(--soft)' }}>
    <div className="row between"><h3 style={{ margin: 0 }}>Why is {g.display} wrong?</h3><button className="btn sm ghost" onClick={onClose}>Close</button></div>
    <p className="tiny mut"><span className="addr-inline">{g.address}</span> · {g.dtype} {g.logic && `· ${g.logic}`}</p>
    <div className="grid3">
      <label className="f">Value WebCTRL shows (raw, before logic)<input type="text" inputMode="decimal" value={obs} onChange={e => setObs(e.target.value)} placeholder="e.g. 770048000" /></label>
      <label className="f">Value on the device display<input type="text" inputMode="decimal" value={exp} onChange={e => setExp(e.target.value)} placeholder="e.g. 11750" /></label>
      <label className="f">Error text, if any<input type="text" value={err} onChange={e => setErr(e.target.value)} placeholder="e.g. exception 2" /></label>
    </div>
    <div className="row" style={{ marginTop: 10 }}><button className="btn dark" onClick={run}>Diagnose</button></div>
    {hs && <div style={{ marginTop: 12 }}>{hs.slice(0, 3).map((h, i) => <div key={i} className="issue" style={{ display: 'block' }}>
      <div><span className={`b ${i === 0 ? 'solid' : 'dr'}`}>{Math.round(h.score * 100)}%</span> <b>{h.cause}</b>{h.device_wide && <span className="tiny mut"> · affects the whole device</span>}</div>
      <div className="small">{h.explanation}</div><div className="small"><b>Fix:</b> {h.fix}</div>
      <div className="row" style={{ marginTop: 6 }}>
        {h.action?.type === 'verify' && <button className="btn sm primary" onClick={() => { onVerify(g, obs, true); onClose() }}>Mark verified</button>}
        {h.action?.type === 'offset' && <><button className="btn sm" onClick={() => { onShift(-1, `${g.display}: ${h.explanation}`); onClose() }}>Shift whole device −1 register</button>
          <button className="btn sm" onClick={() => { onShift(1, `${g.display}: ${h.explanation}`); onClose() }}>Shift +1</button></>}
        {h.action?.type === 'word_order' && <button className="btn sm" onClick={() => { onWordOrder(h.explanation); onClose() }}>Record: swap word order for this port</button>}
        {i === 0 && h.action?.type !== 'verify' && <button className="btn sm ghost" onClick={() => { onVerify(g, obs, false); onClose() }}>Mark wrong for now</button>}
      </div></div>)}
      <p className="tiny mut">Shifting re-generates every register address of this device: re-type the changed addresses (Enter in EIKON step shows them).</p></div>}
  </div>
}
