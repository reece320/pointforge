// Facts for the website, computed from the built device library (never typed by hand).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const lib = JSON.parse(readFileSync(new URL('../../frontend/public/data/library.json', import.meta.url), 'utf8'))
const D = lib.devices, P = D.flatMap(d => d.points)
const count = (xs, f) => xs.reduce((m, x) => (m[f(x)] = (m[f(x)] ?? 0) + 1, m), {})
const cats = Object.entries(count(D, d => d.category)).sort((a, b) => b[1] - a[1])
const out = {
  devices: D.length, points: P.length, manufacturers: new Set(D.map(d => d.manufacturer)).size,
  status: count(P, p => p.status), blocked: P.filter(p => p.blocked).length,
  wordOrder: count(D, d => d.word_order.value), thirtyTwoBit: P.filter(p => ['uint32', 'int32', 'float32'].includes(p.dtype)).length,
  categories: cats.slice(0, 8).concat(cats.length > 8 ? [['Other', cats.slice(8).reduce((n, c) => n + c[1], 0)]] : []),
  makers: Object.entries(count(D, d => d.manufacturer)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(m => m[0]),
}
// validation rules the app implements, and the Python/browser parity cases
const rules = new Set()
const walk = dir => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/'(V\d\d)'/g)) rules.add(m[1]) } }
walk(new URL('../../frontend/src', import.meta.url).pathname)
out.rules = rules.size
const cases = JSON.parse(readFileSync(new URL('../../shared/engine_cases.json', import.meta.url), 'utf8'))
out.parity = (cases.parse ?? []).length
writeFileSync(new URL('../src/summary.json', import.meta.url), JSON.stringify(out, null, 1))
console.log(`summary: ${out.devices} devices, ${out.points} points`)
