// New-device pipeline (PROJECT_SCOPE §5): extracted rows -> convention detection -> canonical points ->
// cross-checks. The AI only extracts rows as written; every decision here is deterministic and tested.
import { is32, roundTrip, type DType, type Table } from './address'
import { detect, toPoint, type Decision, type NumberStyle } from './conventions'
import type { Issue, LibPoint, WordOrder } from './types'

export interface RawRow {
  name: string; address: string; table_hint?: string | null; function_code?: string | null
  data_type?: string | null; registers?: number | string | null; scale?: string | null; units?: string | null
  access?: string | null; notes?: string | null; section?: string | null; bit?: string | number | null; confidence?: number | null
}
export interface DocEvidence { addressing_statements?: string[]; example_frames?: string[]; word_order_statement?: string | null; manufacturer?: string; model?: string }

export type DT = DType | 'string' | 'int64' | 'uint64' | 'float64'

export function mapDtype(text: string | null | undefined, regs?: number | string | null, table?: Table | null): DT {
  const t = (text ?? '').toLowerCase().replace(/\s+/g, '')
  const r = Number(regs) || 0
  if (table === 'coil') return 'coil'
  if (table === 'discrete_input') return 'discrete'
  if (/str|ascii|char|text/.test(t)) return 'string'
  if (/float64|double|real64|lreal|ieee754-?64/.test(t)) return 'float64'
  if (/u(nsigned)?int64|uint64|u64|ulong64|ulint/.test(t)) return 'uint64'
  if (/int64|s64|i64|long64|\blint/.test(t) || (/int|long/.test(t) && r === 4)) return 'int64'
  if (/float|real|ieee|fp32|f32/.test(t)) return 'float32'
  if (/u(nsigned)?int32|uint32|u32|udint|dword|ulong|unsigned32|unsignedlong/.test(t)) return 'uint32'
  if (/int32|s32|i32|dint|sint32|signed32|long/.test(t)) return 'int32'
  if (/^bit|bool|binary|flag|^b\d/.test(t)) return 'bit'
  if (/u(nsigned)?int16|uint16|u16|uint|unsigned|word|^u$/.test(t)) return r === 2 ? 'uint32' : 'uint16'
  if (/int16|s16|i16|sint|signed|int|^s$/.test(t)) return r === 2 ? 'int32' : 'int16'
  if (r === 2) return 'uint32'
  return 'uint16'
}

export function tableFor(row: RawRow, dt: DT): { table: Table | null; why: string } {
  const fc = String(row.function_code ?? '').replace(/^0x/i, '').replace(/^0+/, '')
  const fcs = fc.split(/[^\d]+/).filter(Boolean)
  if (fcs.includes('1') || fcs.includes('5') || fcs.includes('15')) return { table: 'coil', why: `function code ${fc}` }
  if (fcs.includes('2')) return { table: 'discrete_input', why: 'function code 02' }
  if (fcs.includes('4') && !fcs.includes('3')) return { table: 'input_register', why: 'function code 04' }
  if (fcs.includes('3') || fcs.includes('6') || fcs.includes('16')) return { table: 'holding_register', why: `function code ${fc}` }
  const h = (row.table_hint ?? '').toLowerCase()
  if (/coil/.test(h)) return { table: 'coil', why: 'section: coils' }
  if (/discrete|digital input|\binput status/.test(h)) return { table: 'discrete_input', why: 'section: discrete inputs' }
  if (/input reg/.test(h)) return { table: 'input_register', why: 'section: input registers' }
  if (/holding/.test(h)) return { table: 'holding_register', why: 'section: holding registers' }
  const a = row.address.trim()
  const px = /^([134])x\s*\d/i.exec(a)
  if (px) return { table: px[1] === '1' ? 'discrete_input' : px[1] === '3' ? 'input_register' : 'holding_register', why: `prefix ${px[1]}x` }
  if (/^[34]\d{4,5}$/.test(a)) return { table: a[0] === '3' ? 'input_register' : 'holding_register', why: `Modicon prefix ${a[0]}x` }
  if (/^1\d{4}$/.test(a)) return { table: 'discrete_input', why: 'Modicon prefix 1x' }
  if (/^[Pp]?\d{1,3}[.-]\d{1,3}$/.test(a)) return { table: 'holding_register', why: 'drive parameters are holding registers' }
  if (dt === 'coil') return { table: 'coil', why: 'type' }
  if (dt === 'discrete') return { table: 'discrete_input', why: 'type' }
  const acc = (row.access ?? '').toUpperCase()
  if (/W/.test(acc)) return { table: 'holding_register', why: 'writable, so holding register' }
  return { table: null, why: 'no function code or table stated' }
}

