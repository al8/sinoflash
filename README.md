# SinoFlash

Speak-to-answer Mandarin flashcards (Traditional + Simplified). A PWA that runs locally, or
hosted on GitHub Pages; either way your words stay in your own browser.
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

### Hosted on GitHub Pages

Every push to `main` runs [.github/workflows/pages.yml](.github/workflows/pages.yml): tests, then
`npm run build:pages`, then publishes to `https://<user>.github.io/<repo>/`. That build serves
from the repo's path (`base`, the router and the service worker all follow it) and copies
`index.html` to `404.html` so links like `/library` survive a refresh. One-time setup: repo
Settings → Pages → Source: **GitHub Actions**.

It's only static files: no server and no database. The hosted site is a new address, so it
starts empty; move your words there with Export backup → Restore. Each device keeps its own
copy.

### On a phone (same Wi-Fi)

iPhones refuse a self-signed certificate, so the phone server uses one from
[mkcert](https://github.com/FiloSottile/mkcert) that the phone is told to trust. One-time setup:

1. `brew install mkcert`, then `npm run lan:cert`. This makes a private certificate authority
   in `$(mkcert -CAROOT)` and a certificate for this Mac in `certs/` (git-ignored). Keep
   `rootCA-key.pem` private: anything signed with it is trusted by the phone.
2. AirDrop `rootCA.pem` (from `mkcert -CAROOT`, not the key) to the iPhone and install the
   profile: Settings → General → VPN & Device Management.
3. Settings → General → About → Certificate Trust Settings: turn on full trust for it.

Then:

```sh
npm run app:lan    # the phone's app at https://<mac-name>.local:5175 (alongside 5173)
npm run dev:lan    # or the dev server over HTTPS, port 5174 (stop plain `dev` first)
```

Open `https://<mac-name>.local:5175`. The name keeps working
when the router gives the Mac a new IP, so prefer it over the IP: the phone's data is tied to
the exact address. Phone data is separate from the Mac's: restore a backup to copy it over.
If the Mac can't reach the phone, allow the terminal app (e.g. VS Code) under System
Settings → Privacy & Security → Local Network. Without `certs/`, the server falls back to a
self-signed certificate (fine for desktop browsers, refused by iOS).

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
| `npm run build:pages`       | The GitHub Pages build, into `dist-pages/`          |
