# SinoFlash — V1 Features

SinoFlash is a speaking-practice flashcard app for Mandarin. It shows a character or phrase, listens to you say it, and checks your answer. It keeps a tagged library of your words and a history of how you did on each one, plus an untracked Learn mode for studying.

V1 is a **Progressive Web App (PWA)**: a website that can also be installed like an app. It runs locally on a MacBook at `localhost`, or as static files on GitHub Pages; either way there is no server code and no hosted database, and your words stay in the browser.

---

## 1. Drill

Say each card. All that's scored is **how many were correct and how many skipped, out of the total**.

- **Start a session from a setup card**: the Drill page opens on a short setup card with a 🔍 filter (search + tags, folded away on phones as in Learn; past-result filters such as "correct < 60%" or "not seen in 7 days" come with Stats in CP7), order, length (10 / 20 / 50 / All), how many cards match, and a big **▶ Start drill**. It remembers your last choices.
- **Ready · Set · Go**: after ▶ Start drill, the card space shows _Ready… Set… Go!_ (about 2.4 s) before the first card. The mic opens during it, so the first card is heard at once; if the browser asks for mic permission (Safari asks on each visit unless the site is set to Allow), _Ready…_ waits for your answer, with "Allow the microphone to start" under it; the card stays hidden and nothing is timed, scored or counted as study time until it ends. Skip, Pause and Say wait for it; ■ End still works. ↻ Try again starts straight away.
  - Session options: order (**random**, the default, **card-number order**, or **weakest first**, from Stats) and length.
  - **Mic check on the setup card**: the 🎤 listening button, the mic chip (input, level, input list) and a result line. Say Chinese to check if the mic is hearing and understanding you: the result line shows what was heard (hanzi + pinyin), ungraded. This is where you pick and test the mic before starting.
- **Two drill modes**, a **Set / Timed** switch at the top of the setup card (remembered):
  - **Set**: a set of cards, with **order** and **length** (as above). The score is correct and skipped out of the total.
  - **Timed**: as many as you can in the time. Only a **duration**: 30 / 60 / 90 s, or another number of seconds (5–3600). The order is always shuffled; if you get through every matching card, they come round again, reshuffled. A **countdown** replaces the card counter in the top row (red for the last 10 s). It runs only while a card is live, unpaused and the mic is capturing, so **Pause, Say, reviewing with Back** and mic start-up don't use up time. At zero the drill goes straight to the score page. The card in progress is listed there as **⏱ Expired** with its time, but it isn't saved and doesn't count for or against you. The score is **how many were correct in the time**.