const ACCESS = (a: string | null | undefined, t: Table): LibPoint['access'] => {
  const s = (a ?? '').toUpperCase().replace(/\s/g, '')
  if (/^(R\/?W|RW|READ\/?WRITE)$/.test(s)) return 'RW'
  if (/^(W|WO|WRITE)$/.test(s)) return 'W'
  if (/^(R|RO|READ)$/.test(s)) return 'R'
  return t === 'holding_register' || t === 'coil' ? 'RW' : 'R'
}

export function scaleToMult(scale: string | null | undefined): string {
  const s = (scale ?? '').trim().toLowerCase()
  if (!s) return ''
  let m = /^(?:x|\*|×)?\s*(\d*\.?\d+(?:e-?\d+)?)$/.exec(s)
  if (m) return m[1]
  m = /^(?:\/|÷|divide by|div)\s*(\d+(?:\.\d+)?)$/.exec(s)
  if (m) return String(+(1 / parseFloat(m[1])).toPrecision(6))
  m = /^1\s*\/\s*(\d+)$/.exec(s)
  if (m) return String(+(1 / parseFloat(m[1])).toPrecision(6))
  m = /^(?:scale|resolution)?\s*0?\.(\d+)/.exec(s)
  if (m) return `0.${m[1]}`
  return s
}

