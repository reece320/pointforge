// Vendor addressing conventions (TypeScript port of backend/pointforge/domain/conventions.py).
import type { CanonicalPoint, DType, Table } from './address'

export type NumberStyle = 'modicon' | 'modicon_wire' | 'register1' | 'offset0' | 'hex0' | 'abb_param16' | 'abb_param32' | 'danfoss_param'

export const STYLES: Record<NumberStyle, string> = {
  modicon: 'Modicon register (30001/40001 or 6-digit), used as written',
  modicon_wire: "Modicon-looking number, but the document's example shows wire address = number",
  register1: 'Register number, 1-based (register 1 = wire address 0)',
  offset0: 'Address / offset, 0-based (wire address)',
  hex0: 'Hexadecimal 0-based address',
  abb_param16: 'ABB parameter gg.ii (16-bit: 40000 + 100 x group + index)',
  abb_param32: 'ABB parameter gg.ii (32-bit ACx580: 420000 + 200 x group + 2 x index)',
  danfoss_param: 'Danfoss parameter gg-ii (register = parameter x 10)',
}

export class ConventionError extends Error {}

const int = (raw: string) => {
  const s = raw.trim().replace(/\s/g, '')
  if (!/^\d+$/.test(s)) throw new ConventionError(`'${raw}' is not a decimal number`)
  return parseInt(s, 10)
}
const hex = (raw: string) => {
  let s = raw.trim().toLowerCase().replace(/\s/g, '')
  if (s.startsWith('0x')) s = s.slice(2)
  if (s.endsWith('h')) s = s.slice(0, -1)
  if (!/^[0-9a-f]+$/.test(s)) throw new ConventionError(`'${raw}' is not a hexadecimal address`)
  return parseInt(s, 16)
}
const param = (raw: string): [number, number] => {
  const m = /^\s*[Pp]?\s*(\d{1,3})\s*[.-]\s*(\d{1,3})\s*$/.exec(raw)
  if (!m) throw new ConventionError(`'${raw}' is not a parameter number (gg.ii or gg-ii)`)
  return [parseInt(m[1], 10), parseInt(m[2], 10)]
}

export function toOffset(raw: string, style: NumberStyle, table: Table | null = null): [Table, number] {
  if (style === 'modicon') {
    const n = int(raw); const s = String(n)
    if ([5, 6].includes(s.length) && '34'.includes(s[0])) return [s[0] === '3' ? 'input_register' : 'holding_register', parseInt(s.slice(1), 10) - 1]
    if (s.length === 5 && s[0] === '1') return ['discrete_input', n - 10001]
    if (n >= 1 && n <= 9999 && table === 'coil') return ['coil', n - 1]
    throw new ConventionError(`${raw} is not a Modicon-style number`)
  }
  if (style === 'modicon_wire') {
    const n = int(raw); const s = String(n)
    if (s.length === 5 && '1234'.includes(s[0]))
      return [({ 1: 'discrete_input', 2: 'discrete_input', 3: 'input_register', 4: 'holding_register' } as Record<string, Table>)[s[0]], parseInt(s.slice(1), 10)]
    throw new ConventionError(`${raw} is not a Modicon-style number`)
  }
  if (style === 'abb_param16') { const [g, i] = param(raw); return ['holding_register', 100 * g + i - 1] }
  if (style === 'abb_param32') { const [g, i] = param(raw); return ['holding_register', 20000 + 200 * g + 2 * i - 1] }
  if (style === 'danfoss_param') { const [g, i] = param(raw); return ['holding_register', (g * 100 + i) * 10 - 1] }
  if (!table) throw new ConventionError(`style ${style} needs a table`)
  if (style === 'register1') { const n = int(raw); if (n < 1) throw new ConventionError('1-based register numbers start at 1'); return [table, n - 1] }
  if (style === 'offset0') return [table, int(raw)]
  if (style === 'hex0') return [table, hex(raw)]
  throw new ConventionError(`unknown style ${style}`)
}

export function toPoint(raw: string, style: NumberStyle, dtype: DType, table: Table | null = null, bit: number | null = null): CanonicalPoint {
  let [t, off] = toOffset(raw, style, table)
  if (dtype === 'coil') t = 'coil'
  if (dtype === 'discrete') t = 'discrete_input'
  return { table: t, offset: off, dtype, bit: dtype === 'bit' ? bit : null }
}

export interface Decision { style: NumberStyle; confidence: 'high' | 'medium' | 'low'; reasons: string[]; question?: string }

