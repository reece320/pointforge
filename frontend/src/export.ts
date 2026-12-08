// Schedule exports: XLSX (one sheet per program + checklist + logic notes) and CSV.
import * as XLSX from 'xlsx'
import type { Program } from './engine/types'

const HEAD = ['#', 'Microblock', 'Display name', 'Ref name', 'Address', 'Units', 'Logic note (scaling in logic)', 'Library status', 'Issues']

export function programRows(p: Program) {
  return p.points.map((g, i) => [i + 1, g.microblock, g.display, g.ref, g.address, g.units, g.logic, g.status,
    g.issues.filter(x => x.sev !== 'info').map(x => `${x.rule}: ${x.msg}`).join(' | ')])
}

export function scheduleXlsx(jobName: string, programs: Program[], checklist: { title: string; items: string[] }[]): Blob {
  const wb = XLSX.utils.book_new()
  const summary = [['Job', jobName], ['Generated', new Date().toLocaleString()], [], ['Program display', 'Program ref', 'Location', 'Device', 'Controller / port', 'Points']]
  for (const p of programs) summary.push([p.display, p.ref, p.location, p.device, `${p.controller} / ${p.port}`, String(p.points.length)])
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary')
  const used = new Set<string>()
  for (const p of programs) {
    let name = p.ref.slice(0, 31)
    for (let i = 2; used.has(name); i++) name = `${p.ref.slice(0, 28)}_${i}`
    used.add(name)
    const ws = XLSX.utils.aoa_to_sheet([[p.display], [p.location], [], HEAD, ...programRows(p)])
    ws['!cols'] = [{ wch: 4 }, { wch: 10 }, { wch: 30 }, { wch: 30 }, { wch: 34 }, { wch: 8 }, { wch: 40 }, { wch: 14 }, { wch: 60 }]
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const cl: string[][] = [['Device / driver setup checklist']]
  for (const s of checklist) { cl.push([]); cl.push([s.title]); s.items.forEach(i => cl.push(['', i])) }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cl), 'Setup checklist')
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }

export function scheduleCsv(programs: Program[]): string {
  const rows = [['Program', 'Program ref', ...HEAD]]
  for (const p of programs) for (const r of programRows(p)) rows.push([p.display, p.ref, ...r.map(String)])
  return rows.map(r => r.map(csvCell).join(',')).join('\n')
}

export function scheduleTsv(p: Program): string {
  return [HEAD.slice(1, 5).join('\t'), ...p.points.map(g => [g.microblock, g.display, g.ref, g.address].join('\t'))].join('\n')
}
