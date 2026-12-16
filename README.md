# SinoFlash

Speak-to-answer Mandarin flashcards (Traditional + Simplified). V1 runs locally as a PWA.
See [FEATURES.md](FEATURES.md) for what it does and [PLAN.md](PLAN.md) for build checkpoints.

## Run

```sh
npm install
npm run dev        # http://localhost:5173  (fixed port: browser data is tied to it)
```

Use Chrome or Safari (Firefox has no speech recognition).

### On a phone (same Wi-Fi)

```sh
npm run dev:lan    # HTTPS with a self-signed cert, also on port 5173
```

Stop `npm run dev` first (both use port 5173). Open the `https://<mac-ip>:5173` URL Vite prints, accept the
certificate warning, then allow the microphone. Phone data is separate from the Mac's.

## Scripts

| Script | What it does |
|---|---|
| `npm test` | Unit/component tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | oxlint |
| `npm run format` | Prettier |
| `npm run build` / `preview` | Production build / serve it (port 4173) |
