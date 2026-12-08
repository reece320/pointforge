// Naming profile (port of backend/pointforge/domain/naming.py)
import { NAMING } from './config'

export function snake(text: string, abbreviate = true): string {
  const s = text.toLowerCase().replace(/%/g, ' pct ').replace(/&/g, ' and ').replace(/\+/g, ' plus ')
  let words: string[] = s.match(/[a-z0-9]+/g) ?? []
  if (abbreviate) words = words.map(w => NAMING.abbreviations[w] ?? w)
  let out = words.join('_')
  if (/^\d/.test(out)) out = 'n' + out
  return out
}

export function refName(base: string, dir: 'in' | 'out'): string {
  const suffix = NAMING.point_ref_suffix[dir]
  let core = snake(base)
  for (const s of ['_in', '_out']) if (core.endsWith(s)) core = core.slice(0, -s.length)
  const room = NAMING.ref_max - suffix.length
  return core.slice(0, room).replace(/_+$/, '') + suffix
}

export function displayName(base: string, dir: 'in' | 'out'): string {
  const suffix = NAMING.point_display_suffix[dir]
  const clean = base.replace(/"/g, "'").trim().replace(/\s*\((ANO|ANI|BNO|BNI)\)\s*$/, '')
  return /\b(In|Out)$/.test(clean) ? clean : clean + suffix
}

export const programRef = (tag: string, n: number, type: string) =>
  NAMING.program_ref.replace('{tag}', snake(tag, false)).replace('{n}', String(n)).replace('{type}', snake(type, false)).slice(0, 40)

export const programDisplay = (tag: string, n: number, type: string) =>
  NAMING.program_display.replace('{TAG}', tag.toUpperCase()).replace('{n}', String(n)).replace('{TYPE}', type.toUpperCase()).replace(/"/g, "'")

export function refProblems(ref: string): string[] {
  const out: string[] = []
  if (ref.length > 40) out.push('longer than 40 characters')
  if (/^\d/.test(ref)) out.push('starts with a digit')
  if (ref !== ref.toLowerCase()) out.push('contains uppercase')
  if (/[^a-z0-9_-]/.test(ref.toLowerCase())) out.push('contains characters other than a-z 0-9 _ -')
  return out
}

export function unique(refs: string[]): string[] {
  const seen: Record<string, number> = {}
  return refs.map(r => {
    if (!(r in seen)) { seen[r] = 1; return r }
    seen[r] += 1
    const suffix = `_${seen[r]}`
    for (const s of ['_in', '_out']) if (r.endsWith(s)) return r.slice(0, -s.length).slice(0, 40 - s.length - suffix.length) + suffix + s
    return r.slice(0, 40 - suffix.length) + suffix
  })
}

/** "ABB" + "ABB ACH550 VSD" -> "ABB ACH550 VSD" (no repeated maker). */
export function deviceLabel(d: { manufacturer: string; name: string }): string {
  const m = (d.manufacturer ?? '').trim(), n = (d.name ?? '').trim()
  return m && !n.toLowerCase().startsWith(m.toLowerCase()) ? `${m} ${n}` : n || m
}
