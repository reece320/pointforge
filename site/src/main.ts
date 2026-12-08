// Website interactions. Every result shown is computed by the app's own engine.
import { build, type DType, type Table } from '../../frontend/src/engine/address'
import { STYLES, toPoint, type NumberStyle } from '../../frontend/src/engine/conventions'
import { diagnose } from '../../frontend/src/engine/diagnose'
import { displayName, refName } from '../../frontend/src/engine/naming'
import summary from './summary.json'

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

{
  // ---------------------------------------------------------------- the forge (hero)
  interface Example {
    tab: string; device: string; point: string; printed: string; docNote: string
    style: NumberStyle; table: Table | null; dtype: DType; unit: number | string; tcp?: string; note: string
  }
  // Real library points (ABB ACH550, Schneider PM5300, Eastron SDM630, Carlo Gavazzi EM24), as their documents print them.
  const EXAMPLES: Example[] = [
    { tab: 'ABB drive', device: 'ABB ACH550 drive', point: 'VSD Current', printed: '01.04', docNote: 'Parameter 0104 CURRENT',
      style: 'abb_param16', table: null, dtype: 'uint16', unit: 4, note: 'Field-verified on site (CHWP 1). 16-bit, no word order to set.' },
    { tab: 'Schneider meter', device: 'Schneider PM5300', point: 'Current A', printed: '3000', docNote: 'Register 3000, Float32, FC03',
      style: 'register1', table: 'holding_register', dtype: 'float32', unit: 255, tcp: '10.20.1.31', note: 'Modbus TCP, unit 255 (the meter itself). High word first: Reverse FLOAT = Yes.' },
    { tab: 'Eastron meter', device: 'Eastron SDM630', point: 'Volts L1-N', printed: '30001', docNote: 'Address 30001, Float, input register',
      style: 'modicon', table: null, dtype: 'float32', unit: 2, note: 'Modicon number used as written. High word first: Reverse FLOAT = Yes.' },
    { tab: 'Carlo Gavazzi meter', device: 'Carlo Gavazzi EM24', point: 'Volts L1-N', printed: '0000h', docNote: 'Address 0000h, INT32, value × 0.1 V',
      style: 'hex0', table: 'input_register', dtype: 'int32', unit: 3, note: 'Low word first: Reverse 32-bit = No. Logic: divide by 10.' },
  ]
  const KW: Record<string, string> = { uint16: 'unsigned 16-bit', int16: 'signed 16-bit', uint32: 'unsigned 32-bit', int32: 'signed 32-bit', float32: 'float, 2 registers', coil: 'coil', discrete: 'discrete input', bit: 'bit' }
  const TBL: Record<Table, string> = { holding_register: 'holding register', input_register: 'input register', coil: 'coil', discrete_input: 'discrete input' }
  const SHORT: Record<NumberStyle, string> = {
    modicon: 'Modicon number, used as written', modicon_wire: 'Modicon-looking, but wire address',
    register1: '1-based register number', offset0: '0-based offset', hex0: '0-based hex address',
    abb_param16: 'ABB parameter gg.ii', abb_param32: 'ABB parameter, 32-bit ACx580', danfoss_param: 'Danfoss parameter gg-ii',
  }

  const stages = $('#forge-stages')
  const set = (k: string, html: string) => { for (const el of document.querySelectorAll(`[data-s="${k}"]`)) el.innerHTML = html }
  const tabs = $('#forge-tabs')

  const show = (i: number, animate = true) => {
    const ex = EXAMPLES[i]
    const pt = toPoint(ex.printed, ex.style, ex.dtype, ex.table)
    const addr = build(pt, ex.unit, ex.tcp ? 'mtcpip' : 'modbus', ex.tcp ?? null)
    const render = () => {
      set('doc', `<span class="mono">${esc(ex.printed)}</span><small>${esc(ex.device)}: “${esc(ex.docNote)}”</small>`)
      set('conv', `${esc(SHORT[ex.style])}<small>${esc(STYLES[ex.style])}</small>`)
      set('wire', `${esc(TBL[pt.table])} <span class="mono">${pt.offset}</span><small>${esc(KW[pt.dtype])}, offset from 0</small>`)
      set('addr', esc(addr).replace(/(:\/\/|\/)/g, '$1<wbr>'))  // only ever break between segments
      set('ref', esc(refName(`${ex.point}`, 'in')))
      set('disp', esc(displayName(ex.point, 'in')))
      set('note', esc(ex.note))
      stages.classList.remove('swap')
    }
    for (const [j, b] of [...tabs.children].entries()) b.setAttribute('aria-selected', String(i === j))
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) { stages.classList.add('swap'); setTimeout(render, 180) } else render()
  }
  EXAMPLES.forEach((ex, i) => {
    const b = document.createElement('button')
    b.type = 'button'; b.role = 'tab'; b.textContent = ex.tab
    b.addEventListener('click', () => { stop(); show(i) })
    tabs.append(b)
  })
  show(0, false)

  // gentle rotation through the examples until the visitor touches anything
  let cur = 0
  let timer: number | null = matchMedia('(prefers-reduced-motion: reduce)').matches ? null
    : window.setInterval(() => { cur = (cur + 1) % EXAMPLES.length; show(cur) }, 5200)
  function stop() { if (timer !== null) { clearInterval(timer); timer = null } }
  $('.forge').addEventListener('pointerdown', stop)
  $('.forge').addEventListener('focusin', stop)

  // ---------------------------------------------------------------- try your own
  const styleSel = $<HTMLSelectElement>('#o-style')
  for (const [k, v] of Object.entries(STYLES)) { const o = document.createElement('option'); o.value = k; o.textContent = v; styleSel.append(o) }
  styleSel.value = 'modicon'
  const own = () => {
    const raw = $<HTMLInputElement>('#o-raw').value
    const style = styleSel.value as NumberStyle
    const table = $<HTMLSelectElement>('#o-table').value as Table
    const dtype = $<HTMLSelectElement>('#o-dtype').value as DType
    const unit = $<HTMLInputElement>('#o-unit').value || '1'
    const out = $('#o-out')
    try {
      const pt = toPoint(raw, style, dtype, table)
      const addr = build(pt, unit)
      out.innerHTML = `<span class="addr">${esc(addr)}</span><br><span class="note">${esc(TBL[pt.table])}, offset ${pt.offset} from 0, ${esc(KW[pt.dtype])}</span>`
    } catch (e) {
      out.innerHTML = `<span class="err">${esc((e as Error).message)}</span>`
    }
  }
  for (const id of ['#o-raw', '#o-style', '#o-table', '#o-dtype', '#o-unit']) $(id).addEventListener('input', own)
  own()

  // ---------------------------------------------------------------- diagnosis demo
  const num = (s: string) => { const t = s.replace(/[,\s]/g, ''); return t === '' || isNaN(+t) ? null : +t }
  const diag = () => {
    const hs = diagnose(num($<HTMLInputElement>('#d-obs').value), num($<HTMLInputElement>('#d-exp').value), $<HTMLSelectElement>('#d-type').value,
      { errorText: $<HTMLInputElement>('#d-err').value, neighbours: { 'Mains frequency (typical)': 50, 'Phase voltage (typical)': 235, 'Line voltage (typical)': 410 } })
    $('#diag-out').innerHTML = hs.slice(0, 3).map(h => `<div class="hyp"><span class="pct">${Math.round(h.score * 100)}%</span>
      <h3>${esc(h.cause)}</h3><p>${esc(h.explanation)}</p><p><b>Fix:</b> ${esc(h.fix)}</p>${h.device_wide ? '<p class="wide">Affects the whole device, not just this point</p>' : ''}</div>`).join('')
      || '<p class="note" style="padding-top:16px">Enter a value to see the likely cause.</p>'
  }
  for (const id of ['#d-obs', '#d-exp', '#d-type', '#d-err']) $(id).addEventListener('input', diag)
  $('#diag-form').addEventListener('submit', e => e.preventDefault())
  for (const b of document.querySelectorAll<HTMLButtonElement>('.presets button')) b.addEventListener('click', () => {
    const [o, x, t, err] = b.dataset.p!.split('|')
    $<HTMLInputElement>('#d-obs').value = o; $<HTMLInputElement>('#d-exp').value = x
    $<HTMLSelectElement>('#d-type').value = t; $<HTMLInputElement>('#d-err').value = err
    diag()
  })
  diag()

  // ---------------------------------------------------------------- library bars
  const max = Math.max(...summary.categories.map(c => Number(c[1])))
  $('#cat-bars').innerHTML = summary.categories.map(([name, n]) =>
    `<div class="barrow"><span>${esc(String(name))}</span><span class="track"><span class="fill" style="display:block;width:${(Number(n) / max * 100).toFixed(1)}%"></span></span><span class="c">${n}</span></div>`).join('')
}
