import { deviceLabel } from '../engine/naming'
import { useEffect, useMemo, useRef, useState } from 'react'
import { go } from '../App'
import { useData } from '../data'
import { build, dtypeLabel, type Table } from '../engine/address'
import { STYLES, type NumberStyle } from '../engine/conventions'
import { EXTRACTION_PROMPT, runPipeline, type DocEvidence, type RawRow } from '../engine/pipeline'
import type { LibDevice, LibPoint, WordOrder } from '../engine/types'
import { chunkPages, parseDelimited, parsePages, readSource, renderPages, type Source } from '../ingest'
import { getSample, nowIso, uid } from '../platform'
import { Issues, Modal, Seg, toast } from '../ui/kit'
import { searchDevices } from './Library'
import AddInstance from './job/AddInstance'

type Mode = 'ai' | 'paste'
const COLS = ['(ignore)', 'name', 'address', 'data_type', 'function_code', 'access', 'scale', 'units', 'notes', 'registers', 'bit', 'section'] as const
const TABLE_LABEL: Record<Table, string> = { holding_register: 'Holding registers', input_register: 'Input registers', coil: 'Coils', discrete_input: 'Discrete inputs' }

export default function NewDevice() {
  const d = useData()
  const [man, setMan] = useState('')
  const [model, setModel] = useState('')
  const [cat, setCat] = useState('')
  const [transport, setTransport] = useState<'rtu' | 'tcp'>('rtu')
  const [mode, setMode] = useState<Mode>(window.claude ? 'ai' : 'paste')
  const [rows, setRows] = useState<RawRow[] | null>(null)
  const [ev, setEv] = useState<DocEvidence>({})
  const [sources, setSources] = useState<string[]>([])
  const cats = useMemo(() => [...new Set(d.devices.map(x => x.category))].sort(), [d.devices])
  const matches = useMemo(() => (man + model).trim().length > 2 ? searchDevices(d.devices, `${man} ${model}`).slice(0, 5) : [], [d.devices, man, model])

  return <>
    <h1>Add a device from its Modbus documentation</h1>
    <p className="mut" style={{ maxWidth: 820 }}>Upload the manufacturer's register map. Claude copies the table exactly as printed; the app then works out how the document numbers its registers, builds the ALC addresses and checks them. You only answer what the document leaves unclear.</p>
    <div className="panel">
      <h2><span className="b solid">1</span> Which device?</h2>
      <div className="grid3" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
        <label className="f">Manufacturer<input type="text" value={man} onChange={e => setMan(e.target.value)} placeholder="e.g. Schneider Electric" /></label>
        <label className="f">Model<input type="text" value={model} onChange={e => setModel(e.target.value)} placeholder="e.g. PM5340" /></label>
        <label className="f">Type<input type="text" list="cats" value={cat} onChange={e => setCat(e.target.value)} placeholder="Electrical Meter" /><datalist id="cats">{cats.map(c => <option key={c} value={c} />)}</datalist></label>
        <label className="f">Connection<select value={transport} onChange={e => setTransport(e.target.value as 'rtu' | 'tcp')}><option value="rtu">RS-485 (RTU)</option><option value="tcp">Modbus TCP</option></select></label>
      </div>
      {matches.length > 0 && <div className="small" style={{ marginTop: 10 }}><b>Already in the library?</b> {matches.map(m => <a key={m.id} className="pill" href={`#device-${m.id}`}>{deviceLabel(m)}</a>)}</div>}
    </div>
    {!rows ? <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}><span className="b solid">2</span> Register map</h2>
        <Seg<Mode> label="Source" value={mode} onChange={setMode} options={[['ai', 'Upload document'], ['paste', 'Paste a table']]} /></div>
      {mode === 'ai' ? <AiExtract manufacturer={man} model={model} onRows={(r, e, s) => { setRows(r); setEv(e); setSources(s); if (!man && e.manufacturer) setMan(e.manufacturer); if (!model && e.model) setModel(e.model) }} />
        : <PasteTable onRows={(r, stmt) => { setRows(r); setEv({ addressing_statements: stmt ? [stmt] : [], manufacturer: man }); setSources(['Pasted table']) }} />}
    </div> : <Review rows={rows} ev={{ ...ev, manufacturer: man || ev.manufacturer }} transport={transport} fromAI={mode === 'ai'} meta={{ man, model, cat, sources }} onBack={() => setRows(null)} />}
  </>
}

