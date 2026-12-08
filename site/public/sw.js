// The app used to live here (/pointforge/) and moved to /pointforge/app/.
// This replaces the old app's service worker: it clears the old app's cache, removes itself and
// reloads open pages so they show the website. The app's own cache (under /app/) is left alone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.includes('workbox-precache') && !k.includes('/app/')) await caches.delete(k)
  await self.registration.unregister()
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url)
})()))
