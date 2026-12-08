import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data'
import { generate } from '../engine/schedule'
import type { Job } from '../engine/types'
import Setup from './job/Setup'
import Devices from './job/Devices'
import Preflight from './job/Preflight'
import Entry from './job/Entry'
import Commission from './job/Commission'

const STEPS = [['setup', 'Site & ports'], ['devices', 'Devices & points'], ['preflight', 'Pre-flight checks'], ['entry', 'Enter in EIKON'], ['commission', 'Commission & verify']] as const
export type Step = typeof STEPS[number][0]

export interface JobCtx { job: Job; update(fn: (j: Job) => Job): void }

export default function JobPage({ id }: { id: string }) {
  const d = useData()
  const stored = d.jobs.find(j => j.id === id)
  const [job, setJob] = useState<Job | null>(stored ?? null)
  const [step, setStep] = useState<Step>(() => { try { return (sessionStorage.getItem('pf-step-' + id) as Step) || 'devices' } catch { return 'devices' } })
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const pending = useRef<Job | null>(null)
  const saving = useRef(false)

  useEffect(() => { if (!job && stored) setJob(stored) }, [stored, job])
  useEffect(() => { try { sessionStorage.setItem('pf-step-' + id, step) } catch { /* ignore */ } }, [id, step])

  const flush = useCallback(async () => {
    if (saving.current || !pending.current) return
    saving.current = true
    const j = pending.current; pending.current = null
    try { await d.saveJob(j) } finally { saving.current = false; if (pending.current) flush() }
  }, [d])

  const update = useCallback((fn: (j: Job) => Job) => {
    setJob(prev => {
      if (!prev) return prev
      const next = { ...fn(prev), updated_at: new Date().toISOString() }
      pending.current = next
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, 700)
      return next
    })
  }, [flush])
  useEffect(() => () => { clearTimeout(timer.current); flush() }, [flush])

  const gen = useMemo(() => job ? generate(job, d.library) : null, [job, d.library])

  if (d.loading) return <p className="mut">{d.loading}</p>
  if (!job) return <div className="panel"><p>Job not found. It may have been deleted, or saved in another browser.</p><a className="btn" href="#jobs">Back to jobs</a></div>

  const errs = gen ? gen.issues.filter(i => i.sev === 'error').length + gen.programs.reduce((n, p) => n + p.issues.filter(i => i.sev === 'error').length + p.points.reduce((m, g) => m + g.issues.filter(i => i.sev === 'error').length, 0), 0) : 0
  const ctx: JobCtx = { job, update }
  return <>
    <a href="#jobs" className="small">← Jobs</a>
    <div className="row between" style={{ marginTop: 4 }}>
      <div><h1>{job.site || 'Untitled site'}</h1><p className="mut" style={{ margin: 0 }}>{[job.site, ...job.location].filter(Boolean).join(' / ')} · {job.instances.length} devices · {gen?.programs.reduce((n, p) => n + p.points.length, 0) ?? 0} points incl. spares</p></div>
      {errs > 0 ? <span className="b err">{errs} errors to fix</span> : job.instances.length > 0 ? <span className="b fv">No errors</span> : null}
    </div>
    <nav className="steps" aria-label="Job steps" style={{ marginTop: 14 }}>
      {STEPS.map(([k, l], i) => <button key={k} aria-current={step === k ? 'step' : undefined} onClick={() => setStep(k)}><span>{i + 1}</span>{l}</button>)}
    </nav>
    {step === 'setup' && <Setup {...ctx} next={() => setStep('devices')} />}
    {step === 'devices' && <Devices {...ctx} gen={gen!} next={() => setStep('preflight')} />}
    {step === 'preflight' && <Preflight {...ctx} gen={gen!} next={() => { update(j => ({ ...j, stage: 'entry' })); setStep('entry') }} />}
    {step === 'entry' && <Entry {...ctx} gen={gen!} next={() => { update(j => ({ ...j, stage: 'commissioning' })); setStep('commission') }} />}
    {step === 'commission' && <Commission {...ctx} gen={gen!} />}
  </>
}
