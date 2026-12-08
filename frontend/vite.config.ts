import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' so the build works from any path (Cloudflare Pages, claude.ai artifact, internal server)
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Installable, offline app. Everything the app needs (code, pdf reader, device library, fonts)
    // is cached on first visit, so it works in plant rooms with no signal.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'PointForge',
        short_name: 'PointForge',
        description: 'Modbus points schedules for ALC WebCTRL, ready to type into EIKON.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#e7e4df',
        theme_color: '#171513',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,json,webmanifest}'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com', handler: 'StaleWhileRevalidate', options: { cacheName: 'font-css' } },
          { urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com', handler: 'CacheFirst', options: { cacheName: 'font-files', expiration: { maxEntries: 20, maxAgeSeconds: 365 * 86400 }, cacheableResponse: { statuses: [0, 200] } } },
        ],
      },
    }),
  ],
  server: { fs: { allow: ['..'] } },
  build: {
    chunkSizeWarningLimit: 2000, assetsInlineLimit: 0,
    // serve the pdf.js worker as .js: some static hosts don't send a JS type for .mjs
    rollupOptions: { output: { assetFileNames: (a: { name?: string }) => a.name?.endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]' } },
  },
  test: { environment: 'node' },
} as any)
