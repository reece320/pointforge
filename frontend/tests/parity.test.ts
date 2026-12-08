// The TypeScript engine must give the same answers as the Python engine (shared/engine_cases.json).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { AddressError, build, parse, roundTrip } from '../src/engine/address'
import { detect, toPoint } from '../src/engine/conventions'
import { diagnose } from '../src/engine/diagnose'
import { generate } from '../src/engine/schedule'
import type { Job, LibDevice } from '../src/engine/types'

const cases = JSON.parse(readFileSync(new URL('../../shared/engine_cases.json', import.meta.url), 'utf8'))
const lib = JSON.parse(readFileSync(new URL('../public/data/library.json', import.meta.url), 'utf8'))

describe('address parse parity', () => {
  it(`matches ${cases.parse.length} Python parse results`, () => {
    const bad: string[] = []
    for (const c of cases.parse) {
      try {
        const a = parse(c.in)
        if (!c.ok) { bad.push(`${c.in}: TS accepted, Python rejected ${c.rule}`); continue }
        if (a.text !== c.canonical || a.point.table !== c.table || a.point.offset !== c.offset || a.point.dtype !== c.dtype || (a.point.bit ?? null) !== c.bit)
          bad.push(`${c.in}: TS ${a.text} vs Python ${c.canonical}`)
      } catch (e) {
        if (!(e instanceof AddressError)) throw e
        if (c.ok) bad.push(`${c.in}: TS rejected ${e.rule}, Python accepted`)
        else if (e.rule !== c.rule) bad.push(`${c.in}: rule TS ${e.rule} vs Python ${c.rule}`)
      }
    }
    expect(bad).toEqual([])
  })
})

describe('library', () => {
  it('every library point round-trips on every transport', () => {
    let n = 0
    for (const d of lib.devices as LibDevice[]) for (const p of d.points) {
      const cp = { table: p.table, offset: p.offset, dtype: p.dtype, bit: p.bit }
      roundTrip(cp, 1); roundTrip(cp, 7, 'modbus2'); roundTrip(cp, 255, 'mtcpip', '10.20.30.40'); roundTrip(cp, 3, 'mtcpip', '17'); n++
    }
    expect(n).toBe(5820)
  })
})

describe('conventions parity', () => {
  it('vendor rules', () => {
    for (const c of cases.convert) expect(build(toPoint(c.raw, c.style, c.dtype, c.table), 1)).toBe(c.address)
  })
  it('detection', () => {
    for (const c of cases.detect) expect([c.samples, detect(c.samples, c.opts).style]).toEqual([c.samples, c.style])
  })
})

describe('diagnosis parity', () => {
  it('top hypothesis', () => {
    for (const c of cases.diagnose) {
      const o = c.opts
      const h = diagnose(c.observed, c.expected, c.dtype, { errorText: o.error_text, neighbours: o.neighbours, mult: o.mult })
      expect([c.observed, h[0].cause]).toEqual([c.observed, c.top])
    }
  })
})

describe('schedule parity', () => {
  it('ACH550 reference job (CHWP 1, unit 4)', () => {
    const g = cases.schedule_ach550
    const libmap = Object.fromEntries((lib.devices as LibDevice[]).map(d => [d.id, d]))
    const dev = libmap[g.device_id]
    const job: Job = { id: 'j', name: 'j', site: '42 Example St', location: ['HVAC', 'Chillers'], created_at: '', updated_at: '', stage: 'setup',
      controllers: [{ id: 'c1', name: 'OF-1', model: 'OptiFlex', ports: [{ id: 's1', name: 'S1', kind: 'rtu', prefix: 'modbus', word_order_setting: 'unset' }] }],
      instances: [{ id: 'i1', device_id: dev.id, controller_id: 'c1', port_id: 's1', tag: 'CHWP', n: 1, type: 'VSD', unit: 4, ip: null,
        points: dev.points.map(p => ({ point_id: p.id })), offset_shift: 0, verified: {}, entered: {}, findings: [] }] }
    const { programs } = generate(job, libmap)
    expect(programs[0].ref).toBe(g.ref)
    expect(programs[0].location).toBe(g.location)
    expect(programs[0].points.map(p => [p.microblock, p.display, p.ref, p.address])).toEqual(g.points)
  })
})
