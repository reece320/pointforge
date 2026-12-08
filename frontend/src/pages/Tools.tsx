import { useMemo, useState } from 'react'
import { AddressError, build, dtypeLabel, parse, tableLabel, type DType, type Prefix, type Table } from '../engine/address'
import { STYLES, toPoint, type NumberStyle } from '../engine/conventions'
import { diagnose } from '../engine/diagnose'
import { CopyBtn } from '../ui/kit'

export default function Tools() {
  return <>
    <h1>Address tools</h1>
    <p className="mut">Check addresses from an old sheet, convert a manufacturer's register number, or work out why a value reads wrong.</p>
    <Checker /><Converter /><QuickDiag />
  </>
}

function Checker() {
  const [text, setText] = useState('modbus://UINT/400104/4\nmodbus://BIT06/416030/2\nmodbus://Do/40001/1\nMTCPIP://FLOAT/403000/1/10.1.2.3')
  const rows = useMemo(() => text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 500).map(l => {
    if (/^(bacnet:\/\/|exp:)/i.test(l)) return { l, ok: true, canon: l, info: 'Pass-through (not Modbus)' }
    try {
      const a = parse(l)
      const p = a.point
      const reg = p.table.endsWith('register') ? `${tableLabel[p.table]}, wire address ${p.offset} (0x${p.offset.toString(16).toUpperCase().padStart(4, '0')})` : `${tableLabel[p.table]}, wire address ${p.offset}`
      const ph = a.unit === '{unit}' || a.ip === '{ip}' ? ' · placeholder left (V29)' : ''
      return { l, ok: true, canon: a.text, info: `${dtypeLabel[p.dtype]}${p.bit !== null ? ` bit ${p.bit}` : ''} · ${reg} · unit ${a.unit}${a.ip ? ` · ${a.ip}` : ''}${ph}` }
    } catch (e) { return { l, ok: false, canon: '', info: e instanceof AddressError ? `${e.rule}: ${e.detail}` : String(e) } }
  }), [text])
  const bad = rows.filter(r => !r.ok).length
  return <div className="panel">
    <h2>Check ALC addresses</h2>
    <div className="grid2">
      <label className="f">One address per line<textarea value={text} onChange={e => setText(e.target.value)} style={{ fontFamily: 'var(--mono)', fontSize: 14, minHeight: 160 }} /></label>
      <div><div className="row between"><span className="small">{rows.length} checked · {bad ? <b style={{ color: 'var(--brick-ink)' }}>{bad} invalid</b> : <b style={{ color: 'var(--ok)' }}>all valid</b>}</span>
        <CopyBtn text={rows.map(r => r.canon || r.l).join('\n')} label="Copy corrected" what="addresses" /></div>
        <div style={{ maxHeight: 260, overflowY: 'auto', marginTop: 6 }}>{rows.map((r, i) => <div key={i} className="issue" style={{ display: 'block' }}>
          <div><span className={`b ${r.ok ? 'fv' : 'err'}`}>{r.ok ? 'OK' : 'Invalid'}</span> <span className="addr-inline">{r.ok ? r.canon : r.l}</span>{r.ok && r.canon !== r.l && <span className="tiny mut"> (was {r.l})</span>}</div>
          <div className="tiny mut">{r.info}</div></div>)}</div></div>
    </div>
  </div>
}

