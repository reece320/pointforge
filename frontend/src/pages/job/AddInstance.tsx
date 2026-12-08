import { useMemo, useState } from 'react'
import { is32 } from '../../engine/address'
import { programDisplay, programRef } from '../../engine/naming'
import { templateFor, applyTemplate } from '../../engine/schedule'
import type { Instance, Job, LibDevice, Port } from '../../engine/types'
import { uid } from '../../platform'
import { useData } from '../../data'

const TYPE_BY_CAT: [RegExp, string][] = [[/vsd|inverter/i, 'VSD'], [/electrical meter|energy meter/i, 'EM'], [/thermal energy/i, 'TEM'], [/flow meter/i, 'FM'],
  [/ec fan/i, 'ECF'], [/chiller/i, 'CH'], [/boiler/i, 'BLR'], [/pump/i, 'PMP'], [/ahu/i, 'AHU'], [/ups/i, 'UPS'], [/gas/i, 'GD'], [/valve/i, 'EV'], [/humidifier/i, 'HUM'], [/generator/i, 'GEN'], [/io module/i, 'IO']]
export const typeFor = (cat: string) => TYPE_BY_CAT.find(([rx]) => rx.test(cat))?.[1] ?? (cat.match(/\b[a-z]/gi) ?? ['DEV']).join('').toUpperCase().slice(0, 4)

/** Word-order / transport conflicts if `dev` joins `port` (instant port check, V28). */
export function portCheck(job: Job, port: Port | undefined, dev: LibDevice, library: Record<string, LibDevice>, ignore?: string): string[] {
  if (!port) return ['Choose a port']
  const out: string[] = []
  const wants = dev.points.some(p => p.transport === 'tcp') && !dev.points.some(p => p.transport === 'rtu')
  if (wants && port.kind === 'rtu') out.push(`${dev.name} is documented as Modbus TCP; this is a serial port. Use a TCP port, or a gateway's serial side.`)
  const wo = dev.word_order.value
  if ((wo === 'high_first' || wo === 'low_first') && dev.points.some(p => is32(p.dtype))) {
    for (const i of job.instances) {
      if (i.port_id !== port.id || i.id === ignore) continue
      const o = library[i.device_id]
      const ow = o?.word_order.value
      if (o && (ow === 'high_first' || ow === 'low_first') && ow !== wo && o.points.some(p => is32(p.dtype)))
        out.push(`Word order clash: ${dev.name} is ${wo.replace('_', ' ')} but ${i.tag.toUpperCase()} ${i.n} (${o.name}) is ${ow.replace('_', ' ')}. The 'Reverse FLOAT/32 bit Integer' setting is driver-wide: put this device on its own port or gateway.`)
    }
    if (port.word_order_setting !== 'unset' && port.word_order_setting !== wo)
      out.push(`${port.name} is set ${port.word_order_setting.replace('_', ' ')}; ${dev.name} needs ${wo.replace('_', ' ')}.`)
  }
  return out
}