const HIGH = /(reverse[^=.;]{0,45}=\s*'?yes|high word first|high[- ]order (?:word|register) first|msw first|most significant (?:word|register) first|msw at lower|hi register first|big[- ]endian|abcd|msr first)/i
const LOW = /(reverse[^=.;]{0,45}=\s*'?no\b|low word first|lsw first|lsw at lower|least[- ]significant (?:word|16 bits)[^.]{0,40}(?:first|lower)|float reverse word|low-order word first|cdab|little[- ]endian)/i
export function wordOrderFrom(text: string | null | undefined): WordOrder {
  const t = text ?? ''
  const h = HIGH.exec(t), l = LOW.exec(t)
  if (h && !l) return 'high_first'
  if (l && !h) return 'low_first'
  if (h && l) return h.index < l.index ? 'high_first' : 'low_first'
  return 'unknown'
}

/** Strip spaces and 'Nx' table prefixes ("4x 0510" -> "0510"); keep 0x hex. */
export const cleanAddr = (a: string) => a.replace(/\s+/g, '').replace(/^[1-4]x(?=\d)/i, '')

export interface TableDecision { table: Table; decision: Decision; samples: string[] }
export interface PipelineResult { points: LibPoint[]; decisions: TableDecision[]; word_order: WordOrder; rejected: { row: RawRow; reason: string }[] }

/** Run the deterministic part of the pipeline. `styleOverride` applies the technician's answer per table. */
export function runPipeline(rows: RawRow[], ev: DocEvidence, styleOverride: Partial<Record<Table, NumberStyle>> = {},
  opts: { transport?: 'rtu' | 'tcp'; fromAI?: boolean } = {}): PipelineResult {
  const statements = [...(ev.addressing_statements ?? []), ...(ev.example_frames ?? [])].join('\n')
  const prepared = rows.filter(r => r && (r.name ?? '').trim() && String(r.address ?? '').trim()).map(r => {
    const raw = { ...r, address: String(r.address).trim(), name: String(r.name).trim() }
    const dt0 = mapDtype(raw.data_type, raw.registers)
    const t = tableFor(raw, dt0)
    return { raw, dt0, t }
  })
  const rejected: PipelineResult['rejected'] = []
  const byTable: Partial<Record<Table, string[]>> = {}
  for (const p of prepared) if (p.t.table) (byTable[p.t.table] ??= []).push(cleanAddr(p.raw.address))
  const decisions: TableDecision[] = []
  for (const [table, samples] of Object.entries(byTable) as [Table, string[]][]) {
    const dec = detect(samples.slice(0, 60), { statements, vendor: ev.manufacturer ?? '' })
    if (styleOverride[table]) decisions.push({ table, samples, decision: { style: styleOverride[table]!, confidence: 'high', reasons: ['confirmed by technician'] } })
    else decisions.push({ table, samples, decision: dec })
  }
  const styleOf = (t: Table) => decisions.find(d => d.table === t)!.decision
  const points: LibPoint[] = []
  let k = 0
  for (const { raw, dt0, t } of prepared) {
    const issues: Issue[] = []
    if (!t.table) { rejected.push({ row: raw, reason: 'Register type unknown (no function code, prefix or section)' }); continue }
    let dt = mapDtype(raw.data_type, raw.registers, t.table)
    if (dt === 'string') { rejected.push({ row: raw, reason: 'String/ASCII data: ALC cannot read it (V26)' }); continue }
    const dec = styleOf(t.table)
    let bit: number | null = null
    if (dt === 'bit' && t.table.endsWith('register')) {
      const b = Number(raw.bit ?? /bit\s*(\d{1,2})/i.exec(`${raw.address} ${raw.name} ${raw.notes ?? ''}`)?.[1])
      if (!(b >= 0 && b <= 15)) { rejected.push({ row: raw, reason: 'Bit number not stated' }); continue }
      bit = b
    }
    if (dt === 'bit' && !t.table.endsWith('register')) dt = t.table === 'coil' ? 'coil' : 'discrete'
    let rollover = false
    if (dt === 'int64' || dt === 'uint64' || dt === 'float64') {
      if (dt === 'float64') { rejected.push({ row: raw, reason: '64-bit float: ALC cannot read it (V26). Look for a 32-bit float copy.' }); continue }
      issues.push({ sev: 'info', rule: 'V27', msg: '64-bit counter: reading the low 32 bits only (at +2 when high word first). Rolls over at 4.29e9.' })
      dt = 'uint32'; rollover = true
    }
    let point
    try {
      const addr = cleanAddr(raw.address)
      point = toPoint(addr, dec.style, dt as DType, t.table, bit)
      if (point.table !== t.table && dec.style !== 'modicon' && dec.style !== 'modicon_wire') point = { ...point, table: t.table }
      if (rollover && /high|big/i.test(ev.word_order_statement ?? '')) point = { ...point, offset: point.offset + 2 }
      roundTrip(point, 1)
    } catch (e) {
      rejected.push({ row: raw, reason: `Address '${raw.address}' could not be converted with ${dec.style}: ${(e as Error).message}` }); continue
    }
    if (dec.confidence !== 'high') issues.push({ sev: 'warning', rule: 'V32', msg: `Numbering assumed (${dec.reasons.join('; ')}): confirm with a probe point` })
    if ((raw.confidence ?? 1) < 0.7) issues.push({ sev: 'warning', rule: 'AI', msg: 'Low extraction confidence: check against the document' })
    points.push({
      id: `p${++k}`, name: raw.name.slice(0, 80), section: raw.section ?? null, table: point.table, offset: point.offset, dtype: point.dtype, bit: point.bit,
      transport: opts.transport ?? 'rtu', fixed_unit: null, access: ACCESS(raw.access, point.table), mult: scaleToMult(raw.scale), units: raw.units ?? '',
      notes: [`Document: ${raw.address}${raw.function_code ? ` (FC ${raw.function_code})` : ''}`, raw.notes].filter(Boolean).join('. '), logic: '',
      confidence: dec.confidence === 'high' ? (opts.fromAI ? 'ai_extracted' : 'vendor_doc') : 'confirm_offset', status: 'draft', issues, blocked: false, evidence: [],
    })
  }
  // cross-checks: duplicates and 32-bit overlaps (V01, V17)
  const seen = new Map<string, LibPoint>()
  for (const p of points) {
    const key = `${p.table}|${p.offset}|${p.dtype}|${p.bit}`
    if (seen.has(key)) p.issues.push({ sev: 'warning', rule: 'V01', msg: `Same register and type as ${seen.get(key)!.name}` })
    else seen.set(key, p)
  }
  for (const a of points) if (is32(a.dtype)) for (const b of points)
    if (b !== a && b.table === a.table && b.offset === a.offset + 1) { a.issues.push({ sev: 'error', rule: 'V17', msg: `32-bit value overlaps ${b.name}` }); a.blocked = true }
  const wo = points.some(p => is32(p.dtype)) ? wordOrderFrom(ev.word_order_statement) : 'n/a'
  return { points, decisions, word_order: wo, rejected }
}

export const EXTRACTION_PROMPT = `You are reading a Modbus register map from a device manual or spreadsheet for a BMS technician.
Copy every Modbus point (register, coil or discrete input) EXACTLY as written. Do not convert, renumber or "fix" any address.
Reply with only JSON, shape:
{"manufacturer": string, "model": string,
 "addressing_statements": [quotes from the document about how addresses are numbered, e.g. "Addresses start at 0", "register 40001 = address 0"],
 "example_frames": [any worked example request frames, quoted, e.g. "Read 30107: start address 0x006B"],
 "word_order_statement": string|null (quote about 32-bit word/byte order),
 "rows": [{"name": string, "address": string (exactly as printed, e.g. "40001", "0x0010", "3060", "01.06", "D001"),
   "function_code": string|null, "table_hint": string|null (the section heading, e.g. "Input registers"),
   "data_type": string|null (as printed: "UINT16", "Float32", "INT64", "String"), "registers": number|null,
   "bit": number|null (for a bit within a register), "scale": string|null (e.g. "x0.1", "/10"), "units": string|null,
   "access": "R"|"W"|"RW"|null, "notes": string|null (enumerations, short), "section": string|null, "confidence": number 0-1}]}
Skip rows that are not points (headings, blank, reserved). Keep notes under 120 characters.`
