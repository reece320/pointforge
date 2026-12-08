// Document intake: PDFs (text or scanned), photos, spreadsheets -> text chunks / images for extraction.
import * as XLSX from 'xlsx'

export interface Source { name: string; kind: 'pdf' | 'image' | 'sheet' | 'text'; pages?: { n: number; text: string }[]; images?: Blob[]; text?: string; pageCount?: number; file: File; scanned?: boolean }

async function pdfjs() {
  const lib = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  lib.GlobalWorkerOptions.workerSrc = worker
  return lib
}

export async function readSource(file: File, onProgress?: (msg: string) => void): Promise<Source> {
  const name = file.name
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (ext === 'pdf' || file.type === 'application/pdf') {
    const lib = await pdfjs()
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages: { n: number; text: string }[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      onProgress?.(`Reading ${name}: page ${i} of ${doc.numPages}`)
      const page = await doc.getPage(i)
      const tc = await page.getTextContent()
      // rebuild lines from text items using their y position
      const rows = new Map<number, { x: number; s: string }[]>()
      for (const it of tc.items as { str: string; transform: number[] }[]) {
        if (!it.str?.trim()) continue
        const y = Math.round(it.transform[5] / 3)
        ;(rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str })
      }
      const text = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map(c => c.s).join('  ')).join('\n')
      pages.push({ n: i, text })
    }
    const chars = pages.reduce((n, p) => n + p.text.length, 0)
    return { name, kind: 'pdf', pages, pageCount: doc.numPages, file, scanned: chars < 150 * doc.numPages }
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || file.type.startsWith('image/')) return { name, kind: 'image', images: [file], file }
  if (['xlsx', 'xls', 'xlsm', 'csv', 'ods'].includes(ext)) {
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' })
    const text = wb.SheetNames.map(s => `### Sheet: ${s}\n${XLSX.utils.sheet_to_csv(wb.Sheets[s], { blankrows: false })}`).join('\n\n')
    return { name, kind: 'sheet', text, file }
  }
  if (['txt', 'tsv'].includes(ext)) return { name, kind: 'text', text: await file.text(), file }
  throw new Error(`${name}: use PDF, a photo (JPG/PNG), XLSX/XLS/CSV or TXT. Save Word documents as PDF first.`)
}

/** Render chosen PDF pages to JPEG blobs (about 1.4 MP each) for scanned documents. */
export async function renderPages(src: Source, pages: number[], onProgress?: (msg: string) => void): Promise<Blob[]> {
  const lib = await pdfjs()
  const doc = await lib.getDocument({ data: new Uint8Array(await src.file.arrayBuffer()) }).promise
  const out: Blob[] = []
  for (const n of pages) {
    onProgress?.(`Rendering page ${n}`)
    const page = await doc.getPage(n)
    const vp0 = page.getViewport({ scale: 1 })
    const scale = Math.sqrt(1.4e6 / (vp0.width * vp0.height))
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport: vp }).promise
    out.push(await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('render failed')), 'image/jpeg', 0.85)))
  }
  return out
}

export function parsePages(spec: string, max: number): number[] {
  if (!spec.trim()) return Array.from({ length: max }, (_, i) => i + 1)
  const out = new Set<number>()
  for (const part of spec.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part)
    if (!m) continue
    const a = +m[1], b = m[2] ? +m[2] : a
    for (let i = Math.max(1, a); i <= Math.min(max, b); i++) out.add(i)
  }
  return [...out].sort((x, y) => x - y)
}

/** Split text into chunks under `limit` characters, on page boundaries. */
export function chunkPages(pages: { n: number; text: string }[], limit = 60000): string[] {
  const chunks: string[] = []
  let cur = ''
  for (const p of pages) {
    const block = `\n--- page ${p.n} ---\n${p.text}`
    if (cur && cur.length + block.length > limit) { chunks.push(cur); cur = '' }
    cur += block.slice(0, limit)
  }
  if (cur.trim()) chunks.push(cur)
  return chunks
}

/** Delimited text (pasted from a PDF table or spreadsheet) -> rows of cells. */
export function parseDelimited(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim())
  if (!lines.length) return []
  const tab = lines.some(l => l.includes('\t'))
  if (tab) return lines.map(l => l.split('\t').map(c => c.trim()))
  if (lines.filter(l => l.includes(',')).length > lines.length / 2) {
    const wb = XLSX.read(text, { type: 'string' })
    return (XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, blankrows: false }) as string[][]).map(r => r.map(c => String(c ?? '').trim()))
  }
  return lines.map(l => l.trim().split(/\s{2,}|\s*\|\s*/).map(c => c.trim()))
}
