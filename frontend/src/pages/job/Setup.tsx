import type { Controller, Job, Port } from '../../engine/types'
import { uid } from '../../platform'
import type { JobCtx } from '../JobPage'

export default function Setup({ job, update, next }: JobCtx & { next(): void }) {
  const setCtrl = (id: string, fn: (c: Controller) => Controller) => update(j => ({ ...j, controllers: j.controllers.map(c => c.id === id ? fn(c) : c) }))
  const setPort = (cid: string, pid: string, patch: Partial<Port>) => setCtrl(cid, c => ({ ...c, ports: c.ports.map(p => p.id === pid ? { ...p, ...patch } : p) }))
  const used = (pid: string) => job.instances.some(i => i.port_id === pid)
  return <div className="stack">
    <div className="panel">
      <h2>Site</h2>
      <div className="grid2">
        <label className="f">Site name<input type="text" value={job.site} onChange={e => update(j => ({ ...j, site: e.target.value, name: e.target.value }))} /></label>
        <label className="f">Location path below the site (separate with /)<input type="text" value={job.location.join(' / ')}
          onChange={e => update(j => ({ ...j, location: e.target.value.split('/').map(s => s.trim()).filter(Boolean) }))} placeholder="HVAC / Chillers" /></label>
      </div>
      <p className="tiny mut" style={{ marginTop: 8 }}>Programs are placed at {[job.site || 'Site', ...job.location, 'CHWP 1 VSD Data'].join(' / ')}</p>
    </div>
    {job.controllers.map(c => <div className="panel" key={c.id}>
      <div className="row between"><h2 style={{ margin: 0 }}>Controller</h2>
        {job.controllers.length > 1 && !c.ports.some(p => used(p.id)) && <button className="btn sm ghost" onClick={() => update(j => ({ ...j, controllers: j.controllers.filter(x => x.id !== c.id) }))}>Remove controller</button>}</div>
      <div className="grid2" style={{ marginTop: 10 }}>
        <label className="f">Name<input type="text" value={c.name} onChange={e => setCtrl(c.id, x => ({ ...x, name: e.target.value }))} /></label>
        <label className="f">Model<select value={c.model} onChange={e => setCtrl(c.id, x => ({ ...x, model: e.target.value }))}>
          {['OptiFlex', 'LGR (G4/G5 router)', 'OF Integration', 'Other'].map(m => <option key={m}>{m}</option>)}</select></label>
      </div>
      <h3 style={{ marginTop: 16 }}>Modbus ports</h3>
      <div className="scroll"><table className="stack"><thead><tr><th>Port</th><th>Type</th><th>Address prefix</th><th>Baud / parity</th><th>32-bit word order setting</th><th></th></tr></thead>
        <tbody>{c.ports.map(p => <tr key={p.id}>
          <td><input type="text" value={p.name} onChange={e => setPort(c.id, p.id, { name: e.target.value })} style={{ minWidth: 90 }} /></td>
          <td><select value={p.kind} onChange={e => { const kind = e.target.value as Port['kind']; setPort(c.id, p.id, { kind, prefix: kind === 'tcp' ? 'mtcpip' : 'modbus' }) }}>
            <option value="rtu">RS-485 (RTU)</option><option value="tcp">Modbus TCP</option></select></td>
          <td>{p.kind === 'tcp' ? <code>mtcpip://</code> : <select value={p.prefix} onChange={e => setPort(c.id, p.id, { prefix: e.target.value as Port['prefix'] })}>
            <option value="modbus">modbus:// (proven)</option><option value="modbus1">modbus1:// (port S1)</option><option value="modbus2">modbus2:// (port S2)</option></select>}</td>
          <td>{p.kind === 'rtu' ? <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
            <select value={p.baud ?? ''} onChange={e => setPort(c.id, p.id, { baud: e.target.value })}><option value="">Baud…</option>{['9600', '19200', '38400', '57600', '115200'].map(b => <option key={b}>{b}</option>)}</select>
            <select value={p.parity ?? ''} onChange={e => setPort(c.id, p.id, { parity: e.target.value })}><option value="">Parity…</option>{['8N1', '8E1', '8O1', '8N2'].map(b => <option key={b}>{b}</option>)}</select></div> : <span className="tiny mut">Port 502</span>}</td>
          <td><select value={p.word_order_setting} onChange={e => setPort(c.id, p.id, { word_order_setting: e.target.value as Port['word_order_setting'] })}>
            <option value="unset">Set from devices</option><option value="high_first">High word first (Reverse = Yes)</option><option value="low_first">Low word first (Reverse = No)</option></select></td>
          <td>{!used(p.id) && c.ports.length > 1 && <button className="btn sm ghost" onClick={() => setCtrl(c.id, x => ({ ...x, ports: x.ports.filter(y => y.id !== p.id) }))}>Remove</button>}</td>
        </tr>)}</tbody></table></div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm" onClick={() => setCtrl(c.id, x => ({ ...x, ports: [...x.ports, { id: uid(), name: `S${x.ports.filter(p => p.kind === 'rtu').length + 1}`, kind: 'rtu', prefix: 'modbus', word_order_setting: 'unset' }] }))}>Add RS-485 port</button>
        <button className="btn sm" onClick={() => setCtrl(c.id, x => ({ ...x, ports: [...x.ports, { id: uid(), name: 'Ethernet', kind: 'tcp', prefix: 'mtcpip', word_order_setting: 'unset' }] }))}>Add Modbus TCP</button>
      </div>
    </div>)}
    <div className="row">
      <button className="btn" onClick={() => update((j: Job) => ({ ...j, controllers: [...j.controllers, { id: uid(), name: `Controller ${j.controllers.length + 1}`, model: 'OptiFlex', ports: [{ id: uid(), name: 'S1', kind: 'rtu', prefix: 'modbus', word_order_setting: 'unset' }] }] }))}>Add controller</button>
      <button className="btn primary" onClick={next}>Next: devices</button>
    </div>
    <p className="tiny mut">The word-order setting ("Reverse FLOAT/32 bit Integer" on LGR drivers) applies to the whole driver. Devices with different 32-bit word orders must go on different ports or gateways.</p>
  </div>
}
