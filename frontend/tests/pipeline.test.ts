import { describe, expect, it } from 'vitest'
import { build } from '../src/engine/address'
import { mapDtype, runPipeline, scaleToMult, wordOrderFrom } from '../src/engine/pipeline'
import type { LibPoint } from '../src/engine/types'

const addr = (p: LibPoint, u = 1) => build({ table: p.table, offset: p.offset, dtype: p.dtype, bit: p.bit }, u)

describe('pipeline', () => {
  it('Systemair 0-based 4x/3x/1x notation', () => {
    const r = runPipeline([
      { name: 'External Control', address: '4x 0510', access: 'RW', data_type: 'INT' },
      { name: 'Unit mode', address: '3x 0201', access: 'R' },
      { name: 'Supply fan start', address: '1x 0220', data_type: 'BOOL' },
    ], { addressing_statements: ['All Modbus addresses start with 0'], manufacturer: 'Systemair' })
    expect(r.points.map(p => addr(p))).toEqual(['modbus://Sint/40511/1', 'modbus://Uint/30202/1', 'modbus://Di/10221/1'])
    expect(r.points.every(p => p.confidence === 'vendor_doc')).toBe(true)
  })
  it('Schneider PM5300 register numbers (1-based by vendor convention, asks to confirm)', () => {
    const r = runPipeline([{ name: 'Current A', address: '3000', function_code: '03', data_type: 'Float32' },
      { name: 'Current B', address: '3002', function_code: '03', data_type: 'Float32' }], { manufacturer: 'Schneider Electric', word_order_statement: 'big-endian' })
    expect(addr(r.points[0])).toBe('modbus://Float/43000/1')
    expect(r.decisions[0].decision.question).toBeTruthy()
    expect(r.word_order).toBe('high_first')
  })
  it('Finder example frame => wire = number', () => {
    const r = runPipeline([{ name: 'Voltage', address: '30107', data_type: 'UINT16' }], { example_frames: ['Example: read 30107 with start address 0x006B'] })
    expect(addr(r.points[0])).toBe('modbus://Uint/30108/1')
  })
  it('ABB parameters and Danfoss parameters', () => {
    expect(addr(runPipeline([{ name: 'Speed', address: '01.06', function_code: '03' }], { manufacturer: 'ABB' }).points[0])).toBe('modbus://Uint/40106/1')
    expect(addr(runPipeline([{ name: 'kWh', address: '16-10', data_type: 'uint32' }], {}).points[0])).toBe('modbus://Uint32/416100/1')
  })
  it('ebm-papst hex input registers', () => {
    const r = runPipeline([{ name: 'Actual speed', address: 'D010', function_code: '04' }], { manufacturer: 'ebm-papst' })
    expect(addr(r.points[0])).toBe('modbus://Uint/353265/1')
  })
  it('rejects strings and 64-bit floats, reads int64 low words', () => {
    const r = runPipeline([{ name: 'Serial', address: '40001', data_type: 'String' }, { name: 'E', address: '43204', data_type: 'INT64' },
      { name: 'F', address: '43300', data_type: 'Float64' }], { word_order_statement: 'high word first' })
    expect(r.rejected.map(x => x.row.name)).toEqual(['Serial', 'F'])
    expect(addr(r.points[0])).toBe('modbus://Uint32/43206/1')
    expect(r.points[0].issues.some(i => i.rule === 'V27')).toBe(true)
  })
  it('flags 32-bit overlaps', () => {
    const r = runPipeline([{ name: 'Flow', address: '40014', data_type: 'UINT32' }, { name: 'SP', address: '40015', data_type: 'UINT16' }], {})
    expect(r.points[0].blocked).toBe(true)
  })
  it('bits within a register', () => {
    const r = runPipeline([{ name: 'Fault', address: '416030', data_type: 'bit', bit: 3 }], {})
    expect(addr(r.points[0])).toBe('modbus://BIT3/416030/1')
  })
  it('technician override', () => {
    const r = runPipeline([{ name: 'X', address: '100', function_code: '03' }], {}, { holding_register: 'offset0' })
    expect(addr(r.points[0])).toBe('modbus://Uint/40101/1')
  })
  it('helpers', () => {
    expect(mapDtype('Unsigned 32')).toBe('uint32'); expect(mapDtype('S16')).toBe('int16'); expect(mapDtype('IEEE754')).toBe('float32')
    expect(scaleToMult('x0.1')).toBe('0.1'); expect(scaleToMult('/10')).toBe('0.1'); expect(scaleToMult('1/100')).toBe('0.01')
    expect(wordOrderFrom('Float reverse word (low word first)')).toBe('low_first'); expect(wordOrderFrom('MSW first')).toBe('high_first')
  })
})
