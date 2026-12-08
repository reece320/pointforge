// ALC Modbus address engine (TypeScript port of backend/pointforge/domain/address.py).
// Parity with the Python engine is tested against shared/engine_cases.json.
import { ALC } from './config'

export type Table = 'coil' | 'discrete_input' | 'input_register' | 'holding_register'
export type DType = 'uint16' | 'int16' | 'uint32' | 'int32' | 'float32' | 'bit' | 'coil' | 'discrete'
export type Prefix = 'modbus' | 'modbus1' | 'modbus2' | 'mtcpip'

export interface CanonicalPoint { table: Table; offset: number; dtype: DType; bit: number | null }
export interface Address { prefix: Prefix; point: CanonicalPoint; unit: string; ip: string | null; text: string }

export class AddressError extends Error {
  constructor(public rule: string, public detail: string) { super(`${rule}: ${detail}`) }
}

const DTYPE_KW: Record<string, string> = { uint16: 'Uint', int16: 'Sint', uint32: 'Uint32', int32: 'Sint32', float32: 'Float', coil: 'Do', discrete: 'Di' }

export const is32 = (d: DType | string) => d === 'uint32' || d === 'int32' || d === 'float32'
export const isAnalog = (d: DType | string) => ['uint16', 'int16', 'uint32', 'int32', 'float32'].includes(d)
export const isWritable = (t: Table) => t === 'coil' || t === 'holding_register'
export const regsOf = (p: CanonicalPoint) => is32(p.dtype) ? 2 : p.table.endsWith('register') ? 1 : 0

export function keywordFor(p: CanonicalPoint): string {
  return p.dtype === 'bit' ? `BIT${p.bit}` : DTYPE_KW[p.dtype]
}

function keywordInfo(kw: string): [string, number | null] {
  const k = kw.trim().toLowerCase()
  const m = /^bit0?(\d{1,2})$/.exec(k)
  if (m) {
    const b = parseInt(m[1], 10)
    if (b < 0 || b > 15) throw new AddressError('V21', `${kw}: bit number must be 0-15`)
    return ['bit', b]
  }
  if (!(k in ALC.keywords) || k === 'bit')
    throw new AddressError('V14', `'${kw}' is not an ALC Modbus keyword (Uint, Sint, Uint32, Sint32, Float, BIT0-BIT15, Do, Di)`)
  return [k, null]
}

const pad = (n: number, w: number) => String(n).padStart(w, '0')

export function registerText(p: CanonicalPoint): string {
  const t = ALC.tables[p.table]
  if (p.table === 'coil' || p.table === 'discrete_input') {
    const reg = t.first! + p.offset
    if (!Number.isInteger(p.offset) || reg < t.first! || reg > t.last!)
      throw new AddressError('V20', `${p.table} offset ${p.offset} is outside ALC range ${t.first}-${t.last}`)
    return String(reg)
  }
  const n = p.offset + 1
  if (!Number.isInteger(p.offset) || n < 1 || n > t.six_digit_max!)
    throw new AddressError('V20', `register offset ${p.offset} is outside 0-${t.six_digit_max! - 1}`)
  return n <= t.five_digit_max! ? `${t.prefix}${pad(n, 4)}` : `${t.prefix}${pad(n, 5)}`
}

export function parseRegister(reg: string, kwKey: string): [Table, number] {
  if (!/^\d+$/.test(reg)) throw new AddressError('V23', `register '${reg}' must be decimal digits`)
  const v = parseInt(reg, 10)
  const T = ALC.tables
  if (kwKey === 'do') {
    if (v < T.coil.first! || v > T.coil.last! || reg.length > 5) throw new AddressError('V20', `Do register ${reg}: coils are 1-9999`)
    return ['coil', v - 1]
  }
  if (kwKey === 'di') {
    const t = T.discrete_input
    if (v < t.first! || v > t.last! || reg.length !== 5) throw new AddressError('V20', `Di register ${reg}: discrete inputs are 10001-19999`)
    return ['discrete_input', v - t.first!]
  }
  if (![5, 6].includes(reg.length) || !'34'.includes(reg[0]))
    throw new AddressError('34'.includes(reg[0]) ? 'V23' : 'V20', `register ${reg}: use 3xxxx/4xxxx (or 6-digit 3xxxxx/4xxxxx) for ${kwKey}`)
  const table: Table = reg[0] === '3' ? 'input_register' : 'holding_register'
  const n = parseInt(reg.slice(1), 10)
  const limit = reg.length === 5 ? T[table].five_digit_max! : T[table].six_digit_max!
  if (n < 1 || n > limit) throw new AddressError('V20', `register ${reg} is outside the ALC range`)
  return [table, n - 1]
}

function checkIp(ip: string) {
  if (ip === '{ip}' || /^\d{1,3}$/.test(ip)) return
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m || m.slice(1).some(x => parseInt(x, 10) > 255 || (x.length > 1 && x[0] === '0')))
    throw new AddressError('V19', `'${ip}' is not an IPv4 address or IP index`)
}

