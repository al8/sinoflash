# Bundled dictionary (`dictionary.json`)

The Library's add form and bulk import use this dictionary to fill in pinyin, the other script, and English meanings. It ships with the app; nothing is downloaded at runtime. The app loads it on demand (`src/lib/dictionary.ts`), so the drill and Learn mode never pay for it.

## Source and licence

|            |                                                                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dictionary | **CC-CEDICT**, published by MDBG — <https://www.mdbg.net/chinese/dictionary?page=cc-cedict>                                                                                                                                                                         |
| Version    | The `sourceDate` field in `dictionary.json` (currently 2026-12-15)                                                                                                                                                                                                  |
| Licence    | **Creative Commons Attribution-ShareAlike 4.0** — <https://creativecommons.org/licenses/by-sa/4.0/>. CEDICT © 1997, 1998 Paul Andrew Denisowski. `dictionary.json` is a derived work under the same licence. The app shows this attribution under Settings → About. |
| HSK levels | **complete-hsk-vocabulary** by Yanis Zafirópulos, MIT licence — <https://github.com/drkameleon/complete-hsk-vocabulary>                                                                                                                                             |

## What's included

- **Every CC-CEDICT entry except proper nouns** (names, places, surnames; capitalised pinyin in CC-CEDICT), because those would crowd out ordinary words. Proper nouns that HSK lists are kept.
  - A subset of HSK words plus single characters was tried first. It missed everyday words like 你好, so the whole dictionary is used.
- **Dropped**:
  - entries whose only senses are "variant of …", "old variant of …", "see also …" or "used in …",
  - classifier notes ("CL: …"),
  - any senses beyond the first 6.
- About 102k entries; about 9 MB as JSON, about 3.2 MB gzipped.

## Format

```jsonc
{
  "source": "CC-CEDICT",
  "sourceUrl": "…",
  "sourceDate": "2026-12-15T05:09:30Z",
  "license": "…",
  "selection": "…",
  "fields": ["traditional", "simplified", "pinyin", "pinyinTW", "meaning", "hsk"],
  "entries": [
    ["垃圾", "垃圾", "lā jī", "lè sè", "trash; refuse; garbage; (coll.) of poor quality", 4],
    ["行", "行", "xíng", "", "(bound form) to walk; to go; …", 1],
    ["行", "行", "háng", "", "(bound form) row; line; …", 1],
  ],
}
```

| Field                       | Meaning                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `traditional`, `simplified` | Both forms, even when identical.                                                                                                                                                                                                                                                                             |
| `pinyin`                    | Mainland reading with tone marks, one space between syllables. Converted from CC-CEDICT's numbered pinyin (`la1 ji1`) by `src/lib/pinyinNumbers.ts`.                                                                                                                                                         |
| `pinyinTW`                  | The Taiwan reading of the **whole word** when it differs, from a standalone CC-CEDICT sense `Taiwan pr. [..]`; otherwise `""`. A Taiwan note inside one sense only (行: "behavior; conduct (Taiwan pr. [xìng])") applies to that sense alone, so it stays in the meaning text and isn't used as the reading. |
| `meaning`                   | English senses joined with `"; "`, in full. Pinyin in brackets inside senses is converted to tone marks too. The app shortens this when it fills in a card (`shortMeaning` in `src/lib/cardDraft.ts`).                                                                                                       |
| `hsk`                       | HSK 3.0 level: 1–6, 7 for levels 7–9, or 0 if not an HSK word.                                                                                                                                                                                                                                               |

Entries are sorted by simplified form. When a word has several readings (行 xíng / háng), the HSK reading comes first, then the reading with more senses as a rough measure of frequency. The add form shows them in that order in its reading picker.

## Regenerating

```sh
mkdir -p scripts/data
curl -L -o scripts/data/cedict.zip https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.zip
unzip -o scripts/data/cedict.zip -d scripts/data
curl -L -o scripts/data/hsk-complete.min.json \
  https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.min.json
node scripts/build-dictionary.ts   # Node 23.6+ (runs TypeScript directly)
npm test   # src/lib/dictionary.test.ts checks known entries
```

`scripts/data/` is git-ignored; only the generated `dictionary.json` is committed. The JSON has one entry per line, so regenerating it produces a readable diff.
