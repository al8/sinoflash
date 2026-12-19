# SinoFlash — V1 Build Plan

The features are described in [FEATURES.md](FEATURES.md). Here is the order they get built in.

**Every checkpoint ends with:**

1. `npm test` passing,
2. a manual check in Chrome at `http://localhost:5173`,
3. a git commit,
4. a short report, then a wait for the go-ahead before the next checkpoint.

Mark each checkpoint `[x]` when it is done.

## Where things stand

- **Now:** All V1 checkpoints (CP0–CP8) are done and approved. **V2** (accounts, decks, share links on Neon) is planned below; V2-CP0 (Neon spike), CP1 (decks, local), CP2 (sign-in), CP3 (sync), CP4 (share links) and CP5 (polish) are done. Hosting on GitHub Pages is set up (`.github/workflows/pages.yml`, `npm run build:pages`); it goes live once the repo is pushed to GitHub and Pages is set to deploy from GitHub Actions.
- **Tag filters (Dec 17, 2026):** several picked tags now mean *any* of them on every page (two lessons together were showing 0 words); the Library has a Match Any · All switch for narrowing. `CardFilter.tagMatch` (absent = any); saved drill filters from before meant all, but they're only a record.
- **Next:** V1 wrap-up: a quick look in Safari on the Mac (optional if only Chrome is used). The rest of the iPhone checklist (read-aloud, Learn and drill with Mark correct, Home Screen, offline) is **deferred** (Dec 16, 2026); the phone setup is done, so `npm run app:lan` brings it back.
- **iPhone: no speech recognition in V1 (decided Dec 16, 2026).** The app loads on the phone at `https://<mac-name>.local:5175` (needed: VS Code allowed under macOS Local Network privacy, and a trusted mkcert certificate, since iOS refuses self-signed ones). But iOS Safari's recognizer can't support the drill, found with the phone diagnostics log and `scripts/speech-lab.html` (served at `/__speech-lab` by `app:lan`):
  - Stopping or aborting a listen (even after speech) breaks recognition for the whole tab: later listens "start" within ~5–150 ms (live ones take 0.35–2 s) and hear nothing. Waiting (30 s+), new recognizer objects and fresh iframes don't recover it; only a page reload does.
  - Reading aloud while listening plays silently and also breaks the listener.
  - What does work: listens that end on their own after speech; one `continuous` listener (a final result per word, ~1.7 s after speech stops; never times out when silent); opening or closing the mic (level meter) during it.
  - So the app turns recognition off on iPhone and iPad (`isIOS()` in `src/speech/recognizer.ts`): 🎤 buttons hide and drills use Mark correct / Skip. Read-aloud, Learn, the library and backups work. Revisit with a continuous-listener design (no read-aloud while listening) or a cloud speech service.

## Checkpoints

- [x] **CP0: Docs and repo**
      Git repo, `.gitignore`, `FEATURES.md`, `PLAN.md`.

