// App data: seed library (data/library.json) + shared custom devices, verifications and change requests,
// plus this technician's jobs. Exposed through React context.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Job, LibDevice, PointStatus } from './engine/types'
import { canLead, collection, type Coll } from './platform'

export interface VerificationRec { id: string; device_id: string; point_id: string; count: number; last_at: string; last_site: string; observed: string }
export interface ChangeReq { id: string; device_id: string; point_id: string | null; device_name: string; point_name: string; text: string; evidence: string; created_at: string; state: 'open' | 'applied' | 'dismissed' }
export type CustomDevice = LibDevice & { id: string }
export interface UpdatesFile { format: 'pointforge-updates'; version: 1; exported_at: string; from?: string; devices: CustomDevice[]; verifications: VerificationRec[]; changes: ChangeReq[] }
type JobDoc = Job

interface Ctx {
  loading: string | null
  seed: LibDevice[]
  library: Record<string, LibDevice>
  devices: LibDevice[]
  jobs: Job[]
  verifications: Record<string, VerificationRec>
  changes: ChangeReq[]
  storage: { jobs: string; shared: string }
  isLead: boolean
  saveJob(j: Job): Promise<void>
  deleteJob(id: string): Promise<void>
  saveDevice(d: LibDevice): Promise<void>
  deleteDevice(id: string): Promise<void>
  recordVerification(deviceId: string, pointId: string, observed: string, site: string): Promise<void>
  saveChange(c: ChangeReq): Promise<void>
  /** Updates made on this device, for a lead to commit to the repository (library_updates/). */
  exportUpdates(): UpdatesFile
  importUpdates(f: UpdatesFile): Promise<{ devices: number; verifications: number; changes: number }>
  error: string | null
}

const C = createContext<Ctx | null>(null)
export const useData = () => useContext(C)!

const STATUS_RANK: Record<PointStatus, number> = { draft: 0, reviewed: 1, field_verified: 2 }