const DTYPES: DType[] = ['uint16', 'int16', 'uint32', 'int32', 'float32', 'bit', 'coil', 'discrete']
function Converter() {
  const [raw, setRaw] = useState('3060')
  const [style, setStyle] = useState<NumberStyle>('register1')
  const [table, setTable] = useState<Table>('holding_register')
  const [dtype, setDtype] = useState<DType>('float32')
  const [bit, setBit] = useState(0)
  const [prefix, setPrefix] = useState<Prefix>('modbus')
  const [unit, setUnit] = useState('1')
  const [ip, setIp] = useState('10.1.2.3')
  let out = '', err = ''
  try {
    const p = toPoint(raw, style, dtype, table, dtype === 'bit' ? bit : null)
    out = build(p, unit || '{unit}', prefix, prefix === 'mtcpip' ? (ip || '{ip}') : null)
  } catch (e) { err = (e as Error).message }
  return <div className="panel">
    <h2>Convert a manufacturer's register number</h2>
    <div className="grid3" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
      <label className="f">Number in the document<input type="text" value={raw} onChange={e => setRaw(e.target.value)} /></label>
      <label className="f" style={{ gridColumn: 'span 2' }}>How the document numbers registers<select value={style} onChange={e => setStyle(e.target.value as NumberStyle)}>{(Object.keys(STYLES) as NumberStyle[]).map(s => <option key={s} value={s}>{STYLES[s]}</option>)}</select></label>
      <label className="f">Register type<select value={table} onChange={e => setTable(e.target.value as Table)}>{(Object.keys(tableLabel) as Table[]).map(t => <option key={t} value={t}>{tableLabel[t]}</option>)}</select></label>
      <label className="f">Data type<select value={dtype} onChange={e => setDtype(e.target.value as DType)}>{DTYPES.map(t => <option key={t} value={t}>{dtypeLabel[t]}</option>)}</select></label>
      {dtype === 'bit' && <label className="f">Bit (0 = LSB)<input type="number" min={0} max={15} value={bit} onChange={e => setBit(+e.target.value)} /></label>}
      <label className="f">Prefix<select value={prefix} onChange={e => setPrefix(e.target.value as Prefix)}><option value="modbus">modbus://</option><option value="modbus1">modbus1://</option><option value="modbus2">modbus2://</option><option value="mtcpip">mtcpip:// (TCP)</option></select></label>
      <label className="f">Unit ID<input type="text" value={unit} onChange={e => setUnit(e.target.value)} /></label>
      {prefix === 'mtcpip' && <label className="f">IP or IP index<input type="text" value={ip} onChange={e => setIp(e.target.value)} /></label>}
    </div>
    <div className="row" style={{ marginTop: 14 }}>{out ? <><span className="addr-inline" style={{ fontSize: 22 }}>{out}</span><CopyBtn text={out} what="address" className="btn primary" /></> : <span style={{ color: 'var(--brick-ink)' }}>{err}</span>}</div>
    <p className="tiny mut" style={{ marginTop: 8 }}>Examples: ABB 01.06 → 40106 · Danfoss 16-14 → 416140 · Schneider 3060 → 43060 · ebm-papst D001 → 453250 · Siemens PAC offset 1 → 40002 · Finder 30107 (wire = number) → 30108.</p>
  </div>
}

function QuickDiag() {
  const [obs, setObs] = useState('770048000')
  const [exp, setExp] = useState('11750')
  const [dt, setDt] = useState('uint32')
  const hs = useMemo(() => diagnose(obs === '' ? null : Number(obs), exp === '' ? null : Number(exp), dt), [obs, exp, dt])
  return <div className="panel">
    <h2>Why does a value read wrong?</h2>
    <div className="grid3">
      <label className="f">WebCTRL shows (raw)<input type="text" value={obs} onChange={e => setObs(e.target.value)} /></label>
      <label className="f">Device display shows<input type="text" value={exp} onChange={e => setExp(e.target.value)} /></label>
      <label className="f">Data type<select value={dt} onChange={e => setDt(e.target.value)}>{['uint16', 'int16', 'uint32', 'int32', 'float32'].map(t => <option key={t} value={t}>{dtypeLabel[t]}</option>)}</select></label>
    </div>
    <div style={{ marginTop: 10 }}>{hs.slice(0, 2).map((h, i) => <div key={i} className="issue" style={{ display: 'block' }}><b>{h.cause}</b> <span className="tiny mut">{Math.round(h.score * 100)}%</span><div className="small">{h.explanation} <b>Fix:</b> {h.fix}</div></div>)}</div>
  </div>
}
