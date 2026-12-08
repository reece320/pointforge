// Job -> EIKON points schedule (port of backend/pointforge/domain/schedule.py)
import { AddressError, is32, isAnalog, isWritable, roundTrip, type CanonicalPoint } from './address'
import { ALC, SPARES, TEMPLATES, type TemplateCfg } from './config'
import { displayName, programDisplay, programRef, refName, refProblems, unique } from './naming'
import type { GeneratedPoint, Instance, Issue, Job, LibDevice, LibPoint, PointChoice, Probe, Program } from './types'

const WRITE_WORDS = /(setpoint|set point|\bsp\b|command|\bcmd\b|control|enable|start|stop|reset|demand|reference|\bref\b|override|speed ref|write|set value|on\/off|run request)/i

export function defaultDirection(p: LibPoint): 'in' | 'out' {
  if (!isWritable(p.table) || p.access === 'R') return 'in'
  if (p.access === 'W') return 'out'
  return WRITE_WORDS.test(p.name) ? 'out' : 'in'
}

export const microblock = (p: LibPoint, dir: 'in' | 'out') => (isAnalog(p.dtype) ? 'AN' : 'BN') + (dir === 'out' ? 'O' : 'I')

export function logicNote(p: LibPoint): string {
  const parts: string[] = []
  const m = (p.mult ?? '').trim()
  if (m && m !== '1' && m !== '1.0') {
    const f = parseFloat(m)
    if (!Number.isNaN(f) && /^[\d.eE+-]+$/.test(m)) {
      const inv = 1 / f
      parts.push(f < 1 && Math.abs(inv - Math.round(inv)) < 1e-9 ? `Divide by ${+inv.toPrecision(12)}` : `Multiply by ${m}`)
    } else parts.push(`Scale: ${m}`)
  }
  if (p.units) parts.push(`-> ${p.units}`)
  if (p.logic) parts.push(p.logic)
  if (p.issues.some(i => i.rule === 'V27')) parts.push('Counter rollover: handle wrap in logic')
  return parts.join(' ')
}

const PROBE_RULES: [RegExp, string, [number, number], string][] = [
  [/\bfreq/i, 'Mains frequency', [49.5, 50.5], 'Hz'],
  [/(voltage|volts|\bv\b).*(l-?n|a-?n|ph(ase)?|l1(?!-)|\ba\b)|v ?l1-?n|v ?an\b/i, 'Phase voltage', [215, 255], 'V'],
  [/(voltage|volts).*(l-?l|a-?b|l1-?l2)|v ?l1-?l2|v ?ab\b/i, 'Line voltage', [380, 430], 'V'],
]

const DRIVE_RX = /vsd|vfd|drive|inverter|soft ?start/i
const SUPPLY_RX = /mains|supply|input|line side|grid|network|incoming/i
const KEYPAD_RX = /freq|speed|rpm/i
export const isDrive = (dev: { category: string; name: string }) => DRIVE_RX.test(`${dev.category ?? ''} ${dev.name ?? ''}`)

/** On a drive, frequency and voltage follow the motor: only supply-side points are predictable. */
export function chooseProbes(dev: { category: string; name: string }, selected: LibPoint[]): Probe[] {
  const analog = selected.filter(p => isAnalog(p.dtype))
  const pool = analog.length ? analog : selected
  const drive = isDrive(dev)
  const has32 = pool.some(p => is32(p.dtype))
  const out: Probe[] = []
  for (const [rx, kind, rng, units] of PROBE_RULES) {
    const c = pool.filter(p => rx.test(p.name) && (!drive || SUPPLY_RX.test(p.name)))
    if (has32) c.sort((a, b) => Number(!is32(a.dtype)) - Number(!is32(b.dtype)))
    if (c.length) out.push({ point_id: c[0].id, kind, expected: rng, units })
    if (out.length >= 2) break
  }
  if (!out.length && pool.length) {
    const readable = pool.filter(q => q.access !== 'W')
    const r = readable.length ? readable : pool
    const p = drive ? (r.find(q => KEYPAD_RX.test(q.name)) ?? r[0]) : r[0]
    out.push({ point_id: p.id, kind: drive ? 'Compare with the drive keypad' : 'Compare with the device display', expected: null, units: p.units })
  }
  return out
}

