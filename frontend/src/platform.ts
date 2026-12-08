// Platform layer. When hosted as a claude.ai artifact the page gets `db` (shared + per-user storage),
// `user`, `sample` (Claude, for datasheet extraction) and `downloads`. Anywhere else (local dev,
// internal server) it falls back to localStorage and normal browser downloads.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any

declare global {
  interface Window { claude?: { use(name: string): Promise<Any> } }
}

const use = async (name: string): Promise<Any> => {
  try { return window.claude ? await window.claude.use(name) : null } catch { return null }
}

let _db: Promise<Any> | null = null
let _user: Promise<Any> | null = null
export const getDb = () => (_db ??= use('db'))
export const getUser = () => (_user ??= use('user'))
export const getSample = () => use('sample')
export const getDownloads = () => use('downloads')

export async function userId(): Promise<string | null> {
  const u = await getUser()
  if (!u) return null
  try { return await u.id() } catch { return null }
}

export async function canLead(): Promise<boolean> {
  const u = await getUser()
  if (!u) return true // local/self-hosted: no roles
  try { return !!(await u.canEdit()) } catch { return false }
}

// ------------------------------------------------------------------ local fallback store
const LS = 'pointforge:'
const lsGet = (k: string) => { try { return JSON.parse(localStorage.getItem(LS + k) ?? 'null') } catch { return null } }
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(LS + k, JSON.stringify(v)) } catch { /* storage may be unavailable */ } }

type Listener<T> = (rows: T[], meta: { fromCache: boolean; error?: string }) => void
const localListeners: Record<string, Set<Listener<Any>>> = {}

function localCollection<T extends { id: string }>(key: string) {
  const read = (): T[] => lsGet(key) ?? []
  const emit = () => localListeners[key]?.forEach(l => l(read(), { fromCache: false }))
  return {
    subscribe(l: Listener<T>) {
      (localListeners[key] ??= new Set()).add(l)
      setTimeout(() => l(read(), { fromCache: false }), 0)
      return () => localListeners[key].delete(l)
    },
    async put(row: T) { const rows = read().filter(r => r.id !== row.id); rows.push(row); lsSet(key, rows); emit() },
    async remove(id: string) { lsSet(key, read().filter(r => r.id !== id)); emit() },
  }
}

export interface Coll<T extends { id: string }> {
  subscribe(l: Listener<T>): () => void
  put(row: T): Promise<void>
  remove(id: string): Promise<void>
  mode: 'shared' | 'private' | 'local'
}

/** A collection of documents. `scope` private = this viewer only (data/users/<id>/...). */
export async function collection<T extends { id: string }>(name: string, scope: 'shared' | 'private'): Promise<Coll<T>> {
  const db = await getDb()
  const uid = scope === 'private' ? await userId() : null
  if (!db || (scope === 'private' && !uid)) return { ...localCollection<T>(`${scope}:${name}`), mode: 'local' }
  // private jobs live in the viewer's own collection, tagged with `kind`
  const path = scope === 'private' ? `data/users/${uid}` : name
  const col = db.collection(path)
  const q = scope === 'private' ? col.where('kind', '==', name) : col
  return {
    mode: scope,
    subscribe(l: Listener<T>) {
      let done = false
      const timer = setTimeout(() => { if (!done) l([], { fromCache: true, error: 'Shared data is taking a while to load.' }) }, 10000)
      const unsub = q.onSnapshot((snap: Any) => {
        if (!snap.metadata.fromCache) { done = true; clearTimeout(timer) }
        l(snap.docs.map((d: Any) => ({ ...(d.data() as T) })), { fromCache: snap.metadata.fromCache })
      }, (e: Any) => { done = true; clearTimeout(timer); l([], { fromCache: false, error: e?.code ?? 'unavailable' }) })
      return () => { clearTimeout(timer); unsub() }
    },
    async put(row: T) { await col.doc(row.id).set(JSON.parse(JSON.stringify({ ...row, kind: name }))) },
    async remove(id: string) { await col.doc(id).delete() },
  }
}

// ------------------------------------------------------------------ downloads
export async function saveFile(filename: string, data: Blob | string): Promise<'saved' | 'declined' | 'error'> {
  const dl = await getDownloads()
  if (dl) {
    try { await dl.save({ filename, data }); return 'saved' } catch (e: Any) { return e?.code === 'declined' ? 'declined' : 'error' }
  }
  try {
    const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = filename; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    return 'saved'
  } catch { return 'error' }
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch {
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok
    } catch { return false }
  }
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const nowIso = () => new Date().toISOString()