export default function AddInstance({ job, device, onDone }: { job: Job; device: LibDevice; onDone(j: Job): void }) {
  const { library } = useData()
  const ports = job.controllers.flatMap(c => c.ports.map(p => ({ c, p })))
  const isTcp = device.points.some(p => p.transport === 'tcp') && !device.points.some(p => p.transport === 'rtu')
  const firstPort = (ports.find(x => (x.p.kind === 'tcp') === isTcp) ?? ports[0])
  const [portId, setPortId] = useState(firstPort?.p.id ?? '')
  const [tag, setTag] = useState('')
  const [type, setType] = useState(typeFor(device.category))
  const [count, setCount] = useState(1)
  const existingSameTag = job.instances.filter(i => i.tag.toLowerCase() === tag.toLowerCase() && i.type.toLowerCase() === type.toLowerCase())
  const [startN, setStartN] = useState<number | ''>('')
  const port = ports.find(x => x.p.id === portId)?.p
  const usedUnits = new Set(job.instances.filter(i => i.port_id === portId).map(i => i.unit))
  const suggestUnit = (() => { if (port?.kind === 'tcp') return device.default_tcp_unit ?? 255; let u = 1; while (usedUnits.has(u)) u++; return u })()
  const [unit, setUnit] = useState<number | ''>('')
  const [ips, setIps] = useState('')
  const tpl = templateFor(device)
  const tplRes = useMemo(() => tpl ? applyTemplate(device, tpl) : null, [device, tpl])
  const [useTpl, setUseTpl] = useState(!!tplRes && tplRes.choices.length >= 6)
  const conflicts = portCheck(job, port, device, library)
  const n0 = startN === '' ? (Math.max(0, ...existingSameTag.map(i => i.n)) + 1) : startN
  const u0 = unit === '' ? suggestUnit : unit
  const ipList = ips.split(/[\s,;]+/).filter(Boolean)
  const tagOk = /^[A-Za-z][A-Za-z0-9 _-]*$/.test(tag.trim())

  const add = () => {
    if (!port) return
    const choices = useTpl && tplRes ? tplRes.choices : device.points.filter(p => !p.blocked).map(p => ({ point_id: p.id }))
    const insts: Instance[] = []
    for (let k = 0; k < count; k++) {
      const ctrl = job.controllers.find(c => c.ports.some(p => p.id === portId))!
      insts.push({ id: uid(), device_id: device.id, controller_id: ctrl.id, port_id: portId, tag: tag.trim(), n: n0 + k, type: type.trim(),
        unit: port.kind === 'tcp' ? u0 : u0 + k, ip: port.kind === 'tcp' ? (ipList[k] ?? null) : null,
        points: choices.map(c => ({ ...c })), offset_shift: 0, verified: {}, entered: {}, findings: [] })
    }
    onDone({ ...job, instances: [...job.instances, ...insts], updated_at: new Date().toISOString() })
  }

  return <div className="stack">
    <div className="grid3">
      <label className="f">Equipment tag<input type="text" value={tag} placeholder="CHWP" onChange={e => setTag(e.target.value)} /></label>
      <label className="f">Program type<input type="text" value={type} onChange={e => setType(e.target.value)} /></label>
      <label className="f">How many<input type="number" min={1} max={50} value={count} onChange={e => setCount(Math.max(1, Math.min(50, +e.target.value || 1)))} /></label>
    </div>
    <div className="grid3">
      <label className="f">Controller port<select value={portId} onChange={e => setPortId(e.target.value)}>
        {ports.map(({ c, p }) => <option key={p.id} value={p.id}>{c.name} / {p.name} ({p.kind === 'tcp' ? 'TCP' : 'RS-485'})</option>)}</select></label>
      <label className="f">{port?.kind === 'tcp' ? 'Unit ID (255 = the device itself)' : `First unit ID${count > 1 ? ' (counts up)' : ''}`}
        <input type="number" min={port?.kind === 'tcp' ? 0 : 1} max={port?.kind === 'tcp' ? 255 : 247} value={unit} placeholder={String(suggestUnit)} onChange={e => setUnit(e.target.value === '' ? '' : +e.target.value)} /></label>
      <label className="f">First number<input type="number" min={1} value={startN} placeholder={String(n0)} onChange={e => setStartN(e.target.value === '' ? '' : +e.target.value)} /></label>
    </div>
    {port?.kind === 'tcp' && <label className="f">IP address{count > 1 ? 'es (one per device, in order)' : ''} or IP Index number<input type="text" value={ips} placeholder="10.1.20.31" onChange={e => setIps(e.target.value)} /></label>}
    {tplRes && <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={useTpl} onChange={e => setUseTpl(e.target.checked)} />
      Use the company {tpl!.name} ({tplRes.choices.length} found{tplRes.missing.length ? `; not in this profile: ${tplRes.missing.join(', ')}` : ''}). Otherwise all {device.points.filter(p => !p.blocked).length} usable points are added; untick in the Devices step.</label>}
    {conflicts.map((c, i) => <div key={i} className="issue"><span className="b err">Port</span><span>{c}</span></div>)}
    {tag.trim() && <p className="small mut">Creates {Array.from({ length: Math.min(count, 4) }, (_, k) => `${programDisplay(tag, n0 + k, type)} (#${programRef(tag, n0 + k, type)}, unit ${port?.kind === 'tcp' ? u0 : u0 + k})`).join(', ')}{count > 4 ? '…' : ''}</p>}
    <div className="row"><button className="btn primary" disabled={!tagOk || !type.trim() || !port} onClick={add}>Add {count > 1 ? `${count} devices` : 'device'}</button>
      {!tagOk && tag && <span className="small" style={{ color: 'var(--brick-ink)' }}>Tag must start with a letter.</span>}</div>
  </div>
}