/** Template pre-selection: map company-standard roles to library points. */
export function templateFor(dev: LibDevice): TemplateCfg | null {
  return TEMPLATES.find(t => t.categories.some(c => dev.category.toLowerCase().includes(c.toLowerCase()))) ?? null
}

export function applyTemplate(dev: LibDevice, t: TemplateCfg): { choices: PointChoice[]; missing: string[] } {
  const used = new Set<string>()
  const choices: PointChoice[] = []
  const missing: string[] = []
  for (const role of t.roles) {
    const ok = (p: LibPoint) => !used.has(p.id) && !p.blocked && (role.dir === 'in' || isWritable(p.table))
    let hit = dev.points.find(p => ok(p) && p.name.toLowerCase() === role.display.toLowerCase())
    if (!hit) for (const kw of role.match) { hit = dev.points.find(p => ok(p) && p.name.toLowerCase().includes(kw)); if (hit) break }
    if (hit) { used.add(hit.id); choices.push({ point_id: hit.id, direction: role.dir, display: displayName(role.display, role.dir) }) }
    else missing.push(role.display)
  }
  return { choices, missing }
}

export function defaultChoices(dev: LibDevice): PointChoice[] {
  const t = templateFor(dev)
  if (t) {
    const { choices } = applyTemplate(dev, t)
    if (choices.length >= 6) return choices
  }
  return dev.points.filter(p => !p.blocked).map(p => ({ point_id: p.id }))
}

