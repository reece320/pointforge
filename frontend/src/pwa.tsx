// Offline app support. Registers the service worker (not inside claude.ai, which refuses them),
// asks the browser to keep this site's storage, and tells the user when an update is ready.
import { useEffect, useState } from 'react'

type Updater = (reload?: boolean) => Promise<void>

export function usePwa() {
  const [needRefresh, setNeedRefresh] = useState(false)
  const [offlineReady, setOfflineReady] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [update, setUpdate] = useState<Updater | null>(null)

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  useEffect(() => {
    if (window.claude || !('serviceWorker' in navigator) || import.meta.env.DEV) return
    // keep jobs from being cleared when the device is short of space
    navigator.storage?.persist?.().catch(() => undefined)
    import('virtual:pwa-register').then(({ registerSW }) => {
      const fn = registerSW({
        immediate: true,
        onNeedRefresh: () => setNeedRefresh(true),
        onOfflineReady: () => setOfflineReady(true),
        // check for a new version every hour while the app stays open
        onRegisteredSW: (_url, reg) => { if (reg) setInterval(() => reg.update().catch(() => undefined), 3600_000) },
      })
      setUpdate(() => fn)
    }).catch(() => undefined)
  }, [])

  return { needRefresh, offlineReady, online, applyUpdate: () => update?.(true), dismissReady: () => setOfflineReady(false) }
}

export function PwaBanner() {
  const p = usePwa()
  if (p.needRefresh) return <div className="pwa-bar" role="status">A new version of PointForge is ready. Your jobs are kept.
    <button className="btn sm primary" onClick={() => p.applyUpdate()}>Update now</button></div>
  if (p.offlineReady) return <div className="pwa-bar" role="status">PointForge now works offline on this device.
    <button className="btn sm" onClick={p.dismissReady}>OK</button></div>
  if (!p.online) return <div className="pwa-bar off" role="status">Offline. Everything still works; jobs are saved on this device.</div>
  return null
}