export function DataProvider({ children }: { children: ReactNode }) {
  const [seed, setSeed] = useState<LibDevice[]>([])
  const [loading, setLoading] = useState<string | null>('Loading device library…')
  const [custom, setCustom] = useState<CustomDevice[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [vers, setVers] = useState<VerificationRec[]>([])
  const [changes, setChanges] = useState<ChangeReq[]>([])
  const [isLead, setLead] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [storage, setStorage] = useState({ jobs: 'local', shared: 'local' })
  const colls = useRef<{ jobs?: Coll<JobDoc>; devices?: Coll<CustomDevice>; vers?: Coll<VerificationRec>; changes?: Coll<ChangeReq> }>({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('./data/library.json')
        const total = Number(res.headers.get('content-length')) || 0
        const reader = res.body?.getReader()
        let text = ''
        if (reader) {
          const dec = new TextDecoder(); let got = 0
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            got += value.length; text += dec.decode(value, { stream: true })
            if (!cancelled) setLoading(`Loading device library… ${(got / 1e6).toFixed(1)} MB${total ? ` of ${(total / 1e6).toFixed(1)} MB` : ''}`)
          }
          text += dec.decode()
        } else text = await res.text()
        const lib = JSON.parse(text)
        if (!cancelled) { setSeed(lib.devices); setLoading(null) }
      } catch {
        if (!cancelled) { setLoading(null); setError('The device library could not be loaded. Reload to try again.') }
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const unsubs: (() => void)[] = []
    let cancelled = false
    ;(async () => {
      const [j, d, v, c, lead] = await Promise.all([
        collection<JobDoc>('jobs', 'private'), collection<CustomDevice>('devices', 'shared'),
        collection<VerificationRec>('verifications', 'shared'), collection<ChangeReq>('changes', 'shared'), canLead()])
      if (cancelled) return
      colls.current = { jobs: j, devices: d, vers: v, changes: c }
      setLead(lead)
      setStorage({ jobs: j.mode, shared: d.mode })
      unsubs.push(j.subscribe((rows, m) => { if (m.error && !rows.length) return; setJobs(rows) }))
      unsubs.push(d.subscribe(rows => setCustom(rows)))
      unsubs.push(v.subscribe(rows => setVers(rows)))
      unsubs.push(c.subscribe(rows => setChanges(rows)))
    })()
    return () => { cancelled = true; unsubs.forEach(u => u()) }
  }, [])

  const verifications = useMemo(() => Object.fromEntries(vers.map(v => [`${v.device_id}__${v.point_id}`, v])), [vers])

  const devices = useMemo(() => {
    // a device a lead has committed to the repository replaces this device's local copy
    const seedIds = new Set(seed.map(x => x.id))
    const all = [...seed, ...custom.filter(c => !seedIds.has(c.id)).map(c => ({ ...c, custom: true }))]
    // overlay field verifications recorded on site
    return all.map(d => {
      if (!vers.length) return d
      let changed = false
      const points = d.points.map(p => {
        const v = verifications[`${d.id}__${p.id}`]
        if (v && STATUS_RANK[p.status] < 2) { changed = true; return { ...p, status: 'field_verified' as const, evidence: [...p.evidence, `Verified on site ${v.count}x (last: ${v.last_site}, ${v.last_at.slice(0, 10)}, observed ${v.observed})`] } }
        return p
      })
      return changed ? { ...d, points } : d
    }).sort((a, b) => (a.manufacturer + a.name).toLowerCase().localeCompare((b.manufacturer + b.name).toLowerCase()))
  }, [seed, custom, verifications, vers.length])

  const library = useMemo(() => Object.fromEntries(devices.map(d => [d.id, d])), [devices])

  const ctx: Ctx = {
    loading, seed, library, devices, jobs: [...jobs].sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    verifications, changes, storage, isLead, error,
    async saveJob(job) { setJobs(js => [...js.filter(x => x.id !== job.id), job]); await colls.current.jobs?.put(job) },
    async deleteJob(id) { setJobs(js => js.filter(x => x.id !== id)); await colls.current.jobs?.remove(id) },
    async saveDevice(d) { await colls.current.devices?.put(JSON.parse(JSON.stringify({ ...d, custom: true }))) },
    async deleteDevice(id) { await colls.current.devices?.remove(id) },
    async recordVerification(deviceId, pointId, observed, site) {
      const id = `${deviceId}__${pointId}`
      const prev = verifications[id]
      await colls.current.vers?.put({ id, device_id: deviceId, point_id: pointId, count: (prev?.count ?? 0) + 1, last_at: new Date().toISOString(), last_site: site, observed })
    },
    async saveChange(c) { await colls.current.changes?.put(c) },
    exportUpdates() {
      const seedIds = new Set(seed.map(x => x.id))
      return { format: 'pointforge-updates', version: 1, exported_at: new Date().toISOString(),
        devices: custom.filter(x => !seedIds.has(x.id)), verifications: vers, changes: changes.filter(c => c.state === 'open') }
    },
    async importUpdates(f) {
      if (f?.format !== 'pointforge-updates') throw new Error('This is not a PointForge updates file.')
      const n = { devices: 0, verifications: 0, changes: 0 }
      for (const dv of f.devices ?? []) { await colls.current.devices?.put(dv); n.devices++ }
      for (const v of f.verifications ?? []) {
        const prev = verifications[v.id]
        await colls.current.vers?.put(prev ? { ...v, count: Math.max(prev.count, v.count), ...(prev.last_at > v.last_at ? { last_at: prev.last_at, last_site: prev.last_site, observed: prev.observed } : {}) } : v)
        n.verifications++
      }
      for (const c of f.changes ?? []) if (!changes.some(x => x.id === c.id)) { await colls.current.changes?.put(c); n.changes++ }
      return n
    },
  }
  return <C.Provider value={ctx}>{children}</C.Provider>
}