export function build(point: CanonicalPoint, unit: number | string, prefix: Prefix = 'modbus', ip: string | null = null): string {
  const pre = ALC.prefixes[prefix]
  if (!pre) throw new AddressError('V23', `unknown prefix '${prefix}'`)
  const kwKey = point.dtype === 'bit' ? 'bit' : keywordFor(point).toLowerCase()
  if (!ALC.keywords[kwKey].tables.includes(point.table)) throw new AddressError('V14', `${keywordFor(point)} cannot address a ${point.table}`)
  if (point.dtype === 'bit' && (point.bit === null || point.bit < 0 || point.bit > 15)) throw new AddressError('V21', 'bit number must be 0-15')
  const u = String(unit)
  if (/^\d+$/.test(u)) {
    const [lo, hi] = ALC.unit_id[pre.transport]
    if (+u < lo || +u > hi) throw new AddressError('V18', `unit ID ${u} outside ${lo}-${hi} for ${pre.transport.toUpperCase()}`)
  }
  const parts = [keywordFor(point), registerText(point), u]
  if (pre.transport === 'tcp') {
    if (!ip) throw new AddressError('V19', 'Modbus TCP needs an IP address or IP index')
    checkIp(ip)
    parts.push(ip)
  } else if (ip) throw new AddressError('V23', 'serial addresses have no IP field')
  return `${prefix}://${parts.join('/')}`
}

const RX = /^([A-Za-z0-9]+):\/\/([A-Za-z0-9]+)\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/
const PLACEHOLDER = /^(\{unit\}|\{ip\}|x+|#+|<[^>]*>)$/i

export function parse(text: string, strict = false): Address {
  const m = RX.exec(text.trim())
  if (!m) throw new AddressError('V23', `'${text}' does not match prefix://Type/Register/UnitID[/IP]`)
  const prefix = m[1].toLowerCase() as Prefix
  const pre = ALC.prefixes[prefix]
  if (!pre) throw new AddressError('V23', `unknown prefix '${m[1]}' (modbus, modbus1, modbus2, mtcpip)`)
  const [kwKey, bit] = keywordInfo(m[2])
  const [table, offset] = parseRegister(m[3], kwKey)
  if (!ALC.keywords[kwKey].tables.includes(table)) throw new AddressError('V14', `${m[2]} cannot address a ${table}`)
  const point: CanonicalPoint = { table, offset, dtype: ALC.keywords[kwKey].dtype as DType, bit }
  if (regsOf(point) === 2 && point.offset + 1 > ALC.tables[table].six_digit_max! - 1)
    throw new AddressError('V20', '32-bit value would run past the last register')
  let unit = m[4]
  if (PLACEHOLDER.test(unit)) {
    if (strict) throw new AddressError('V29', `placeholder unit ID '${unit}' left in address`)
    unit = '{unit}'
  } else if (!/^\d+$/.test(unit)) throw new AddressError('V18', `unit ID '${unit}' must be a number`)
  else {
    const [lo, hi] = ALC.unit_id[pre.transport]
    if (+unit < lo || +unit > hi) throw new AddressError('V18', `unit ID ${unit} outside ${lo}-${hi} for ${pre.transport.toUpperCase()}`)
    unit = String(parseInt(unit, 10))
  }
  let ip: string | null = m[5] ?? null
  if (pre.transport === 'tcp') {
    if (ip === null) throw new AddressError('V19', 'mtcpip:// needs a 4th field: IPv4 address or IP index')
    if (PLACEHOLDER.test(ip) || (/^[\dxX]{1,3}(\.[\dxX]{1,3}){3}$/.test(ip) && /x/i.test(ip))) {
      if (strict) throw new AddressError('V29', `placeholder IP '${ip}' left in address`)
      ip = '{ip}'
    } else checkIp(ip)
  } else if (ip !== null) throw new AddressError('V23', 'serial addresses have no IP field')
  return { prefix, point, unit, ip, text: build(point, unit, prefix, ip) }
}

export const canonicalise = (text: string) => parse(text).text

export function roundTrip(point: CanonicalPoint, unit: number | string, prefix: Prefix = 'modbus', ip: string | null = null): string {
  const s = build(point, unit, prefix, ip)
  const b = parse(s)
  if (b.point.table !== point.table || b.point.offset !== point.offset || b.point.dtype !== point.dtype ||
    (b.point.bit ?? null) !== (point.bit ?? null) || b.prefix !== prefix || b.unit !== String(unit) || (b.ip ?? null) !== (ip ?? null))
    throw new AddressError('V23', `round-trip mismatch: ${s}`)
  return s
}

export const tableLabel: Record<Table, string> = {
  coil: 'Coil (0x)', discrete_input: 'Discrete input (1x)', input_register: 'Input register (3x)', holding_register: 'Holding register (4x)',
}
export const dtypeLabel: Record<string, string> = {
  uint16: 'Uint (16-bit)', int16: 'Sint (16-bit)', uint32: 'Uint32', int32: 'Sint32', float32: 'Float (32-bit)', bit: 'Bit in register', coil: 'Coil', discrete: 'Discrete input',
}