- [x] **CP1: Scaffold and speech test** — built; **go/no-go on the PWA pending your device tests**
  - Vite + React + TypeScript on a fixed port (`5173`, `strictPort`), `vite-plugin-pwa`, Vitest, oxlint (the Vite template's default linter, used instead of ESLint) + Prettier.
  - App shell with Drill / Library / Stats pages.
  - `/settings/speech-test` page (kept as a permanent diagnostics tool, opened from Settings): recognize zh-TW / zh-CN; show the transcript, the alternative guesses, and their pinyin; play TTS; event log and latency.
  - Check results in Chrome and Safari on the Mac, and on the iPhone over the local network (`npm run dev:lan`). _Done in Chrome only; Safari and the iPhone are still to test._
  - **Go/no-go on the PWA platform before continuing.**
  - Added during testing:
    - samples with pinyin and meanings, ✓/✗ against the target,
    - mic picker + level meter (`useMic`, `MicMeter`),
    - echo-cancellation toggle for loopback tests,
    - reliable replay (`src/speech/tts.ts`),
    - recognition options: mode, on-device with model download + progress, target boost.
  - Mac result: **GO.** On-device + boost recognized everything, including 行 alone. The iPhone test is still open; iOS lacks these Chrome features, so it falls back to cloud recognition without boosting.
  - Note: the bundle is ~1.7 MB because opencc-js ships its full conversion dictionary; trim this in CP8.

- [x] **CP1b: Settings page shell**
  - Settings in the navigation, replacing Speech test; the speech test is opened from Settings → Diagnostics.
  - Each later checkpoint adds its own settings: speech in CP4, display and drill in CP6, data in CP8, About in CP2.

- [x] **CP2: Data layer and dictionary**
  - Dexie schema v1 (`src/db/db.ts`): cards (UUID, `updatedAt`, soft-delete `deletedAt`), sessions, results, settings. `navigator.storage.persist()` requested at startup.
  - `src/db/`: card CRUD, filters (tags; text over hanzi, toneless pinyin incl. Taiwan, meaning), tag counts, duplicate check; sessions and results; `tally()` for correct/skipped/fast/manual(/partial, added in CP4) counts; per-card stats; settings with defaults.
  - Dictionary: `scripts/build-dictionary.ts` → `src/data/dictionary.json` (CC-CEDICT minus proper nouns, ~102k entries) + `src/data/README.md`. `src/lib/dictionary.ts` lazy-loads it and looks words up in either script, returning readings most likely first. `src/lib/pinyinNumbers.ts` converts numbered pinyin to tone marks.
  - Settings → About: version and attribution.
  - 50 tests (DB via fake-indexeddb, real dictionary lookups, pinyin conversion).
  - Changes from the plan:
    - The dictionary is the whole of CC-CEDICT minus proper nouns, not an HSK subset, because the subset missed 你好.
    - Only whole-word Taiwan readings are used. 行's Taiwan _xìng_ applies to one sense only, so it isn't used as the card's reading.

- [x] **CP3: Library and adding words** — approved
  - Card list with aligned columns (script and variant from settings), search (hanzi, toneless pinyin incl. Taiwan, meaning), tag filter chips with counts, empty state.
  - Add/edit form: type either script → dictionary fills simplified, traditional, pinyin, Taiwan pinyin and a short meaning; a picker for multiple readings (行 xíng / háng); fallback to OpenCC + pinyin-pro for phrases not in the dictionary; duplicate warning; tags with suggestions; notes; 🔊 hear it; Save & add another (Enter); delete with Undo.
  - Bulk import: paste lines or CSV/TSV (`hanzi, meaning, tag1;tag2`), "tags for every word", preview table with editable pinyin/meaning, reading picker, flags for already-in-library / repeated / not-in-dictionary / no meaning.
  - Dictionary chunk is cached on first use (too big to precache); JSON parsed via `JSON.parse` for speed.
  - Changes from the review:
    - TTS voices are picked explicitly everywhere (`src/speech/voices.ts`, `useSpeakCard`): Chrome's default for zh-TW was the low-quality "Eddy". Pulled forward from CP4.
    - 🔊 hear-it button next to the hanzi in each list row: shown on hover or keyboard focus, always shown on touch screens; plays without opening the card.
    - Both scripts shown as `简 / 繁` (slash instead of a dot).
    - Shorter auto-filled meanings (`shortMeaning`): CC-CEDICT's notes in brackets are dropped, and senses stop at about 30 characters (at least 1, at most 3). Existing cards were re-shortened once. In the list, a meaning too long for the row is cut off with "…" and shown in full on hover.

- [x] **CP4: Speech and matching** — approved
  - `src/speech/recognizer.ts`: `SpeechRecognizer` interface + Web Speech implementation. One utterance per listen (ends after silence); on-device, boosting (on-device only), `quality` and the chosen mic, each feature-detected and reported as `applied`; `onResult` as soon as the final result arrives, `onEnd` exactly once with a reason (`result`, `no-speech`, `no-result`, `error`, `aborted`). On-device model status/download.
  - `src/lib/match.ts`: same characters (either script, punctuation ignored) → correct; otherwise the heard characters' possible readings must spell the card's pinyin. Lenient ignores tones and accepts Taiwan or Mainland; strict needs the variant's tones (a neutral-tone syllable on the card accepts any tone; tone changes like 不 bú are allowed). Characters with several readings use any of them. Digits are read as Chinese numbers. Returns the matching alternative and the heard pinyin, plus which characters were right for wrong answers (aligned so a missing/extra character doesn't shift the rest) and whether it was partly right.
  - After review: for cards of 2+ characters, wrong words before the answer are forgiven (the answer may end the transcript; `falseStart` flags it, and the drill scores it `correct`, never `correct-fast`); anything after it is still wrong. Single characters must be said alone.
  - New result `incorrect-partial` (Skip/Say after a partly-right try); `tally()` counts it as skipped and reports `partial` separately. The speech test shows ◐ with the right characters in green bold.
  - `useOnDeviceModel` (status + download with polling), `MicPicker`; the chosen mic is saved in settings and shared by every page (falls back to another mic if it's unplugged).
  - Settings → Speech: Mandarin variant, on-device recognition + model download, boost, tones, microphone with meter, read-aloud voice (best available or a choice for the variant) with Test, speed.
  - The speech test page uses the recognizer, matcher, model hook and mic picker.
  - Voice selection was done in CP3. A saved voice now only applies to its own variant.
  - 91 tests (matcher, recognizer with a fake browser recognizer, settings).

- [x] **CP5: Learn mode** (untracked) — approved
  - Browse cards from a filter (search + tags; result-based filters come with CP7), in card-number order; previous / next (Next button and swipe reveal the answer first, as 👁 Show; → goes straight on); 🎤 Say it and advance toggle (replaced ⏭ Auto-advance on Dec 17, 2026: off when Learn opens; while on it listens on each card and moves on 3 s after a correct answer, shown as Next filling up with red; any button or key cancels); 🔀 Shuffle toggle by Slow (S key; seeded, starting from the current card; off returns to the order added on the same card); hanzi first, tap or Enter to reveal pinyin, meaning and notes.
  - Play and 🐢 Slow (0.5× the read-aloud speed); `PronunciationTester` (keeps listening and grading until stopped, last result stays; ✓/✗, what was heard, right characters green and bold on the card via `CardHanzi`, input selector + level meter; pauses while audio plays, then carries on). Both components are ready for the drill's Say view.
  - **Passive learning** (renamed from auto-play; `src/lib/autoPlay.ts`): Chinese → pause → reveal + English meaning → pause → Chinese → pause → next card. ▶/⏸; previous/next jump while playing and continue from there. Follows Shuffle mid-run (continues after the current card's new place). 🔁 **Loop** toggle next to it: starts over at the end (reshuffles each round when Shuffle is on); off, it stops at the end. Wake Lock while playing; tester and mic off. `speak()` now resolves when speech ends (with a watchdog for Chrome's missing `end`).
  - Settings → Learn: pause between cards (0.5–5 s, default 1 s; within a card 60% after the Chinese, 30% after the meaning), English voice (best available or a choice) with Test.
  - Keys: Space play, Enter show (the answer can't be hidden again on that card), ←/→.
  - After review: listening starts with each card; a correct answer, Play or Slow reveal the card; "next" / "previous" (or 下一個 / 上一個) navigate by voice (`src/lib/voiceCommands.ts`), and 不知道 reveals the card and plays it slowly once; prev/next wrap round; card actions centred.
  - `TagFilter` shared with the Library.

- [x] **CP6: Drill** — approved
  - Build a session from a filter, with order (random / card-number order; weakest first in CP7) and length options.
  - Card display (Simplified / Traditional / Both). The card appears at once; its clock (and the correct-fast window) starts when the mic is capturing, with a draining fast-window bar.
  - Continuous listening (reuse `PronunciationTester`, with its button and mic chip hideable), unlimited retries, mic paused while audio plays. Wake Lock during a session.
  - Voice commands: "next", "skip", 不知道 → Skip (unless it's the card); "previous" ignored.
  - Keys: Space pause/resume, ← back, → forward/Resume; result actions are buttons only.
  - **Two modes** (Set / Timed switch, remembered): Set = order + length; Timed = duration 30 / 60 / 90 s or custom seconds, always shuffled, reshuffles if the cards run out, countdown (stops for Pause, Say, Back and mic start-up), score = correct in the time. Sessions store `timedSeconds`.
  - **Setup card**: 🔍 filter (search + tags, folded on phones), order, length 10 / 20 / 50 / All, matching count, ▶ Start drill; remembers the last choices. Plus a **mic check**: 🎤 listening button, mic chip and an ungraded result line ("heard …").
  - **Layout (thumb bar)**: top row = counter · live score · ■ End; card with ‹ Back edge + fast bar; under it only the result line (small pulsing dot while listening; ✓ Mark correct anyway after a wrong try); bottom bar = ↷ Skip · ( ⏸ Pause ) · 🔊 Say. The 🎤 button + mic chip appear only on errors (no mic access, recognition error, mic not capturing within 5 s).
  - One result per card: `correct-fast` (first try, clean — no forgiven false start — started speaking within 3 s of the mic capturing, so long phrases aren't penalized), `correct`, `correct-manual` (**Mark correct anyway**, after the first try), `incorrect-partial` (**Skip** or **Say** after a try with some characters right), `skip` (**Skip** or **Say** otherwise). Wrong tries show the right characters in green bold; wrong ones unchanged.
  - Correct, Mark correct anyway, and Skip move to the next card immediately.
  - **Say**: pause drill + timer, play + Slow replay, reveal pinyin and meaning, unscored practice with feedback, **Resume** → next card.
  - **Back / Next review** (‹ › on the card's edges + swipe, as in Learn; the live card has only Back): Back pauses drill + timer and steps through earlier cards, each opening automatically in the Say view (pinyin, meaning, replay, practice; no auto-play, which happens only when Say is pressed) plus its result; Next steps forward through finished cards and becomes **Resume** when the next card is the unfinished one. The unfinished card stays hidden while reviewing.
  - **Pause**: stop mic + timer and hide the current (unanswered) card's word until resume. Paused time never counts.
  - Settings → Display (script) and Drill (fast threshold); order and length live on the setup card (remembered).
  - Each card once per session; results saved as each card ends (quitting early keeps them). Live score (correct / skipped incl. partial / total) and end-of-session summary. The summary shows each card's result, pinyin, meaning and time spent (zero counts hidden), with ↻ Try again (same drill, new session) and New drill. Timed: the card time ran out on shows as Expired, unsaved and unscored.

- [x] **CP7: Stats** — approved
  - **Tabs**: Overview · Cards · Sessions. Range picker 1 h / 3 h / Today / 3 days / 7 days / All (default Today; hours rolling, days by calendar) for Overview and Cards, plus the same 🔍 card filter as Drill (search, tags, result chips; shared `CardFilterControls`), counting only matching cards' results (study time isn't per card, so it isn't filtered; Sessions stay whole).
  - **Overview**: headline (shown, correct %, fast %); Set chart (correct % per drill) and Timed chart (correct per minute, per duration); weakest cards; per-tag correct % bars; study time summary. Charts drawn in plain SVG (no chart library).
  - **Cards**: sortable per-card table (shown, correct %, fast %, skip %, marked correct, partly right, last seen) with hover 🔊 by each card, as in the Library; row → detail with a result timeline, 🔊, Edit.
  - **Sessions**: newest first, mode + score + time; opens its summary; delete with confirmation (removes its results).
  - **Study time tracker**: a new `study` table (schema v3) of per-day time in three buckets: **drill** (unpaused time on the drill screen), **learn** (active: visible, not playing, activity — tap, key, mouse, speech — in the last 5 s) and **passive** (passive learning playing). Today / this week per bucket + active total, per-day bars stacked by bucket, streak of active days.
  - **Result-based options**: drill order **Weakest first** (lowest correct %, then never drilled, then least recently seen); 🔍 Filter chips **Often skipped** / **Often marked correct** (≥ 30% over 2+ drills) and **Slow to start** (median start time over 2+ drills > the fast window) in Drill and Learn.
  - **Results save `startMs`** (time to first speech on the card; optional field, no schema change). Median start time in the Cards table and card detail.
  - Built: `src/lib/stats.ts` (pure stats: per-card, flags, weakest first, progress, study summary), `src/db/stats.ts` (study time, loading, delete session, flag counts), `src/hooks/useStudyTime.ts`, `src/components/FlagFilter.tsx`, `src/components/charts/Charts.tsx` (line chart, stacked bars, percent bars; hover tooltips + table views; validated 3-colour palette per mode), `src/pages/stats/*`. Line charts place points by date, so gaps show.
  - 178 tests.

- [x] **CP8: Backup and PWA** — approved
  - JSON export/import of the full library and history (cards incl. deleted, drills, results, study time, settings).
    - Settings in the backup leave out the ones tied to one computer (microphone, chosen voices) and the last-backup date; those keep their current values on restore.
    - **Merge** (default): records matched by ID; a card's newer edit wins; drills, results and study time missing here are added (a study slot in both keeps the larger time); nothing is deleted; current settings are kept. Card numbers follow the backup's order; cards new here slot in by their number.
    - **Replace everything** (with a confirm): wipes the data, then restores the backup exactly, settings included.
  - Import keeps card numbers (`position`, schema v2); a CSV import appends at the end.
  - Backup reminder: **Settings only** (decided): Settings → Data shows the last backup date, in amber once it's over 7 days old or never done. No banner.
  - **Where it runs** (decided): `npm run app` builds and serves the real app at `localhost:5173` (your data; installable; works offline). Development moves to `npm run dev` at `localhost:5174`, with its own test data. A backup file copies data between them.
  - Installable app manifest (PNG + SVG icons) and service worker; the app shell works offline; the dictionary can be saved for offline use.
  - Settings → Data: export/import, last backup date, storage status (persistent or not, space used, dictionary offline).
  - Bundle trim: **not done**. opencc-js's size is almost all the simplified→traditional phrase table, which the app needs; loading only the Taiwan/Mainland tables would save ~70 KB of ~2 MB. The installed app keeps everything on the Mac, so it isn't worth it.
  - Checked in Chrome: service worker active at 5173; exported a backup of the real data (65 words, 12 drills, 49 results, 9 study slots; no device settings); merged it into the empty dev app at 5174, merged again (nothing new), then Replace (settings restored too); with the server stopped, the app still opened with all 65 words; dictionary saved for offline use. 214 tests.
  - Built: `src/db/backup.ts` (create / parse / restore), `src/components/settings/DataSettings.tsx`, PNG + maskable icons, ports and `npm run app` / `app:lan`, README.

## V2: accounts, decks you own, share links

Decided Dec 18, 2026:
- **Decks are lists of words**, like playlists. A word lives once in your library and can be in any number of your decks; progress stays on the word; tags stay as they are.
- **Sharing** is read-only study, for **anyone with the link**, with **no sign-in needed** to open it. The owner's edits reach viewers, and a viewer can copy the deck into their own library.
- **Login is optional.** The app keeps working offline with local data; signing in syncs your data and lets you share.
- **Sign-in is by emailed code** only.
- **The backend is Neon:** Neon Auth, plus the Data API with row-level security, called straight from the static Pages app, so there's no server of our own. The repo is linked to project `winter-field-21115733`: see `neon.ts`. `.neon` and `.env.local` are gitignored.

Every checkpoint needs an OK first and ends with a commit.

- [x] **V2-CP0: Neon spike** (Dec 18, 2026). Throwaway Neon branch `spike` and git branch `spike/neon` (local only, not merged). Findings:
  - **Email-code sign-in works** in Chrome and Safari on the Mac, and **the session survives a reload in both**. Codes come from Neon's shared sender (`auth@mail.myneon.app`); magic links would need our own email server, and before launch we'd want our own sender for production. Sign-in requests are accepted from `https://al8.github.io`; add it as a trusted domain (`neon neon-auth domain add`) on each branch we use.
  - **The owner-only rules hold.** Rows get `owner_id default auth.user_id()`, with a policy `owner_id = auth.user_id()` for `authenticated`. A signed-in user sees only their own rows. They can't create a row under another owner (denied), and an update aimed at someone else's rows changes nothing.
  - **Share links work without an account.** The Data API requires a token even for anonymous visitors, so the client gets one from `GET <auth>/token/anonymous` (`role: anonymous`, 1 hour). A `security definer` function `shared_deck(token)`, with execute granted to `anonymous` and `authenticated`, returns only the shared deck: a wrong token returns `[]`, and reading the table directly gives 403.
  - **CORS:** the Data API allows any origin.
  - **Data API on production:** it's only on for the `spike` branch so far. Production gets `dataApi: true` in `neon.ts` plus `neon deploy` when CP2/CP3 need it.
  - **Not yet checked:** sign-in from the real GitHub Pages site (only localhost was tested), and iPhone Safari. (Pages was checked in CP2; the iPhone was skipped.)
- [x] **V2-CP1: Decks, local only** (Dec 18, 2026). Dexie v5 adds `decks` and `deckCards` (id `deckId|cardId`, soft-deleted, so it's ready for sync); `src/db/decks.ts`; `CardFilter.deckId`; `tagCounts(deckId)`.
  - **UI** (user's picks): a **dropdown by the Library title** (All words · decks · New deck… · Manage decks…), the same menu in Learn and the 🔍 filter (Drill setup, Stats). Words added while a deck is picked go into it. The select bar has Add to deck… / Remove from deck; there's a Decks panel (create, rename, delete with undo).
  - **Choices made**: words in a deck keep their library numbers and order (no per-deck order yet); deck names must be unique; changing deck clears picked tags; backups gained `decks` / `deckCards` without a format bump (older files load, older apps ignore them); library files carry live decks.
  - Checked: 250 tests; Chrome on dev 5174 (create deck → empty-deck hint, Add to deck toast, Drill setup "🔍 Lesson 1 review" with 1 matching, Learn 1 of 1).
- [x] **V2-CP2: Sign-in (optional)** (Dec 18, 2026). Settings → Account (first section): email → **Send sign-in code** → code → **Sign in**; **Sign out**. `src/cloud/auth.ts` wraps `@neon/auth` (vanilla Better Auth adapter); it's lazy-loaded with the Account section (own 160 KB chunk). The production auth URL is in the code (public anyway); the dev server overrides it with `VITE_NEON_AUTH_URL` in the git-ignored `.env.development.local`, pointing at the `spike` branch. `https://al8.github.io` is a trusted domain on production. Tests mock `src/cloud/auth.ts` globally (`src/test-setup.ts`), so they never call Neon. The About line stays "data stays in this browser" until sync exists (CP3). iPhone check skipped (user, Dec 18, 2026). **Verified on GitHub Pages**: signed in with an emailed code in Chrome and Safari on the Mac, and both stayed signed in after a reload (production shows one account, a session per browser).
- [x] **V2-CP3: Sync your own data** (Dec 18, 2026). User's picks: learning settings only; signing out keeps the data; a device with words not in the account asks first.
  - **Server** (`server/schema.sql`, applied to `production` and `spike`; Data API now on for `production`): one table `sync_rows (owner_id default auth.user_id(), kind, id, data jsonb, updated_at, seq)`, owner-only RLS, writes through `push_rows(rows)` (newer `updated_at` wins, bumps `seq`). Anonymous gets 403 on both. Gotcha found in testing: the signed-in role has no USAGE on schema `auth` (owned by Neon; we can't grant it), so `auth.user_id()` works in defaults and policies (stored by OID) but not by name in a function body; `push_rows` lets the default fill `owner_id`.
  - **Client**: `src/cloud/syncState.ts` (always loaded: device id, signed-in hint, per-account marks `{pushedAt, pulledSeq}` in localStorage, pending deletions, status store); `src/cloud/sync.ts` (lazy: push rows changed since `pushedAt`, pull `seq` > last − 100, apply newer; study slots pushed as `start|bucket|device`, other devices' slots stored with that id and summed by Stats; only `SYNCED_SETTINGS`). Dexie hooks on synced tables schedule a sync 3 s after a change. Settings rows and study slots gained `updatedAt`; `deleteSession` records deletions; `restoreBackup` resets the marks. `SyncBanner` starts sync on load when signed in and shows a banner while the first-sync question waits.
  - Checked: 262 tests (sync engine against an in-memory Data API stand-in); end to end on dev 5174 against `spike` with Chrome and Safari as two devices (upload from Chrome, Safari got the 65 words and the deck, an edit in Safari reached Chrome).
  - Not done: a merge on a "Replace everything" restore isn't a true replace while signed in (the account's newer records come back); clock skew between devices decides ties.
- [x] **V2-CP4: Share a deck by link** (Dec 18, 2026).
  - **Server**: `shared_deck(token)` (security definer, callable by `anonymous` and `authenticated`) returns `{id, name, cards}` of the live deck whose `data->>'shareToken'` matches (token ≥ 16 characters), its live words in deck order, or null. Index on the token. `savedDeck` added to the sync kinds. Applied to `production` and `spike`.
  - **Client**: `Deck.shareToken` (22-character random, base64url); **Share…** in Manage decks (signed in only; makes the link, syncs at once, Copy link, Stop sharing; says when the link isn't live yet). `/d/:token` (`SharedDeckPage`) fetches with an anonymous token (`src/cloud/share.ts`, no auth library), keeps the deck in `sharedDecks` (Dexie v6) and offers **Learn**, **Drill** (`?deck=shared:<token>`), **Copy to my library** (reuses words you already have, new deck "Name (2)" on a clash) and **Remove from my list**. Learn, Drill and Stats deck menus get a **Shared with me** group; Stats names shared words. The list syncs as `savedDeck` rows (without the words; other devices fetch them from the link after a sync).
  - Assumptions: shared words include notes and tags; no owner name on the page; drill results on shared words are yours (they sync, keyed by the owner's card id).
  - Checked: 273 tests (share fetch/copy/remove against a stand-in, savedDeck sync, the page); the page against `spike` with a wrong token shows "isn't shared any more". **Verified by the user** on dev 5174 against `spike`: shared a deck from Chrome (signed in), opened the link signed out and used Learn, Drill and Copy to my library; after Stop sharing the link said it's no longer shared.
- [x] **V2-CP5: Polish and docs** (Dec 18, 2026).
  - **Sign out asks**: keep this device's data, or clear it. Clearing (`clearDeviceAfterSync`) syncs first and clears nothing if that fails (offline, error, first-sync question waiting); it removes words, decks, drills, study time and Shared with me, keeps settings, and resets the account's sync marks.
  - **Shared with me stays fresh**: `refreshSharedDecks()` re-checks decks not fetched in the last hour (on app load when signed out, after each sync when signed in; stops at the first offline answer). Stopped links show "no longer shared" in the deck menu. Your own decks are left out of the list.
  - Offline: the share panel and the shared deck's page already say so and fall back to the kept copy (CP4).
  - Checked: 276 tests; the sign-out choice on dev 5174 (layout, Cancel). **Verified by the user** on dev 5174: Sign out and clear this device emptied the library, and signing back in brought it back.


- [x] **Cleanup after V2** (Dec 18, 2026): the `spike` Neon branch is deleted (only `production` is left), and so is `.env.development.local`, so the dev server now uses production as well. Make a new branch for risky tests (`neon branches create`, apply `server/schema.sql`, add the URLs to `.env.development.local`). The local git branches `spike/neon` and `backup-before-email-rewrite` are deleted. The GitHub Actions are updated (checkout v7, setup-node v7, upload-pages-artifact v5, deploy-pages v5), which clears the Node 20 deprecation warning.

## Backlog (not yet scheduled)

Ideas and cleanups to slot into a checkpoint later. Details get settled when one is picked up.

- ~~**Feature — study time tracker**~~ moved into CP7.
- ~~**Cleanup — button layout**~~ done after CP5: Learn uses the phone-first layout you picked: Prev / Next on the card's edges (plus swipe), card actions under the card, mic chip by Say it, Shuffle with the card actions, a passive-learning bar (Passive learning · Loop) pinned to the bottom on phones, icon + short word labels. The drill (CP6) follows the same pattern.