export function generate(job: Job, library: Record<string, LibDevice>): { programs: Program[]; issues: Issue[] } {
  const programs: Program[] = []
  const jobIssues: Issue[] = []
  const ports = new Map<string, [Job['controllers'][0], Job['controllers'][0]['ports'][0]]>()
  for (const c of job.controllers) for (const p of c.ports) ports.set(p.id, [c, p])
  const perCtrlPts: Record<string, number> = {}
  const perCtrlIps: Record<string, Set<string>> = {}
  const portOrders: Record<string, Record<string, string[]>> = {}

  for (const inst of job.instances) {
    const dev = library[inst.device_id]
    const cp = ports.get(inst.port_id)
    if (!dev) { jobIssues.push({ sev: 'error', rule: 'LIB', msg: `${inst.tag} ${inst.n}: device not in library` }); continue }
    if (!cp) { jobIssues.push({ sev: 'error', rule: 'PORT', msg: `${inst.tag} ${inst.n}: choose a controller port` }); continue }
    const [ctrl, port] = cp
    const pts = new Map(dev.points.map(p => [p.id, p]))
    const pRef = programRef(inst.tag, inst.n, inst.type)
    const pDisp = programDisplay(inst.tag, inst.n, inst.type)
    const location = [job.site, ...job.location, pDisp].filter(Boolean).join(' / ')
    const gen: GeneratedPoint[] = []
    const issues: Issue[] = []
    const selected = inst.points.map(c => pts.get(c.point_id)).filter((p): p is LibPoint => !!p)
    const unit = inst.unit !== null && inst.unit !== undefined ? String(inst.unit) : '{unit}'
    if (port.kind === 'tcp' && inst.ip) (perCtrlIps[ctrl.id] ??= new Set()).add(inst.ip)

    for (const c of inst.points) {
      const p = pts.get(c.point_id)
      if (!p) { issues.push({ sev: 'error', rule: 'LIB', msg: `point ${c.point_id} no longer in profile` }); continue }
      const dir = c.direction ?? defaultDirection(p)
      const off = p.offset + (p.table.endsWith('register') ? inst.offset_shift : 0)
      const point: CanonicalPoint = { table: p.table, offset: off, dtype: p.dtype, bit: p.bit }
      const pi: Issue[] = []
      const u = p.fixed_unit !== null && p.fixed_unit !== undefined && (inst.unit === null || inst.unit === undefined) ? String(p.fixed_unit) : unit
      let addr = ''
      try { addr = roundTrip(point, u, port.prefix, port.kind === 'tcp' ? (inst.ip || '{ip}') : null) }
      catch (e) { if (e instanceof AddressError) pi.push({ sev: 'error', rule: e.rule, msg: e.detail }); else throw e }
      if (addr.includes('{unit}') || addr.includes('{ip}'))
        pi.push({ sev: 'error', rule: 'V29', msg: 'Enter the unit ID' + (addr.includes('{ip}') ? ' and IP' : '') })
      if (dir === 'out' && !isWritable(p.table)) pi.push({ sev: 'error', rule: 'V16', msg: `${p.table.replace('_', ' ')} is read-only: use an input microblock` })
      if (dir === 'out' && p.access === 'R') pi.push({ sev: 'error', rule: 'V05', msg: 'Point is read-only in the device documentation' })
      if (p.dtype === 'bit' && dir === 'out') pi.push({ sev: 'warning', rule: 'BITW', msg: 'Writing one bit rewrites the whole register' })
      for (const li of p.issues) pi.push({ sev: p.blocked && li.sev === 'error' ? 'error' : li.sev, rule: li.rule, msg: li.msg })
      if ((p.confidence === 'confirm_offset' || p.confidence === 'inferred' || p.confidence === 'ai_extracted') && p.status !== 'field_verified' && !inst.verified[c.point_id])
        pi.push({ sev: 'warning', rule: 'V32', msg: 'Offset not yet confirmed on site: check the probe point' })
      if (inst.offset_shift && p.table.endsWith('register'))
        pi.push({ sev: 'info', rule: 'SHIFT', msg: `Register shifted ${inst.offset_shift > 0 ? '+' : ''}${inst.offset_shift} by site diagnosis` })
      gen.push({ point_id: p.id, microblock: microblock(p, dir), display: c.display || displayName(p.name, dir),
        ref: c.ref || refName(p.name, dir), address: addr, units: p.units, logic: logicNote(p), status: p.status, issues: pi, dtype: p.dtype, notes: p.notes })
    }
    for (const s of SPARES) for (let i = 1; i <= s.count; i++)
      gen.push({ point_id: null, microblock: s.microblock, display: s.display.replace('{i}', String(i)), ref: s.ref.replace('{i}', String(i)),
        address: 'bacnet://', units: '', logic: '', status: 'spare', issues: [] })

    unique(gen.map(g => g.ref)).forEach((r, i) => {
      const g = gen[i]
      if (r !== g.ref) { g.issues.push({ sev: 'info', rule: 'V04', msg: `Ref name made unique: ${r}` }); g.ref = r }
      for (const prob of refProblems(g.ref)) g.issues.push({ sev: 'error', rule: 'V25', msg: `Ref name ${prob}` })
    })

    const seen = new Map<string, string>()
    const spans: { t: string; a0: number; a1: number; g: GeneratedPoint }[] = []
    inst.points.forEach((c, i) => {
      const p = pts.get(c.point_id); const g = gen[i]
      if (!p || !g.address) return
      const off = p.offset + (p.table.endsWith('register') ? inst.offset_shift : 0)
      const key = `${p.table}|${off}|${p.dtype}|${p.bit}`
      if (seen.has(key)) g.issues.push({ sev: 'error', rule: 'V01', msg: `Same register and type as ${seen.get(key)}` })
      else seen.set(key, g.display)
      if (p.table.endsWith('register')) spans.push({ t: p.table, a0: off, a1: off + (is32(p.dtype) ? 2 : 1), g })
    })
    for (const a of spans) if (a.a1 - a.a0 === 2) for (const b of spans)
      if (b.t === a.t && b.a0 === a.a0 + 1 && b.g !== a.g) a.g.issues.push({ sev: 'error', rule: 'V17', msg: `32-bit value overlaps ${b.g.display} (register ${b.a0 + 1})` })

    const has32 = selected.some(p => is32(p.dtype))
    const wo = dev.word_order.value
    if (has32) {
      if (wo === 'unknown') issues.push({ sev: 'warning', rule: 'V07', msg: '32-bit word order unknown: check a 32-bit probe point' })
      else if (wo !== 'n/a') {
        ((portOrders[port.id] ??= {})[wo] ??= []).push(pDisp)
        if (port.word_order_setting !== 'unset' && port.word_order_setting !== wo)
          issues.push({ sev: 'error', rule: 'V28', msg: `Device is ${wo.replace('_', ' ')} but ${port.name} is set ${port.word_order_setting.replace('_', ' ')}` })
      }
    }
    if (selected.some(p => p.dtype === 'uint16' && /(kwh|energy|hours|count)/i.test(p.name)))
      issues.push({ sev: 'info', rule: 'V27', msg: '16-bit counter(s) roll over at 65535: handle in logic' })
    perCtrlPts[ctrl.id] = (perCtrlPts[ctrl.id] ?? 0) + selected.length
    programs.push({ instance_id: inst.id, ref: pRef, display: pDisp, location, device: dev.name, device_id: dev.id, points: gen, issues,
      probes: chooseProbes(dev, selected), controller: ctrl.name, port: port.name })
  }
  for (const [pid, orders] of Object.entries(portOrders)) {
    if (Object.keys(orders).length > 1) {
      const [ctrl, port] = ports.get(pid)!
      const desc = Object.entries(orders).map(([k, v]) => `${k.replace('_', ' ')}: ${v.join(', ')}`).join('; ')
      jobIssues.push({ sev: 'error', rule: 'V28', msg: `${ctrl.name} ${port.name} mixes 32-bit word orders (${desc}). The setting '${ALC.word_order.setting_name}' applies to the whole driver: move one group to another port or gateway.` })
    }
  }
  for (const [cid, n] of Object.entries(perCtrlPts)) if (n > ALC.limits.points_per_controller)
    jobIssues.push({ sev: 'error', rule: 'V24', msg: `${job.controllers.find(c => c.id === cid)?.name}: ${n} Modbus points (limit ${ALC.limits.points_per_controller})` })
  for (const [cid, ips] of Object.entries(perCtrlIps)) if (ips.size > ALC.limits.tcp_connections)
    jobIssues.push({ sev: 'error', rule: 'V19', msg: `${job.controllers.find(c => c.id === cid)?.name}: ${ips.size} TCP devices (limit ${ALC.limits.tcp_connections})` })
  return { programs, issues: jobIssues }
}

