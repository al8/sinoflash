/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// Fixed port: IndexedDB data is tied to the exact origin (protocol + host + port),
// so the dev URL must never drift to another port.
const PORT = 5173

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // `npm run dev:lan` serves HTTPS on the LAN so a phone can use the mic.
    ...(mode === 'lan' ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'SinoFlash',
        short_name: 'SinoFlash',
        description: 'Speak-to-answer Mandarin flashcards',
        lang: 'zh-Hant',
        theme_color: '#fffaf5', // index.html overrides per light/dark mode
        background_color: '#fffaf5',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // The dictionary chunk (~9 MB) is too big to precache with the app shell. Cache it the
        // first time the Library loads it; its hashed name means a cached copy never goes stale.
        globIgnores: ['**/dictionary-*.js'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/dictionary-.*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'dictionary', expiration: { maxEntries: 2 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Large JSON (the dictionary) parses much faster as JSON.parse('…') than as a JS literal.
  json: { stringify: true },
  server: { port: PORT, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
}))