function AiExtract({ manufacturer, model, onRows }: { manufacturer: string; model: string; onRows(r: RawRow[], e: DocEvidence, sources: string[]): void }) {
  const [srcs, setSrcs] = useState<Source[]>([])
  const [pages, setPages] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const [avail, setAvail] = useState<{ ok: boolean; images: number }>({ ok: true, images: 0 })
  const ctl = useRef<AbortController | null>(null)
  useEffect(() => { (async () => {
    const s = await getSample()
    if (!s) { setAvail({ ok: false, images: 0 }); return }
    try { const l = await s.limits(); setAvail({ ok: true, images: l?.images?.maxCount ?? 0 }) } catch { setAvail({ ok: true, images: 0 }) }
  })() }, [])

  const add = async (files: FileList | File[]) => {
    setErr(null)
    for (const f of Array.from(files)) {
      try { setBusy(`Reading ${f.name}`); const s = await readSource(f, setBusy); setSrcs(x => [...x, s]) }
      catch (e) { setErr((e as Error).message) }
    }
    setBusy(null)
  }

  const run = async () => {
    const sample = await getSample()
    if (!sample) { setErr('Claude isn\'t available in this view. Use "Paste a table" instead.'); return }
    ctl.current = new AbortController()
    setErr(null)
    const rows: RawRow[] = []
    const ev: DocEvidence = { addressing_statements: [], example_frames: [] }
    const head = `${EXTRACTION_PROMPT}\nDevice: ${manufacturer} ${model}\n`
    try {
      const jobs: { text?: string; images?: Blob[]; label: string }[] = []
      for (const s of srcs) {
        if (s.kind === 'pdf') {
          const sel = parsePages(pages[s.name] ?? '', s.pageCount!)
          if (s.scanned) {
            if (!avail.images) throw new Error(`${s.name} is a scanned PDF and image reading isn't available here. Paste the table instead.`)
            const imgs = await renderPages(s, sel.slice(0, 24), setBusy)
            for (let i = 0; i < imgs.length; i += avail.images) jobs.push({ images: imgs.slice(i, i + avail.images), label: `${s.name} pages ${sel[i]}–${sel[Math.min(i + avail.images, sel.length) - 1]}` })
          } else for (const [i, c] of chunkPages(s.pages!.filter(p => sel.includes(p.n))).entries()) jobs.push({ text: c, label: `${s.name} part ${i + 1}` })
        } else if (s.kind === 'image') {
          if (!avail.images) throw new Error('Image reading isn\'t available here. Paste the table instead.')
          jobs.push({ images: s.images, label: s.name })
        } else for (const [i, c] of chunkPages([{ n: 1, text: s.text! }], 80000).entries()) jobs.push({ text: c, label: `${s.name} part ${i + 1}` })
      }
      for (const [i, j] of jobs.entries()) {
        setBusy(`Claude is reading ${j.label} (${i + 1} of ${jobs.length}). This can take a minute.`)
        const input = j.text ? `${head}\nDocument text:\n${j.text}` : `${head}\nThe attached images are pages of the document.`
        const res = await sample.json(input, { signal: ctl.current.signal, images: j.images, modelTier: 'default' }) as DocEvidence & { rows?: RawRow[] }
        if (Array.isArray(res?.rows)) rows.push(...res.rows.filter(r => r && typeof r === 'object').map(r => ({ ...r, name: String(r.name ?? ''), address: String(r.address ?? '') })))
        ev.addressing_statements!.push(...(res?.addressing_statements ?? []).map(String))
        ev.example_frames!.push(...(res?.example_frames ?? []).map(String))
        if (res?.word_order_statement && !ev.word_order_statement) ev.word_order_statement = String(res.word_order_statement)
        if (res?.manufacturer && !ev.manufacturer) ev.manufacturer = String(res.manufacturer)
        if (res?.model && !ev.model) ev.model = String(res.model)
      }
      if (!rows.length) throw new Error('No Modbus points were found. Check the page range covers the register table.')
      onRows(rows, ev, srcs.map(s => s.name))
    } catch (e) {
      const code = (e as { code?: string }).code
      setErr(code === 'cancelled' ? null : code === 'not_granted' ? 'Claude wasn\'t allowed for this page. Use "Paste a table" instead.' : code === 'rate_limited' ? 'Too many requests just now. Try again in a minute.' : code === 'invalid_json' ? 'The answer couldn\'t be read. Try a smaller page range.' : (e as Error).message ?? String(code))
    } finally { setBusy(null) }
  }

  return <div className="stack" style={{ marginTop: 12 }}>
    {!avail.ok && <p className="small" style={{ color: 'var(--brick-ink)' }}>Reading documents with AI isn't set up in this version. Copy the register table from the PDF or spreadsheet and use "Paste a table".</p>}
    <div className={`drop ${over ? 'on' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
      <p style={{ margin: '0 0 10px' }}><b>Drop the Modbus manual or register list here</b></p>
      <label className="btn">Choose files<input type="file" multiple accept=".pdf,.xlsx,.xls,.csv,.txt,image/*" style={{ display: 'none' }} onChange={e => e.target.files && add(e.target.files)} /></label>
      <p className="tiny mut" style={{ margin: '10px 0 0' }}>PDF (text or scanned), photos of manual pages, XLSX/XLS/CSV. Photos are sent to Claude, on your Claude account.</p>
    </div>
    {srcs.map(s => <div key={s.name} className="row between panel" style={{ marginBottom: 0 }}>
      <div><b>{s.name}</b> <span className="small mut">{s.kind === 'pdf' ? `${s.pageCount} pages${s.scanned ? ', scanned: read as images' : ''}` : s.kind}</span></div>
      {s.kind === 'pdf' && <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Pages with the register table<input type="text" style={{ width: 140 }} value={pages[s.name] ?? ''} placeholder={`all (1-${s.pageCount})`} onChange={e => setPages(p => ({ ...p, [s.name]: e.target.value }))} /></label>}
      <button className="btn sm ghost" onClick={() => setSrcs(x => x.filter(y => y !== s))}>Remove</button>
    </div>)}
    {err && <p style={{ color: 'var(--brick-ink)' }} role="alert">{err}</p>}
    <div className="row"><button className="btn primary" disabled={!srcs.length || !!busy || !avail.ok} onClick={run}>Read the register map</button>
      {busy && <><span className="small">{busy}</span><button className="btn sm" onClick={() => ctl.current?.abort()}>Stop</button></>}</div>
  </div>
}

function PasteTable({ onRows }: { onRows(r: RawRow[], statement: string): void }) {
  const [text, setText] = useState('')
  const [header, setHeader] = useState(true)
  const [map, setMap] = useState<Record<number, string>>({})
  const [stmt, setStmt] = useState('')
  const grid = useMemo(() => parseDelimited(text), [text])
  const width = Math.max(0, ...grid.slice(0, 20).map(r => r.length))
  useEffect(() => {
    if (!grid.length) return
    const guess: Record<number, string> = {}
    grid[0].forEach((h, i) => {
      const t = h.toLowerCase()
      const g = /name|desc|parameter name|point/.test(t) ? 'name' : /addr|reg|offset/.test(t) ? 'address' : /type|format/.test(t) ? 'data_type' : /func|fc/.test(t) ? 'function_code'
        : /r\/w|access|read/.test(t) ? 'access' : /scal|factor|mult|resol/.test(t) ? 'scale' : /unit/.test(t) ? 'units' : /note|comment|range|value/.test(t) ? 'notes' : '(ignore)'
      if (!Object.values(guess).includes(g) || g === '(ignore)') guess[i] = g
    })
    setMap(guess)
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps
  const body = header ? grid.slice(1) : grid
  const ready = Object.values(map).includes('name') && Object.values(map).includes('address')
  const toRows = (): RawRow[] => body.map(r => {
    const o: Record<string, string> = {}
    Object.entries(map).forEach(([i, k]) => { if (k !== '(ignore)') o[k] = r[+i] ?? '' })
    return o as unknown as RawRow
  })
  return <div className="stack" style={{ marginTop: 12 }}>
    <label className="f">Paste the register table (from Excel, or copied out of a PDF)<textarea value={text} onChange={e => setText(e.target.value)} placeholder={'Name\tAddress\tType\tR/W\tScale\tUnits\nVoltage L1-N\t3027\tFloat32\tR\t\tV'} style={{ fontFamily: 'var(--mono)', fontSize: 13 }} /></label>
    {grid.length > 0 && <>
      <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)} />First row is the header</label>
      <div className="scroll"><table><thead><tr>{Array.from({ length: width }, (_, i) => <th key={i}><select value={map[i] ?? '(ignore)'} onChange={e => setMap(m => ({ ...m, [i]: e.target.value }))} aria-label={`Column ${i + 1}`}>{COLS.map(c => <option key={c}>{c}</option>)}</select></th>)}</tr></thead>
        <tbody>{grid.slice(0, 8).map((r, i) => <tr key={i}>{Array.from({ length: width }, (_, j) => <td key={j} className="tiny">{r[j]}</td>)}</tr>)}</tbody></table></div>
      <label className="f">What the document says about addressing (optional, helps the numbering decision)<input type="text" value={stmt} onChange={e => setStmt(e.target.value)} placeholder='e.g. "Addresses start at 0" or "Register 1 = address 0"' /></label>
      <div className="row"><button className="btn primary" disabled={!ready} onClick={() => onRows(toRows(), stmt)}>Use {body.length} rows</button>{!ready && <span className="small mut">Mark the name and address columns.</span>}</div>
    </>}
  </div>
}

function Review({ rows, ev, transport, fromAI, meta, onBack }: { rows: RawRow[]; ev: DocEvidence; transport: 'rtu' | 'tcp'; fromAI: boolean; meta: { man: string; model: string; cat: string; sources: string[] }; onBack(): void }) {
  const d = useData()
  const [override, setOverride] = useState<Partial<Record<Table, NumberStyle>>>({})
  const [wo, setWo] = useState<WordOrder | ''>('')
  const [edits, setEdits] = useState<Record<string, Partial<LibPoint>>>({})
  const [dropped, setDropped] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const [saved, setSaved] = useState<LibDevice | null>(null)
  const [addTo, setAddTo] = useState(false)
  const res = useMemo(() => runPipeline(rows, ev, override, { transport, fromAI }), [rows, ev, override, transport, fromAI])
  const points = res.points.filter(p => !dropped.has(p.id)).map(p => ({ ...p, ...edits[p.id] }))
  const wordOrder = wo || res.word_order
  const attention = (p: LibPoint) => p.blocked || p.issues.some(i => i.sev !== 'info')
  const shown = showAll ? points : points.filter(attention)
  const ok = meta.man.trim() && meta.model.trim() && points.length > 0

  const save = async () => {
    const dev: LibDevice = {
      id: `custom-${(meta.man + '-' + meta.model).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${uid().slice(0, 5)}`,
      register_id: 'NEW', name: meta.model.trim(), title: `${meta.man.trim()} ${meta.model.trim()}: added from ${meta.sources.join(', ')}`, category: meta.cat.trim() || 'Other',
      manufacturer: meta.man.trim(), protocol: transport === 'tcp' ? 'Modbus TCP' : 'Modbus RTU', source: meta.sources.join(', '), status: 'draft', legacy_site_sheet: false,
      sheet_status: 'Added by a technician: draft until reviewed', custom: true, created_at: nowIso(), review_state: 'pending',
      word_order: { value: wordOrder, confidence: wo ? 'high' : ev.word_order_statement ? 'medium' : 'low', evidence: ev.word_order_statement ?? (wo ? 'Set by technician' : 'Not stated in the document') },
      setup: [...res.decisions.map(x => `${TABLE_LABEL[x.table]}: ${STYLES[x.decision.style]} (${x.decision.reasons.join('; ')})`), ...(ev.addressing_statements ?? []).map(s => `Document: "${s}"`)],
      sources: meta.sources, points,
    }
    try { await d.saveDevice(dev); setSaved(dev); toast('Device saved to the library as a draft') }
    catch { toast('Saving failed: you may not have permission to add devices') }
  }

  if (saved) return <div className="panel"><h2>Saved: {deviceLabel(saved)}</h2>
    <p>{saved.points.length} points are in the library as a <b>draft</b>. A lead reviews it; verify the probe points on site and it becomes field verified.</p>
    <div className="row"><button className="btn primary" onClick={() => setAddTo(true)}>Add to a job</button><button className="btn" onClick={() => go(`device-${saved.id}`)}>Open in library</button></div>
    {addTo && <Modal title={`Add ${saved.name} to a job`} onClose={() => setAddTo(false)} wide>
      {d.jobs.length ? <AddInstance job={d.jobs[0]} device={saved} onDone={async j => { await d.saveJob(j); go(`job-${j.id}`) }} /> : <a className="btn primary" href="#jobs">Start a job first</a>}
      {d.jobs.length > 1 && <p className="tiny mut">Adds to your most recent job ({d.jobs[0].site}). To use another job, open it and add the device from the library.</p>}
    </Modal>}
  </div>

  return <>
    <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}><span className="b solid">3</span> How this document numbers its registers</h2><button className="btn sm ghost" onClick={onBack}>← Start over</button></div>
      {res.decisions.map(x => <div key={x.table} className="issue" style={{ display: 'block', padding: '10px 0' }}>
        <div className="row between"><div><b>{TABLE_LABEL[x.table]}</b> <span className={`b ${x.decision.confidence === 'high' ? 'fv' : x.decision.confidence === 'medium' ? 'warn' : 'err'}`}>{x.decision.confidence} confidence</span>
          <div className="small">{STYLES[x.decision.style]}. <span className="mut">{x.decision.reasons.join('; ')}</span></div>
          <div className="tiny mut">e.g. {x.samples.slice(0, 4).join(', ')}</div></div>
          <select style={{ maxWidth: 360 }} value={override[x.table] ?? x.decision.style} onChange={e => setOverride(o => ({ ...o, [x.table]: e.target.value as NumberStyle }))} aria-label={`Numbering for ${TABLE_LABEL[x.table]}`}>
            {(Object.keys(STYLES) as NumberStyle[]).map(s => <option key={s} value={s}>{STYLES[s]}</option>)}</select></div>
        {x.decision.question && !override[x.table] && <p className="small" style={{ margin: '6px 0 0' }}><b>Question:</b> {x.decision.question} Pick the answer from the list; if you can't tell, keep it and the app adds a probe point to check on site.</p>}
      </div>)}
      <div className="row" style={{ marginTop: 8 }}>
        <label className="f" style={{ maxWidth: 380 }}>32-bit word order {ev.word_order_statement && <span className="tiny mut">Document: "{ev.word_order_statement}"</span>}
          <select value={wordOrder} onChange={e => setWo(e.target.value as WordOrder)}><option value="high_first">High word first (Reverse = Yes)</option><option value="low_first">Low word first (Reverse = No)</option><option value="unknown">Unknown: check on site</option><option value="n/a">No 32-bit points</option></select></label>
      </div>
    </div>
    {res.rejected.length > 0 && <details className="panel"><summary>{res.rejected.length} rows not imported</summary>
      <div style={{ marginTop: 8 }}>{res.rejected.map((r, i) => <div className="issue" key={i}><span className="b warn">Skipped</span><span><b>{r.row.name}</b> ({r.row.address}): {r.reason}</span></div>)}</div></details>}
    <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}><span className="b solid">4</span> Review {showAll ? 'all points' : `${shown.length} points that need a look`}</h2>
        <div className="row"><button className="btn sm" onClick={() => setShowAll(s => !s)}>{showAll ? 'Exceptions only' : `Show all ${points.length}`}</button></div></div>
      {shown.length === 0 && <p className="mut" style={{ marginTop: 10 }}>Nothing needs a decision. Check a few against the document, then save.</p>}
      <div className="scroll"><table className="stack" style={{ marginTop: 8 }}><thead><tr><th>Name</th><th>Document</th><th>ALC address</th><th>Type</th><th>R/W</th><th>Scale / units</th><th>Checks</th><th></th></tr></thead>
        <tbody>{shown.map(p => {
          let a = ''
          try { a = build({ table: p.table, offset: p.offset, dtype: p.dtype, bit: p.bit }, '{unit}', transport === 'tcp' ? 'mtcpip' : 'modbus', transport === 'tcp' ? '{ip}' : null) } catch { a = '(invalid)' }
          const set = (patch: Partial<LibPoint>) => setEdits(e => ({ ...e, [p.id]: { ...e[p.id], ...patch } }))
          return <tr key={p.id}>
            <td><input type="text" value={p.name} onChange={e => set({ name: e.target.value })} aria-label="Name" /></td>
            <td className="tiny">{p.notes.split('. ')[0].replace('Document: ', '')}</td>
            <td className="addr-inline">{a}</td><td className="tiny">{dtypeLabel[p.dtype]}</td>
            <td><select value={p.access} onChange={e => set({ access: e.target.value as LibPoint['access'] })} aria-label="Access"><option>R</option><option>RW</option><option>W</option></select></td>
            <td><div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}><input type="text" value={p.mult} onChange={e => set({ mult: e.target.value })} style={{ width: 70 }} aria-label="Multiplier" /><input type="text" value={p.units} onChange={e => set({ units: e.target.value })} style={{ width: 70 }} aria-label="Units" /></div></td>
            <td style={{ maxWidth: 300 }}><Issues issues={p.issues} /></td>
            <td><button className="btn sm ghost" onClick={() => setDropped(s => new Set([...s, p.id]))}>Drop</button></td>
          </tr>
        })}</tbody></table></div>
    </div>
    <div className="row"><button className="btn primary" disabled={!ok} onClick={save}>Save {points.length} points to the library</button>
      {!ok && <span className="small mut">Enter the manufacturer and model at the top.</span>}</div>
  </>
}
