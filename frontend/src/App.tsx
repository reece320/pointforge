import { useEffect, useState } from 'react'
import { DataProvider, useData } from './data'
import { Toaster } from './ui/kit'
import { PwaBanner } from './pwa'
import Home from './pages/Home'
import Library from './pages/Library'
import JobPage from './pages/JobPage'
import NewDevice from './pages/NewDevice'
import Tools from './pages/Tools'
import Scope from './pages/Scope'

export function go(hash: string) { location.hash = hash }

function useHash() {
  const [h, setH] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const f = () => { setH(location.hash.slice(1)); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f)
  }, [])
  return h
}

const NAV: [string, string][] = [['jobs', 'Jobs'], ['library', 'Device library'], ['add-device', 'Add a device'], ['tools', 'Address tools'], ['scope', 'Project scope']]

function Shell() {
  const h = useHash()
  const d = useData()
  const section = h.startsWith('job-') ? 'jobs' : h.startsWith('device-') ? 'library' : (h || 'jobs')
  let page
  if (h.startsWith('job-')) page = <JobPage id={h.slice(4)} />
  else if (h.startsWith('device-')) page = <Library deviceId={h.slice(7)} />
  else if (h === 'library') page = <Library />
  else if (h === 'add-device') page = <NewDevice />
  else if (h === 'tools') page = <Tools />
  else if (h === 'scope') page = <Scope />
  else page = <Home />
  return <>
    <header className="top">
      <a className="brand" href="#jobs"><i aria-hidden="true" />PointForge</a>
      <nav className="nav">{NAV.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={section === k ? 'page' : undefined}>{l}</a>)}</nav>
      <span className="spacer" />
      <span className="st">{d.loading ? 'Loading library…' : `${d.devices.length} devices`} · {d.storage.jobs === 'local' ? 'saved on this device' : 'saved to your account'}</span>
    </header>
    <PwaBanner />
    <main>{d.error && <div className="panel" role="alert"><b>{d.error}</b></div>}{page}</main>
    <Toaster />
  </>
}

export default function App() {
  return <DataProvider><Shell /></DataProvider>
}