- **Layout (thumb bar)**: the top row shows the card counter (4 of 20), the live score (✓ correct · ↷ skipped) and **■ End**. Then the card, with ‹ Back on its left edge and the fast-window bar along its bottom; under it only the **result line** (with a small pulsing dot while listening). After a wrong try the result line also holds **✓ Mark correct anyway**. The 🎤 listening button and mic chip are **hidden during the drill and appear only when something's wrong** (no mic access, a recognition error, or the mic not capturing within 5 s), so you can switch mics or restart listening. The bottom bar (pinned on phones, in thumb reach) has **↷ Skip** · a big round **⏸ Pause** · **🔊 Say**.
- **Card display**: the hanzi in the chosen script, set to **Simplified**, **Traditional**, or both in either order (default `简 / 繁`, or `繁 / 简`; shown once if the two forms are identical). Pinyin and meaning stay hidden until the card ends.
- **The card appears at once; the clock waits for the mic**: Chrome must fully stop one recognizer before the next can start (about 0.3–1.5 s), so a new card shows straight away with a small "getting the mic ready" dot, and the card's time (and the `correct-fast` window) starts only once the mic is capturing. No blank gap between cards, and no listening delay eating into your time.
- **Fast-window bar**: a thin bar under the card drains over the `correct-fast` window (3 s) once the mic is capturing. If you start speaking in time it stops where it is; otherwise it runs out and disappears.
- **Auto-listen**: if what's heard is wrong, the app shows what it heard and listens again. For a card of two or more characters it also shows **which characters were right**: they turn green and bold, while wrong ones stay unchanged (same tone rules), so you can fix just the part that was wrong. Listening is continuous: it keeps listening and grading every try until the card ends (restarting after silence, as in Learn), so there's no re-listen button. If Chrome shows what it heard but ends without a final answer, that text is graded. There's no limit on tries.
- **The mic pauses while audio plays**, so the app never hears its own voice as your answer.
- **Mic indicator**: during the drill only the small pulsing dot in the result line shows it's listening; the mic chip with its level dot is on the setup card, and comes back during the drill only if there's a problem.
- **Mic picker** (mic chip on the setup card, and in Settings): choose the input device; Chrome sends the chosen mic straight to recognition. Speaker output follows the system setting.
- **Voice commands**: saying **"next"**, **"skip"** or **不知道** (also 不知, 我不知道) counts as **Skip** (or `incorrect-partial` after a partly right try), unless that word is the card itself. "previous" is ignored in the drill; reviewing is by hand only.
- **Keys**: **Space** pauses / resumes, **←** goes back to review earlier cards, **→** steps forward in review (and Resumes from the last one). Skip, Say and Mark correct anyway are buttons only, so a stray key never records a result.
- The screen is kept awake during a session.
- **Each card ends with exactly one result:**

  | Result              | When                                                                                                                                                                                                                                                                                                                                                                                    |
  | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `correct-fast`      | Said correctly and cleanly (no forgiven false start) on the **first try**, having **started speaking** within **3 seconds** of the mic capturing, so a long phrase isn't penalized for taking longer to say (if the recognizer doesn't report when speech started, the time of the result is used) (threshold adjustable in Settings; about 1 s of that is the recognizer's processing) |
  | `correct`           | Said correctly eventually: after wrong tries, more slowly, or after a false start                                                                                                                                                                                                                                                                                                       |
  | `correct-manual`    | You pressed **Mark correct anyway** (the recognizer got it wrong). Available once you've made at least one try                                                                                                                                                                                                                                                                          |
  | `incorrect-partial` | You pressed **Skip** or **Say** after a try that got **some characters right** (but never the whole card). Counts as skipped                                                                                                                                                                                                                                                            |
  | `skip`              | You pressed **Skip** or **Say**, and no try got any character right                                                                                                                                                                                                                                                                                                                     |

- **Moving on is immediate**: a correct result, **Mark correct anyway** or **Skip** goes straight to the next card (no confirmation pause, unlike Learn's Say it and advance). Its pinyin and meaning can be seen later by reviewing with Back.
- **Say** (the only assist; the card counts as `skip`, or `incorrect-partial` if an earlier try was partly right):
  - **pauses the drill and its timer**,
  - plays the word and reveals pinyin and meaning, with 🔊 Play and 🐢 Slow (0.5×) to replay, as in Learn,
  - lets you **practice repeating it** with feedback (✓/✗ and what was heard), unscored, as often as you like,
  - **Resume** goes to the next card. You can also step **Back** through earlier cards from here.
- **Reviewing earlier cards — ‹ Back / Next ›** on the card's edges, as in Learn (or swipe right for Back):
  - On the live, unanswered card there is **only Back**: no Next on the edge, and swiping left does nothing. Skipping is only ever the Skip button (or a voice command), so a stray swipe never records a result.
  - **Back** pauses the drill and its timer and shows the previous card. Keep pressing Back to go further back through the session.
  - **Finished cards automatically open in the Say view**: pinyin, meaning, a replay button, and practice with feedback are all shown. Nothing plays automatically; audio only plays on its own when you press **Say**. The card's result is shown too.
  - **Next** steps forward through cards you've already finished.
  - When the next card is the unfinished one, the Next button reads **Resume**. It returns to that card with the mic listening, and the card's timer continues from where it paused.
  - The unfinished card's word stays hidden while you review.
- **Pause** (⏸) stops the mic and the timer without leaving the current card, and **hides the card's word** while paused, since it hasn't been answered yet. Resuming shows it again.
- **Paused time never counts** toward a card's time or the `correct-fast` threshold.
- **Each card is shown once per session**; skipped cards don't come back. The session total is the number of cards shown.
- **Quitting early keeps your results**: each result is saved as soon as the card ends, and the partial session still appears in stats.
- **Matching** is lenient by default (tones ignored), so a wrong tone still counts as correct unless strict mode is on. Cards with two readings (e.g. 行 xíng/háng) expect the reading saved on the card.
- **Score**: correct (all three correct results) and skipped (`skip` + `incorrect-partial`), out of the total, with fast answers shown as part of the correct count and partial answers as part of the skipped count. Shown live during the session and in an end-of-session summary. The summary lists every answered card with its result, pinyin, meaning and **time spent on it** (with a 🔊 hear-it button by the word on hover, as in the Library) (pauses excluded), plus the total time and the fast count; "manually marked correct" and "partly right" counts appear only when they aren't zero. **↻ Try again** runs the same drill as a new session (a set drill: the same cards, reshuffled if the order is random; a timed drill: the same cards and time), and **New drill** goes back to the setup card.

## 2. Learn mode

A separate, untracked mode for studying cards. **Nothing is recorded.**

**Layout (phone-first)**: on a phone the header is one compact row (logo shortened to 字), the page title is dropped (the active tab says it), and search and tags fold behind a 🔍 **Filter** button next to the "N of M" counter (a dot shows when a filter is on), so the card starts near the top. Then the card, with **‹ Prev / Next ›** on its left and right edges (on a phone you can also swipe the card); right under it the card actions (🔊 Play, 🐢 Slow, 🔀 Shuffle, 🎤 Say it and advance; on a phone the icon sits over the word so the four fit one row), then the result line while listening; and a **passive-learning bar** with a big round ▶ Passive learning button, centred, and 🔁 Loop beside it. Buttons show an icon with a short word. On a phone the bar is pinned to the bottom of the screen within thumb reach; on a wider screen it sits under the card actions. Long cards use a smaller font and only wrap between the two scripts. The drill follows the same pattern.

- **Mic chip** (Learn: shown only if something's wrong with the mic, as in the drill): the current input with a live level dot. Tapping it opens the list of inputs and a level meter (the choice is saved app-wide).

- Browse cards from the same filters as the drill (tag, text search; past results arrive with Stats in CP7), one at a time, in **card-number** order (see Library; 1 = oldest unless renumbered): **previous / next**, plus a **🔀 Shuffle** toggle (also the **S** key). Turning it on shuffles the cards into a fresh random order that starts from the card showing; turning it off goes back to card-number order, still on the same card. So off and on again gives a new order. The "N of M" counter at the top always shows the card's place in card-number order (1 = first), shuffled or not. It works on its own or during passive learning, which then carries on to the next card in the new order. Previous/next **wrap round**: previous on the first card goes to the last, next on the last goes to the first. **Next shows the answer first**: while the answer is hidden, the Next button is 👁 **Show** and reveals the pinyin and meaning; once the answer has been shown on a card by any means (Show, tap, Enter, Play/Slow, saying it right, 不知道), it's **Next ›** for the rest of that card. Once shown, the answer **can't be hidden again** on that card; it's hidden on the next one. During passive learning it's always Next. Swiping to the next card works the same way. The → key (and saying "next") still moves on at once.
- **🎤 Say it and advance** toggle (next to Shuffle, **off when Learn opens**, so the mic isn't used until you ask): while on, it listens on each card and grades every try, and after a correct answer goes to the next card in **3 seconds**; turning it off stops listening (and cancels a countdown). It and passive learning don't mix: ▶ Passive learning turns it off (listening stops), and it's greyed out until passive learning stops (then it stays off until you turn it on). The Next button counts down by filling with the red accent colour from left to right, starting clear. Pressing any button or any key cancels the countdown; Next still moves on at once. It doesn't apply during passive learning, which moves on by itself.
- **Hanzi first, tap to reveal**: each card opens showing only the hanzi; tap (or Enter) reveals the **pinyin** (for the selected variant) and **English meaning**. Pressing 🔊 Play or 🐢 Slow, or saying the word correctly, also reveals them.
- **Pronunciation playback**: play/replay, with a slower option (0.5× the read-aloud speed).
- **Pronunciation tester** (Learn: while 🎤 Say it and advance is on; the Settings recognition check has its own button): listens as soon as a card appears and keeps listening and grading every try until stopped: ✓/✗, plus what was heard (hanzi + pinyin; the recognizer only returns characters, so the pinyin is their reading, and where they're the card's own characters it's the card's reading in the selected variant, e.g. Taiwan 垃圾 lè sè); the characters said right turn green and bold on the card (all of them when correct). When stopped, the last result stays; if nothing was heard, it says so. Listening pauses while the word plays and then carries on. If Chrome shows what it's hearing but then stops without a final answer (it sometimes does), that last text is graded instead of dropped. The **input selector** and level meter are shown with it.
- **Voice navigation**: while listening, saying **"next"** or **"previous"** (or 下一個 / 上一個; also "back") moves to the next or previous card, wrapping round. The recognizer is set to Mandarin, so the English words may not always be caught; the Mandarin forms are the reliable fallback. Saying **不知道** (or 不知, 我不知道, "I don't know") shows the pinyin and meaning and plays the word slowly once; listening then carries on. A card whose answer is itself one of these words is graded, not treated as a command.
- **Passive learning** (▶ / ⏸ button, formerly auto-play), hands-free listening practice. For each card it:
  1. reads the **Chinese**, then pauses,
  2. reveals pinyin and meaning and reads the **English meaning** (with an English voice), then pauses,
  3. reads the **Chinese again**, then pauses,
  4. moves to the next card (the next shuffled one if Shuffle is on) and repeats.
  - **Stop/start at any point.** Stopping halts the audio immediately. Starting again replays the current card from step 1.
  - **Previous / next still work while passive learning runs**: it jumps to that card and continues from there.
  - **🔁 Loop** toggle next to the passive-learning button: when on, passive learning starts over from the first card at the end and keeps cycling until you stop it. With Shuffle also on, each completed pass is **reshuffled** and the new order starts. When off, it stops at the end. It can be switched while playing.
  - **Pauses**: the setting (default 1 s, Settings → Learn) is the gap between cards; within a card the pauses are shorter: 60% of it after the Chinese and 30% after the meaning. The voice takes another ~0.2–0.5 s to start each line. Speed follows the read-aloud speed setting.
  - The mic and the tester are off during passive learning. The screen is kept awake (Wake Lock) while it runs.
- **Keys**: Space plays the word (and shows the answer), Enter shows the answer, ← / → previous/next, S toggles shuffle.

## 3. Library

- **Card fields**: simplified, traditional, pinyin (Mainland), pinyin (Taiwan, if different), English meaning, notes, tags.
- **Card length**: single characters, words, and short phrases (up to ~8 characters).
- **Decks** (V2-CP1, Dec 18, 2026): named lists of your words, like playlists. A word lives once in the library and can be in any number of decks, keeping one score; deleting a deck or taking a word out never deletes the word.
  - **Picking a deck**: a menu by the Library title: **All words (N)**, then each deck with its word count, then **New deck…** and **Manage decks…**. The list, the "N words" count, the search and the tag chips (counted within the deck) all follow it. A deck with no words says how to add some. It's All words again when the page opens.
  - **The same menu** sits at the top of Learn's filters and of the 🔍 filter in Drill setup and Stats (there: **All cards**), shown once you have a deck. The 🔍 summary names the deck. Changing deck clears the picked tags.
  - **Adding words**: with a deck picked, **+ Add word** and **Add a list…** put the words into it too (and say so); words from a pasted list that are already in the library go in as well.
  - **Select → Add to deck…** puts the selected words into a deck, or into a new one (**Create and add**); the toast says how many were added and how many were already in it, with **Undo**. With a deck picked, **Remove from deck** takes the selected words out, with **Undo**.
  - **Manage decks…** (the Decks panel): **Create deck**, **Rename** and **Delete** (inline confirm: "Delete X? Its N words stay in your library.", toast with **Undo**). Names are trimmed and must be unique (case ignored).
  - Backups and library files include decks; files from before decks still load.
  - **Sharing by link** (V2-CP4, signed in): **Share…** in Manage decks makes a link (`…/d/<code>`) with **Copy link**; anyone with it can study the deck, no account needed, and sees your later changes; they can't edit it. **Stop sharing** kills the link (sharing again makes a new one). Decks you share say "shared by link".
  - **Opening a shared link** shows the deck's name, word count and words, with **Learn**, **Drill**, **Copy to my library** (a new deck of your own; words you already have are reused, not duplicated) and **Remove from my list**. Your own deck says "this is your deck". A stopped or wrong link says so; a deck seen before still works from the copy kept on the device (also offline).
  - **Shared with me**: opened decks appear in that group of the deck menu in Learn, Drill and Stats (not the Library); your own decks aren't listed there. Signed in, the list syncs to your other devices. The app re-checks each one at most hourly (on opening, and after syncs) to pick up the owner's changes; a stopped link shows as "no longer shared" in the menu and its kept copy still works.
- **Tags** (e.g. `HSK1`, `food`, `lesson-3`). Filter by tag, text, and performance, and start a drill from the current filter.
  - **Picking several tags shows words with any of them** (e.g. two lessons together), everywhere: Library, Learn, Drill setup and Stats. Search and result chips still narrow it further. The 🔍 summary says so ("unit-1-lesson-1 or unit-1-lesson-2"). Until Dec 17, 2026 several tags meant words with all of them.
  - **Library only: Match Any · All.** With 2+ tags picked, a small switch appears in the tag row; **All** shows only words with every picked tag (e.g. `unit-1` + `polite`). It's Any again when the page opens.
- **List**: each row shows the card's **number**, the hanzi, pinyin (for the selected variant), meaning and tags, in number order. Click a row to edit it.
- **Bulk tag editing**:
  - **Select** (beside Add a list…) turns on select mode: each row gets a checkbox, and clicking a row selects it instead of opening it. A bar under the heading shows "N selected", **Select all (N)** (**Select all shown (N)** when searching or filtering; it adds to the selection, and reads Unselect shown once they're all in), **Delete…**, **Add to deck…** (and **Remove from deck** with a deck picked), **Edit tags…** and **Done** (leaves select mode and clears the selection). The selection survives changing the search or tag filter.
  - **Edit tags…** opens "Edit tags of N words": **Add tags** (chip input with suggestions) and **Remove tags** (the tags those words have, most common first, with how many have each; click to strike one out). **Apply to N words** saves only the words that change; a toast says what changed ("Tags added review; removed polite on 2 words") with **Undo**.
  - **Delete…** asks in the bar ("Delete N words?" **Yes, delete** / Cancel), then deletes the selected words (the same soft delete as one word: history is kept) and clears the selection. A toast says "Deleted N words" with **Undo**, which brings them back in their old places.
  - **Manage tags…** (end of the tag filter row) lists every tag with its count. **Rename** a tag everywhere (the name is normalised like other tags; renaming onto a tag in use says so and the button reads **Merge**). **Delete** removes the tag from every word after an inline confirm ("Remove x from N words? The words stay."). Both apply to deleted words too, so restoring one doesn't bring an old tag back, and each has a toast with **Undo**. A tag that's no longer used drops out of the active filter.
- **Card numbers**: cards are numbered in the order they were added (1 = oldest); new cards go at the end, and editing a card doesn't change its number. Click a number to change it: the card takes that spot and the cards from there on move down one (moving a card later moves the ones in between up). Numbers past either end go to the first or last spot; Escape cancels. Deleted cards drop out of the numbering (no gaps) and come back in their old place if restored. Learn follows this order.
  - A 🔊 **hear it** button next to the hanzi plays the word without opening the card. It appears on hover or keyboard focus, and is always shown on touch screens.
  - A meaning too long for the row is cut off with "…"; hover shows all of it.
- **Adding words** (the library starts empty):
  - **Add form**: type a word in either script. Simplified, Traditional, pinyin, and meaning fill in automatically from the bundled dictionary. The meaning is kept short so it fits on a card and is quick to read aloud: CC-CEDICT's notes in brackets are dropped, and senses stop at about 30 characters (at least 1, at most 3). Every field stays editable. Words with several readings (e.g. 行 xíng / háng) show a picker. Words not in the dictionary fall back to automatic script conversion and pinyin, and you type the meaning.
  - **Say it instead of typing** (🎤): the Add form has a 🎤 beside the word box. Tap it, say the word, and it fills the box in the Script setting's first form (then everything fills in as if typed). It listens in the Pronunciation setting's variant, once, with the mic open only while listening (level bar shown).
  - **Also heard** chips under the word offer what else it might have been: the recognizer's other guesses first, then common dictionary words with the same pinyin and tones (by the selected variant's reading, written in the Script setting's first form; HSK words first, cross-references and surnames left out), at most 6. Tap one to use it instead; typing over the word clears them.
  - **Dictate** (Add a list): a 🎤 Dictate toggle under the paste box keeps listening; each word said goes on a new line (pause between words). Also heard chips swap the newest line. It stops when turned off, on Preview or on closing; then Preview works as for pasted text.
  - **Add a list…** (paste, CSV or Dictate; it was called Import… until Dec 17, 2026): one entry per line, either `hanzi` alone or `hanzi, meaning, tag1;tag2` (comma or tab separated). Missing fields fill in from the dictionary. A preview table lets you fix rows before saving; repeats within the import and unknown words are flagged. A word **already in the library** (same word and reading) isn't added again: its row shows the card's pinyin, meaning and tags in gray, with any new tags dark. The meaning can be edited there: it starts as the card's own (gray) and shows dark once changed, which ticks the row (changing it back unticks it; a blank meaning keeps the card's). Importing adds just the new tags, and the new meaning if changed, to the existing card. The row is unticked, and can't be ticked, when there's nothing new. The button and the toast count both, e.g. "Add 3 words · update 2". An optional field applies tags to every row.

## 4. Bundled dictionary

- `src/data/dictionary.json` is **CC-CEDICT minus proper nouns** (names and places, except those in HSK), with each word's HSK 3.0 level added. That's about 102k entries: ~9 MB, ~3.2 MB gzipped. It's committed to the repo and loaded only when adding words, so nothing downloads at runtime. A smaller HSK-based subset missed everyday words like 你好.
- `src/data/README.md` documents:
  - where the data comes from and which version/date,
  - the licence (**CC BY-SA 4.0**, with attribution shown under Settings → About),
  - which entries were kept and why,
  - the field format,
  - how to regenerate the file.
- `scripts/build-dictionary.ts` regenerates the JSON from a downloaded `cedict_ts.u8` and the HSK list. Whole-word Taiwan pronunciations ("Taiwan pr. […]" as a standalone sense) become a separate `pinyinTW` field; notes that apply to only one sense stay in the meaning text.

## 5. Speech

- **Mandarin variant setting**: **Taiwan (zh-TW, default)** or Mainland (zh-CN). It controls:
  - the speech recognizer's language,
  - the TTS voice (Meijia for zh-TW, Tingting for zh-CN, both built into macOS),
  - the expected reading.
- **Recognition**: the browser's Web Speech API (Chrome or Safari), behind a `SpeechRecognizer` interface so another engine can replace it later.
  - **Default when available: on-device recognition + boosting the current card's word.**
    - The drill boosts the card's expected word (`phrases`). In Chrome, boosting **only works on-device**; the cloud recognizer rejects it with `phrases-not-supported`.
    - On-device (`processLocally`) needs a **one-time model download** per variant. Settings shows the model status and a Download button. The download runs in the background after `install()` returns, so the app checks progress itself.
    - On-device also works offline and keeps audio on the Mac.
    - **Fallback:** cloud recognition without boosting, used when on-device isn't available (e.g. Safari or iPhone). Single characters are weaker there.
  - Recent Chrome also allows choosing the mic (`start(track)`) and a recognition mode (`quality`, default `command`). Every optional feature is detected before use.
  - On-device results always report confidence 1.00, so the matcher ignores confidence.
  - **CP1 test results (Mac, Chrome 159, zh-TW):**

    | Setup             | Words and phrases                               | 行 _xíng_ alone           |
    | ----------------- | ----------------------------------------------- | ------------------------- |
    | Cloud, no boost   | all correct                                     | 0 of 7 (returned nothing) |
    | On-device + boost | all correct, except 行不行 once heard as 請不行 | 2 of 2 ✓                  |

    Loopback with the Mac's own voice (cloud): 行 → 醒 (wrong tone), 是 → 戲. So single syllables are unreliable without boosting.
- **Matching** (`src/lib/match.ts`): recognizers return characters, which makes homophones ambiguous. So the app compares **pinyin** instead:
  - The same characters as the card, in either script, are always correct (so 垃圾 passes even though Taiwan reads it lè sè).
  - **Wrong words before the answer are forgiven** for cards of **two or more characters**: a false start like 嗯…你好 or 我們明…我們明天見 counts as correct, as long as the answer comes last. Anything said after the answer still makes it wrong (你好嗎 is not 你好). Single characters must be said alone (不行 doesn't pass for 行). In the drill a forgiven false start is plain `correct`, never `correct-fast`; among the recognizer's guesses, a clean match is preferred.
  - Otherwise the heard characters' possible readings (from `pinyin-pro`, after Simplified/Traditional normalization with `opencc-js`) must spell the card's pinyin. A character with several readings (行 xíng / háng) may use any of them. Digits count as Chinese numbers (3 → 三).
  - The best guess and its pinyin are shown when the answer is wrong.
  - **Per-character feedback** on a wrong answer (right characters shown green and bold; wrong ones unchanged): heard and card characters are lined up (so one missing or extra character doesn't shift the rest), and each card character is ✓ if it's the same character or one of its readings is the card's syllable there. Among the recognizer's guesses, the one with the most characters right is shown. Any ✓ makes the try _partly right_.
  - **Lenient** (default): tones are ignored, and either the Taiwan or the Mainland reading is accepted.
  - **Strict**: tones must match the selected variant's reading. A neutral-tone syllable on the card (謝謝 xiè xie) accepts any tone, and tone changes (不客氣 bú kè qi) are allowed. Tones are judged through the characters heard, since recognizers don't report tones.
  - Every syllable must match; punctuation and spaces are ignored.
  - **Mark correct anyway** (result `correct-manual`) is the safety net for misrecognitions, especially single syllables.
- **TTS (Say in the drill, playback in Learn mode, Hear it in the Library)**: browser `speechSynthesis` with the macOS Mandarin voices. Works offline.
  - **The voice is always picked explicitly** (`src/speech/voices.ts`). Given only a language, Chrome uses the first voice it lists, which on macOS is "Eddy", one of Apple's lower-quality voices.
  - Order: your Settings choice, then Meijia (zh-TW) / Tingting (zh-CN) / Samantha (English). Enhanced/Premium downloads rank higher; Eddy, Flo, Grandma and the rest of that set are avoided.

## 6. Results and stats

- **One result is saved per card shown in a drill** (`correct-fast | correct | correct-manual | incorrect-partial | skip`), with the time taken and timestamp. Learn mode saves nothing.
- **Per session**: date, filter, total cards, and counts of each result. Headline: **correct (all three correct results) and skipped (including partial), out of the total**.
- **Per card**: how many times shown, correct %, skip %, fast count, manual count, partial count, last seen.
- **Stats page: three tabs** (each fits a phone), with a **range** picker for Overview and Cards: 1 h / 3 h / Today / 3 days / 7 days / All (default Today; the hour ranges are rolling, the day ranges are calendar days including today), and the same **🔍 card filter** as the drill (search, tags, Often skipped / Often marked correct / Slow to start): Overview and Cards then count only the matching cards' results. Study time isn't per card, so it isn't filtered; Sessions always show whole drills.
  - **Overview**: headline numbers (cards shown, correct %, fast %), **two progress charts by mode**: **Set** drills as correct % per drill, and **Timed** drills as correct per minute over time, grouped by duration (a 15 s and a 90 s sprint aren't comparable; you pick the duration). Then the **weakest cards** (hover 🔊 plays one without opening it) and **per-tag correct %** bars, and the **study time** summary.
  - **Cards**: a sortable table of every drilled card (times shown, correct %, fast %, skip %, marked correct, partly right, last seen). Tapping a row opens the **card's detail**: its stats, a timeline of every result (date, result, time taken), 🔊 hear it, and **Edit** (the Library editor).
  - **Sessions**: past drills, newest first (date, mode, Set score or Timed "N correct in S s", time spent), each opening to its summary. A session can be **deleted** (e.g. a test run) after a confirmation; its results go with it.
- **Study time tracker**: time spent studying per day, in **three buckets**, never mixed: **Drill** and **Learn** (active learning) and **Passive** (passive learning playing). Stats shows **today and this week** per bucket (with an active total of Drill + Learn), a bar chart stacked by bucket (5-minute bars for 1 h, 15-minute for 3 h, hourly for Today, daily for longer; time is stored in 5-minute slots), and a **streak** (days in a row with active study; passive alone doesn't keep it going). Learn records time only, never results.
  - **Drill**: time on the drill screen while not paused (reviewing and Say practice count).
  - **Learn**: **active time only**, meaning the Learn page is on screen, passive learning is _not_ playing, and you did something (tap, key, mouse movement, or the mic hearing you speak) in the last **5 s**. A tab left open doesn't add hours.
  - **Passive**: the whole time passive learning is playing (the screen is kept awake then, so the page is on screen).
- **Result-based options for the drill and Learn**:
  - **Weakest first** (a drill order): lowest correct % first, then never-drilled cards, ties broken by least recently seen.
  - **Filter chips** in 🔍 Filter, with counts like the tags, combinable with them: **Often skipped** (skipped ≥ 30% of the time over 2+ drills), **Often marked correct** (marked correct ≥ 30% of the time over 2+ drills, a sign the recognizer struggles with the card), and **Slow to start** (over 2+ drills, the median time before you start speaking is longer than the fast window, 3 s by default; you know the card, but not quickly).
- **Start time is saved with each result**: how long after the mic was ready you started speaking (first try; the time of the result if speech start wasn't reported). Not set if you never spoke (e.g. Skip or Say without trying). Results from before CP7 don't have it, so Slow to start only counts newer drills. The Cards tab and the card detail show the median start time.
- Cards with many `correct-manual` results point to recognizer weak spots.

## 7. Settings

A fifth page in the navigation (Drill · Learn · Library · Stats · Settings). Settings are saved locally and apply everywhere.

Sections, in order: **App**, **Speech**, **Display**, **Diagnostics**, **Data**, **About**. Big sections are split into subgroups, each with a small heading saying what it covers.

- **Account** (V2-CP2 and CP3, Dec 18, 2026; first on the page): optional sign-in with Neon Auth. Type your email, **Send sign-in code**, enter the code from the email (from `auth@mail.myneon.app`; **Send again**, **Use a different email**), **Sign in**. An account is made on first sign-in; there's no password. Signed in, it shows "Signed in as …", the sync status and **Sign out**. Wrong or expired codes and an unreachable service say so in plain words, with **Try again**. The sign-in library and sync engine load only when needed, in their own chunk. The app, the dev server and GitHub Pages all use the production Neon branch. To test against another branch, put its URLs in a git-ignored `.env.development.local` (`VITE_NEON_AUTH_URL`, `VITE_NEON_DATA_API_URL`); the dev server then uses it.
- **Sync** (V2-CP3): signed in, your **words, decks, drills, results, study time and learning settings** (pronunciation, script, tones, fast-answer time, drill mode/length/order/duration, passive pause, theme) sync with your account; microphone, voices, read-aloud speeds, on-device recognition, boost and the last-backup date stay per device.
  - **When**: on sign-in, when the app opens, ~3 s after a change, when you come back to the tab, every 2 minutes while it's showing, and **Sync now**. Status: "Synced at 14:05", "Syncing…", "Offline: changes will sync when you're back online.", or "Sync failed. …" with **Try again**.
  - **Newer edit wins** (each record's own timestamp); deletes of words, decks and deck words are soft, so they win too; a drill deleted in Stats is deleted in the account and on other devices. Study time is kept **per device** and added up in Stats.
  - **First sync on a device** with words the account doesn't have asks first: an empty account offers **Upload them**; otherwise "This device has N words that aren't in your account (it has M). Add them to your account?" with **Add them to my account** or **No, use my account's words here** (inline confirm; removes this device's words, decks, drills and study time, keeps its settings, then loads the account's). Other pages show a banner pointing to Settings while it waits. No words of its own: it just syncs.
  - **Signing out asks** (V2-CP5): **Sign out, keep them** leaves this device's words, decks and drills here (it just stops syncing; signing back in merges again), or **Sign out and clear this device** syncs first and then removes them (settings stay). If that sync can't finish (offline, an error, or the first-sync question still waiting), nothing is cleared and you stay signed in, with the reason. Restoring a backup makes the next sync push and pull everything (merge rules).
  - About reads "synced with your account" when signed in.
- **App**, in three subgroups:
  - **Cards** (how Chinese sounds and looks): **Pronunciation** (the Mandarin variant), Taiwan (zh-TW, default) / Mainland (zh-CN); it sets how the app listens to you, how it reads aloud, and which pinyin readings count (e.g. 垃圾 lèsè / lājī). **Script**: Traditional + Simplified (default, 繁 / 简; first and the default since Dec 17, 2026, Simplified + Traditional before) / Simplified + Traditional (简 / 繁) / Traditional only / Simplified only. Both forms show in the chosen order everywhere (a form is shown once when both are the same). The first one is also how words are written when you add them by voice (🎤, Dictate and the Also heard chips), which form the Add form's reading picker shows, which field comes first there, and the order in the Add a list preview.
  - **Drill** (scored speaking practice): `correct-fast` threshold (default 3 s). Session order and length are chosen on the drill's setup card, which remembers them.
  - **Learn** (browsing and passive listening): passive-learning pause between cards (default 1 s; within a card 60% / 30% of it).
- **Speech**, in two subgroups:
  - **Recognition** (how it hears you):
    - **Microphone**: input picker. It lists the inputs by name without opening the mic. The choice is saved and used everywhere; if that mic is unplugged, another one is used.
    - **Recognition check**: a small 🎤 Test the 中文 recognition button with what was heard beside it, ungraded. The mic opens only while it's listening, and the level bar shows then. (Drill setup keeps its larger mic check with the mic chip.)
    - On-device recognition: the model status for the variant, with a **Download** button and progress. Boost the card's word on/off (default on; on-device only).
    - Tones: lenient (default) / strict.
  - **Read-aloud** (how it speaks to you): **Chinese voice** (best available, or a chosen voice for the variant) and **English voice** (reads meanings in passive learning). Each has a 🔊 test and its own speed just under it: Chinese 0.9× and English 1.0× by default. The test plays at that speed.
- **Display**:
  - **Colours: System / Light / Dark** (Settings → Display, default System). System follows the browser/device setting and switches live. The ◐ / ☀ / ☾ button at the right of the top bar cycles System → Light → Dark. The choice covers native controls, the title bar colour, and readable contrast in both modes, and applies before the first paint (a copy is kept in localStorage), so there is no flash on load.
- **Data**:
  - **Backup**: ⬇ Export backup saves `sinoflash-backup-YYYY-MM-DD.json` with everything: words (deleted ones too, so history still makes sense), drills, results, study time and settings. Settings tied to one computer (microphone, chosen voices) and the last-backup date are left out. Beside it: the last backup date ("today", "5 days ago"), in amber when it's never been done or is over 7 days old. That's the only reminder (no banner).
  - **Library**: ⬇ Export library saves `sinoflash-library-YYYY-MM-DD.json` with just the words you have (deleted ones left out), with all their fields and numbers, and your decks: no drills, results, study time or settings. It doesn't change the last-backup date. Import it with Restore; it can only be merged (**Merge words into this app**: same rules as below, so drills, study time and settings are untouched). Older app versions refuse a library file rather than treat it as an empty backup.
  - **Restore**: ⬆ Choose backup or library file… shows the file's date and counts, then:
    - **Merge into this app** (default): adds what's missing, matched by ID. A word is replaced only by a newer edit; drills and results not here are added; a study-time slot in both keeps the longer time. Nothing is deleted and settings stay as they are. Card numbers follow the backup's order, and words new here slot in by their number.
    - **Replace everything…**: after a confirm ("This deletes everything here (N words, N drills)…"), the app becomes an exact copy of the backup, settings included.
    - Either way this computer's microphone and voices stay. A file that isn't a backup (or is from a newer version, or damaged) is explained and nothing changes.
  - **Storage**: whether the browser keeps the data protected from clearing (with Ask again), how much space it uses, and whether the app works offline here, dictionary included (Save it now caches the dictionary).
- **Diagnostics → Speech test**: the full speech test page from CP1, kept as a permanent tool:
  - browser support panel,
  - mic picker and level meter, echo-cancellation toggle,
  - recognition options,
  - samples with pinyin and ✓/✗,
  - timings and event log.
    It doesn't appear in the main navigation.
- **About**: app version; **when this copy was built** and the git commit it came from (e.g. "Built 17 Dec 2026, 15:42 from commit c11c571"; a `+` after the hash means it had uncommitted changes; on the dev server the time is when the server started), so you can tell which version a tab or the installed app is running; and CC-CEDICT attribution and licence.

## 8. Storage (local first; optional sync)

- **IndexedDB via Dexie.js**: a real indexed database inside the browser, suitable as the full database for a single user. `localStorage` is not used: it holds only ~5 MB of strings and blocks the page while it reads and writes.
- Built so a hosted database can be added later: UUID IDs, plus `updatedAt` and a soft-delete marker `deletedAt` on records. The database schema is versioned from day one.
- **Hosted copy (V2-CP3, optional)**: signed in, records also live in Neon Postgres, table `sync_rows` (one row per record: kind, id, the record as JSON, its timestamp, and a change counter), with row-level security so each account sees only its own rows; writes go through `push_rows` (newer wins). Schema: `server/schema.sql` (`neon psql <branch> < server/schema.sql`).
- Caveats and mitigations:
  - Data is tied to one browser and one exact address (protocol + host + port), so Chrome ≠ Safari ≠ the phone. The ports are **fixed** (`strictPort`) so the address never changes: the real app at `5173`, development at `5174` (separate test data), the phone's app over the Wi-Fi at `5175`.
  - Browsers can delete stored data (Safari most aggressively). The app asks for persistent storage (`navigator.storage.persist()`), and installing it as a PWA also helps.
  - **Export / Import JSON backup** of the whole library and history, with a reminder when the last backup is getting old.

## 9. Running locally

- `npm run app` builds the app and serves it at `http://localhost:5173`: the real app, with your data. Browsers treat `localhost` as secure, so the mic, IndexedDB, and PWA features all work without certificates.
- **Installable and offline**: install it from Chrome (⊕ in the address bar) for its own window and Dock icon. A service worker keeps the app itself on the Mac, so it opens without the server or internet; the dictionary is saved the first time it's used (or with Settings → Data → Save it now). Speech recognition still needs internet unless on-device recognition is on. A new build is picked up on the next launch.
- `npm run dev` is the development server at `http://localhost:5174`, with its own data and no service worker (so the installed app never takes over dev pages). Copy data between the two with a backup file.
- Browsers: Chrome or Safari on macOS. Firefox has no speech recognition. Chrome's recognizer sends audio to Google, so it needs internet.
- **iPhone and iPad: no speech recognition (V1).** iOS Safari's recognizer goes deaf for the rest of the page visit once a listen is stopped or aborted, or anything is read aloud, and only a reload brings it back. The drill does both all the time, so recognition is turned off on iOS: the 🎤 buttons hide and drills use Mark correct / Skip / Tell me, with a note saying why. Everything else works on the phone, including read-aloud. Details and test results are in PLAN.md.
- **On a phone** (same Wi-Fi): `npm run app:lan` serves the built app over HTTPS at `https://<mac-name>.local:5175`, alongside the Mac's app (the phone needs HTTPS for the mic). iOS refuses self-signed certificates, so it uses a certificate from **mkcert** (`npm run lan:cert`, kept in the git-ignored `certs/`), whose authority is installed and trusted on the phone once; a trusted certificate also lets iOS keep the app offline. The `.local` name survives IP changes, which matters because the phone's data is tied to the exact address. `npm run dev:lan` does the same for the dev server at 5174. The Mac's terminal app needs Local Network permission (System Settings → Privacy & Security) for the phone to connect.

## 10. Data model

```ts
Card    { id, simplified, traditional, pinyin, pinyinTW?, meaning, notes, tags[],
          position, createdAt, updatedAt, deletedAt? }
Session { id, startedAt, endedAt, filter, timedSeconds?, settings }
Result  { id, cardId, sessionId, outcome, timeMs, startMs?, at, appVersion }
// outcome: 'correct-fast' | 'correct' | 'correct-manual' | 'incorrect-partial' | 'skip'
StudyTime { id: 'start|bucket', start, day, bucket: 'drill' | 'learn' | 'passive', ms }  // 5-min slots, schema v4
Deck     { id, name, createdAt, updatedAt, deletedAt? }                          // schema v5
DeckCard { id: 'deckId|cardId', deckId, cardId, addedAt, updatedAt, deletedAt? } // a word in a deck
// Deck.shareToken?: set while the deck is shared by link
SharedDeck { token, deckId, name, cards?, fetchedAt?, gone?, savedAt, updatedAt, removedAt? } // schema v6
```

---

## Later (not V1)

Spaced-repetition scheduling (FSRS), tone scoring with Azure Pronunciation Assessment, cloud hosting and sync, Anki import, stroke-order animation, reverse modes (English → speak Chinese).
