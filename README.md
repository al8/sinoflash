# SinoFlash

Speak-to-answer Mandarin flashcards (Traditional + Simplified). V1 runs locally as a PWA.
See [FEATURES.md](FEATURES.md) for what it does and [PLAN.md](PLAN.md) for build checkpoints.

## Run

```sh
npm install
npm run app        # the real app: http://localhost:5173 (your words live here)
```

`npm run app` builds the app and serves it at port 5173. Open it in Chrome and install it
(⊕ in the address bar) to get an app window that also works offline. Use Chrome or Safari
(Firefox has no speech recognition).

Browser data is tied to the exact address, so the ports are fixed:

|                   | Address                 | Data                                        |
| ----------------- | ----------------------- | ------------------------------------------- |
| `npm run app`     | http://localhost:5173   | your words and history                      |
| `npm run dev`     | http://localhost:5174   | separate test data (hot reload, no offline) |
| `npm run app:lan` | https://\<mac-ip\>:5175 | the phone's own data                        |

To copy data between them (or to another browser or computer), use Settings → Data →
Export backup, then Restore on the other one.

### On a phone (same Wi-Fi)

```sh
npm run app:lan    # the phone's app over HTTPS with a self-signed cert, port 5175
npm run dev:lan    # or the dev server over HTTPS, port 5174 (stop plain `dev` first)
```

`app:lan` has its own port, so it runs alongside the Mac's app at 5173. Open the
`https://<mac-ip>:5175` URL Vite prints, accept the certificate warning, then allow the
microphone. Phone data is separate from the Mac's: restore a backup file to copy it over. The
address includes the Mac's IP, so if the router gives the Mac a new one, the phone sees an
empty app until the old IP is back (make a backup).

## Scripts

| Script                      | What it does                                        |
| --------------------------- | --------------------------------------------------- |
| `npm test`                  | Unit/component tests (Vitest)                       |
| `npm run typecheck`         | TypeScript check                                    |
| `npm run lint`              | oxlint                                              |
| `npm run format`            | Prettier                                            |
| `npm run app`               | Build, then serve the real app (port 5173)          |
| `npm run dev`               | Development server (port 5174)                      |
| `npm run build` / `preview` | Production build / serve the last build (port 5173) |
