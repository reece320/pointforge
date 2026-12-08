import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

// The public website. It reuses the app's address engine (../frontend/src/engine) so every
// demo on the page is the real thing. Built to the root of GitHub Pages; the app goes in /app/.

/** Fill {{facts}} in index.html from src/summary.json (written by scripts/summary.mjs from the library). */
function facts(): Plugin {
  return {
    name: 'pointforge-facts',
    transformIndexHtml(html) {
      const s = JSON.parse(readFileSync(new URL('./src/summary.json', import.meta.url), 'utf8'))
      const n = (x: number) => x.toLocaleString('en-AU')
      const d = new Date()
      const map: Record<string, string> = {
        devices: n(s.devices), points: n(s.points), makers: n(s.manufacturers), blocked: n(s.blocked),
        s_draft: n(s.status.draft ?? 0), s_reviewed: n(s.status.reviewed ?? 0), s_fv: n(s.status.field_verified ?? 0),
        wo_known: n((s.wordOrder.high_first ?? 0) + (s.wordOrder.low_first ?? 0)),
        rules: n(s.rules), parity: n(s.parity),
        maker_list: s.makers.slice(0, 12).join(', '),
        built: d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }),
      }
      return html.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in map)) throw new Error(`index.html: no fact named ${k}`); return map[k] })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [facts()],
  server: { fs: { allow: ['..'] } },
})
