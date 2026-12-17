/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// Fixed ports: IndexedDB data is tied to the exact origin (protocol + host + port), so neither
// URL may drift. The real app (`npm run app`: built, installable, offline) is at 5173, where
// your data lives; development (`npm run dev`) is at 5174 with its own test data, so the
// app's service worker never takes over dev pages. The phone's copy of the app
// (`npm run app:lan`, HTTPS on the Wi-Fi) has its own port, 5175, so it can run alongside the
// Mac's. A backup file copies data between them.
const APP_PORT = 5173
const DEV_PORT = 5174
const LAN_APP_PORT = 5175

// iOS Safari drops HTTP/2 connections to the self-signed LAN server ("the network connection
// was lost"). Vite always serves HTTPS as HTTP/2 (with HTTP/1.1 allowed), so offer only
// HTTP/1.1 when each TLS connection is negotiated. ALPN list format: length byte + name.
function http1Only(): Plugin {
  const alpn = Buffer.from([8, ...Buffer.from('http/1.1')])
  return {
    name: 'sinoflash:lan-http1-only',
    configurePreviewServer(server) {
      if (server.httpServer)
        (server.httpServer as unknown as { ALPNProtocols: Buffer }).ALPNProtocols = alpn
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // The `lan` mode serves HTTPS on the Wi-Fi so a phone can use the mic.
    ...(mode === 'lan' ? [basicSsl(), http1Only()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SinoFlash',
        short_name: 'SinoFlash',
        description: 'Speak-to-answer Mandarin flashcards',
        lang: 'zh-Hant',
        theme_color: '#fffaf5', // index.html overrides per light/dark mode
        background_color: '#fffaf5',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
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
  // The phone build gets its own folder, so rebuilding it never disturbs the Mac app's files.
  build: { outDir: mode === 'lan' ? 'dist-lan' : 'dist' },
  server: { port: DEV_PORT, strictPort: true },
  preview: {
    port: mode === 'lan' ? LAN_APP_PORT : APP_PORT,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
}))