const VENDOR_DEFAULTS: [string, NumberStyle, string][] = [
  ['schneider', 'register1', 'Schneider PowerLogic register numbers are 1-based'],
  ['carlo gavazzi', 'offset0', 'Carlo Gavazzi documents 0-based addresses'],
  ['janitza', 'offset0', 'Janitza documents 0-based addresses'],
  ['siemens', 'offset0', 'Siemens PAC documents 0-based offsets'],
  ['ebm', 'hex0', 'ebm-papst documents hex 0-based addresses (D001)'],
  ['moxa', 'hex0', 'MOXA documents 0-based hex addresses'],
  ['danfoss', 'danfoss_param', 'Danfoss register = parameter x 10'],
  ['abb', 'abb_param16', 'ABB drives map parameters gg.ii to 40000 + 100 x g + i'],
]

const safeInt = (v: string) => /^\d+$/.test(v) ? parseInt(v, 10) : 1e9

export function detect(samples: string[], opts: { header?: string; statements?: string; vendor?: string } = {}): Decision {
  const h = (opts.header ?? '').toLowerCase()
  const st = (opts.statements ?? '').toLowerCase()
  const vals = samples.map(s => (s ?? '').trim()).filter(Boolean)
  const reasons: string[] = []
  const ex = /\b([34]\d{4})\b[^.\n]{0,60}?(?:start(?:ing)? address|address field|pdu address)[^.\n]{0,20}?(0x[0-9a-f]+|\d+)/.exec(st)
  if (ex) {
    const n = parseInt(ex[1], 10); const w = ex[2].startsWith('0x') ? parseInt(ex[2], 16) : parseInt(ex[2], 10)
    if (w === n % 10000) return { style: 'modicon_wire', confidence: 'high', reasons: [`example frame: ${n} is sent as address ${ex[2]} (wire = number)`] }
    if (w === n % 10000 - 1) return { style: 'modicon', confidence: 'high', reasons: [`example frame: ${n} is sent as address ${ex[2]} (standard Modicon)`] }
  }
  if (/(0-based|zero-based|start(?:s)? (?:at|from|with) 0\b|first (?:register|address) is 0)/.test(st)) {
    const allHex = vals.length > 0 && vals.every(v => /^(0x)?[0-9a-fA-F]+h?$/.test(v) && /[a-fA-Fx]/.test(v))
    return { style: allHex ? 'hex0' : 'offset0', confidence: 'high', reasons: ['document states addresses are 0-based'] }
  }
  if (/(1-based|one-based|start(?:s)? (?:at|from|with) 1\b|register 1 = address 0)/.test(st))
    return { style: 'register1', confidence: 'high', reasons: ['document states register numbers are 1-based'] }
  if (vals.length && vals.every(v => /^[Pp]?\d{1,3}\.\d{1,3}$/.test(v)))
    return { style: 'abb_param16', confidence: 'medium', reasons: ['values look like ABB parameters gg.ii'], question: 'Are these 16-bit (ACH550 / 58.33=1) or 32-bit (ACx580, 58.33=0) parameter registers?' }
  if (vals.length && vals.every(v => /^\d{1,2}-\d{1,2}$/.test(v)))
    return { style: 'danfoss_param', confidence: 'high', reasons: ['values look like Danfoss parameters gg-ii'] }
  if (vals.length && vals.every(v => /^(0x)?[0-9a-fA-F]+h?$/.test(v)) && vals.some(v => /[a-fA-Fx]/.test(v)))
    return { style: 'hex0', confidence: 'medium', reasons: ['values contain hex digits'], question: 'Hex addresses are normally 0-based. Confirm?' }
  if (vals.length && vals.every(v => /^[34]\d{4,5}$/.test(v)))
    return { style: 'modicon', confidence: 'high', reasons: ['values are Modicon 3xxxx/4xxxx numbers'] }
  if (/offset|pdu|protocol address|address \(hex\)|addr\.? ?\(0/.test(h))
    return { style: 'offset0', confidence: 'medium', reasons: [`column header '${opts.header}' suggests a 0-based address`] }
  if (/register/.test(h) && vals.length && Math.min(...vals.map(safeInt)) >= 1) reasons.push(`column header '${opts.header}'`)
  const v = (opts.vendor ?? '').toLowerCase()
  for (const [key, style, why] of VENDOR_DEFAULTS) {
    if (v.includes(key)) return { style, confidence: 'medium', reasons: [...reasons, `${why} (library convention)`], question: `The document doesn't say how it numbers registers. Use the ${opts.vendor} convention (${STYLES[style]})?` }
  }
  const nums = vals.map(safeInt)
  if (nums.length && Math.min(...nums) === 0) return { style: 'offset0', confidence: 'medium', reasons: [...reasons, 'lowest address is 0, so the numbering is 0-based'] }
  return { style: 'register1', confidence: 'low', reasons: [...reasons, 'no evidence; assumed 1-based register numbers'], question: 'Is the documented number the wire address (0-based) or a register number (1-based)?' }
}
