/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

/** The commit being built (short hash, "+" if there are uncommitted changes), for Settings →
 * About; empty outside a git checkout. */
function gitCommit(): string {
  try {
    const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== ''
    return hash + (dirty ? '+' : '')
  } catch {
    return ''
  }
}

// Fixed ports: IndexedDB data is tied to the exact origin (protocol + host + port), so neither
// URL may drift. The real app (`npm run app`: built, installable, offline) is at 5173, where
// your data lives; development (`npm run dev`) is at 5174 with its own test data, so the
// app's service worker never takes over dev pages. The phone's copy of the app
// (`npm run app:lan`, HTTPS on the Wi-Fi) has its own port, 5175, so it can run alongside the
// Mac's. A backup file copies data between them.
const APP_PORT = 5173
const DEV_PORT = 5174
const LAN_APP_PORT = 5175

// GitHub Pages (`npm run build:pages`, deployed by .github/workflows/pages.yml) serves the app
// from https://<user>.github.io/<repo>/, so that build lives under the repo's path.
const PAGES_BASE = `/${process.env.PAGES_REPO ?? 'sinoflash'}/`

// HTTPS for the phone (`lan` mode). With a certificate from mkcert in certs/ (`npm run
// lan:cert`; install mkcert's rootCA.pem on the phone once), iOS trusts the server, so the
// mic and offline mode work. Without one, fall back to basic-ssl's self-signed certificate,
// which iOS Safari refuses outright ("the network connection was lost").
const LAN_CERT = 'certs/lan.pem'
const LAN_KEY = 'certs/lan-key.pem'
const lanHttps =
  existsSync(LAN_CERT) && existsSync(LAN_KEY)
    ? { cert: readFileSync(LAN_CERT), key: readFileSync(LAN_KEY) }
    : undefined

// Phone diagnostics: the LAN build POSTs log lines to /__log (src/lib/remoteLog.ts); print
// them here, so speech problems on the phone show up in the Mac's terminal. Also serves
// /__speech-lab (scripts/speech-lab.html).
function phoneLog(): Plugin {
  return {
    name: 'sinoflash:phone-log',
    configurePreviewServer(server) {
      // A test page for trying ways of listening on the phone (not part of the app).
      server.middlewares.use('/__speech-lab', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(readFileSync('scripts/speech-lab.html'))
      })
      server.middlewares.use('/__log', (req, res) => {
        let body = ''
        req.on('data', (c: Buffer) => (body += c))
        req.on('end', () => {
          for (const line of body.split('\n')) if (line) console.log(`[phone] ${line}`)
          res.statusCode = 204
          res.end()
        })
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? PAGES_BASE : '/',
  plugins: [
    react(),
    // The `lan` mode serves HTTPS on the Wi-Fi so a phone can use the mic.
    ...(mode === 'lan' && !lanHttps ? [basicSsl()] : []),
    ...(mode === 'lan' ? [phoneLog()] : []),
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
        // start_url and scope default to `base`, so the installed app opens at the right path.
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
        // Server-only pages (/__speech-lab on the phone server) aren't the app.
        navigateFallbackDenylist: [/^\/__/],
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
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(Date.now()), // dev server: when it started
    __BUILD_COMMIT__: JSON.stringify(gitCommit()),
  },
  // Large JSON (the dictionary) parses much faster as JSON.parse('…') than as a JS literal.
  json: { stringify: true },
  // The phone and GitHub Pages builds get their own folders, so rebuilding them never disturbs
  // the Mac app's files.
  build: { outDir: mode === 'lan' ? 'dist-lan' : mode === 'pages' ? 'dist-pages' : 'dist' },
  server: { port: DEV_PORT, strictPort: true, https: mode === 'lan' ? lanHttps : undefined },
  preview: {
    port: mode === 'lan' ? LAN_APP_PORT : APP_PORT,
    strictPort: true,
    https: mode === 'lan' ? lanHttps : undefined,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
}))