/** Driver/device setup checklist for pre-flight (§3.2 step 6). */
export function setupChecklist(job: Job, library: Record<string, LibDevice>): { title: string; items: string[] }[] {
  const out: { title: string; items: string[] }[] = []
  for (const c of job.controllers) for (const p of c.ports) {
    const insts = job.instances.filter(i => i.port_id === p.id)
    if (!insts.length) continue
    const orders = new Set(insts.map(i => library[i.device_id]?.word_order.value).filter(v => v === 'high_first' || v === 'low_first'))
    const items = [p.kind === 'tcp' ? 'Modbus TCP, port 502. Direct devices: unit ID 255 (or 0); serial devices behind a gateway: their RS-485 address.' :
      `Serial settings must match every device on this port${p.baud ? ` (${p.baud} baud${p.parity ? ', ' + p.parity : ''})` : ''}.`]
    if (orders.size === 1) {
      const o = [...orders][0]
      items.push(`32-bit word order: ${o === 'high_first' ? 'high word first' : 'low word first'}: set '${ALC.word_order.setting_name}' = ${o === 'high_first' ? 'Yes' : 'No'}.`)
    } else if (orders.size > 1) items.push('Mixed 32-bit word orders on this port: split devices (see V28).')
    out.push({ title: `${c.name} / ${p.name}`, items })
  }
  for (const inst of job.instances) {
    const d = library[inst.device_id]
    if (d?.setup.length) out.push({ title: `${inst.tag.toUpperCase()} ${inst.n}: ${d.name}`, items: d.setup })
  }
  return out
}
