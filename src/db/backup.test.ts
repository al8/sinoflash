import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  backupFileName,
  createBackup,
  createLibraryExport,
  parseBackup,
  restoreBackup,
} from './backup'
import { addCard, listCards, updateCard } from './cards'
import { db } from './db'
import { recordResult, startSession } from './results'
import { getSettings, updateSettings } from './settings'
import { addStudyTime } from './stats'
import { DEFAULT_SETTINGS } from './types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const word = (w: string) => addCard({ simplified: w, traditional: w, pinyin: '', meaning: w })
const words = async () => (await listCards()).map((c) => c.simplified).join('')
/** A backup as it would be read back from its file. */
const roundTrip = async () => parseBackup(JSON.stringify(await createBackup()))

/** Some data: 3 words (one deleted), a drill with a result, study time, settings. */
async function sample() {
  const [a] = [await word('一'), await word('二'), await word('三')]
  await updateCard((await listCards())[1].id, { deletedAt: 1 })
  const s = await startSession({}, DEFAULT_SETTINGS)
  await recordResult(s.id, a.id, 'correct', 1500, 500)
  await addStudyTime('learn', 60_000, new Date('2026-12-01T10:00').getTime())
  await updateSettings({ variant: 'zh-CN', micDeviceId: 'usb-mic', lastBackupAt: 5 })
}

describe('backup', () => {
  it('names the file by local date', () => {
    expect(backupFileName(new Date('2026-03-09T23:30').getTime())).toBe(
      'sinoflash-backup-2026-03-09.json',
    )
  })

  it('contains everything, deleted cards too, but no device settings', async () => {
    await sample()
    const b = await roundTrip()
    expect(b.cards.map((c) => c.simplified)).toEqual(['一', '二', '三'])
    expect(b.sessions).toHaveLength(1)
    expect(b.results).toHaveLength(1)
    expect(b.study).toHaveLength(1)
    expect(b.settings).toEqual({ variant: 'zh-CN' })
  })

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('nope')).toThrow(/isn't JSON/)
    expect(() => parseBackup('{"app":"other"}')).toThrow(/isn't a SinoFlash backup/)
    expect(() => parseBackup('{"app":"sinoflash","format":99}')).toThrow(/newer version/)
    expect(() => parseBackup('{"app":"sinoflash","format":1,"cards":[]}')).toThrow(/sessions/)
  })

  it('replace: restores the backup exactly, keeping this computer’s device settings', async () => {
    await sample()
    const b = await roundTrip()
    await db.delete()
    await db.open()
    await word('別')
    await updateSettings({ micDeviceId: 'here-mic', script: 'traditional' })

    await restoreBackup(b, 'replace')
    expect(await words()).toBe('一三') // 別 is gone; deleted 二 restored as deleted
    expect(await db.cards.count()).toBe(3)
    expect(await db.results.count()).toBe(1)
    expect(await db.study.count()).toBe(1)
    const s = await getSettings()
    expect(s).toMatchObject({
      variant: 'zh-CN',
      script: 'both-traditional',
      micDeviceId: 'here-mic',
    })
  })

  it('merge: adds what is missing, newer edits win, nothing is deleted', async () => {
    await sample()
    const b = await roundTrip()
    const [one, , three] = b.cards
    // Here: 一 was edited later than the backup, 三 is older than the backup's copy.
    await updateCard(one.id, { meaning: 'one (newer here)' })
    await db.cards.update(three.id, { meaning: 'old', updatedAt: three.updatedAt - 1 })
    await db.results.clear()
    await db.study.update(b.study[0].id, { ms: 90_000 })
    await word('四')
    await updateSettings({ variant: 'zh-TW' })

    const summary = await restoreBackup(
      { ...b, cards: b.cards.map((c) => (c.id === three.id ? { ...c, meaning: 'three' } : c)) },
      'merge',
    )
    expect(summary).toEqual({ cardsAdded: 0, cardsUpdated: 1, sessionsAdded: 0, resultsAdded: 1 })
    const cards = await listCards()
    expect(cards.map((c) => [c.simplified, c.meaning])).toEqual([
      ['一', 'one (newer here)'],
      ['三', 'three'],
      ['四', '四'],
    ])
    expect((await db.study.get(b.study[0].id))!.ms).toBe(90_000) // the longer time stays
    expect((await getSettings()).variant).toBe('zh-TW') // settings untouched
  })

  it('merge into another browser: its cards keep their numbers, new ones slot in', async () => {
    await word('一')
    await word('二')
    const b = await roundTrip()
    await db.delete()
    await db.open()
    await word('甲') // position 1 here, like 一 in the backup

    const summary = await restoreBackup(b, 'merge')
    expect(summary.cardsAdded).toBe(2)
    expect(await words()).toBe('一甲二')
    const positions = (await db.cards.toArray()).map((c) => c.position).sort()
    expect(positions).toEqual([1, 2, 3])
  })
})

describe('library file', () => {
  const libraryRoundTrip = async () => parseBackup(JSON.stringify(await createLibraryExport()))

  it('names the file by local date', () => {
    expect(backupFileName(new Date('2026-03-09T23:30').getTime(), 'library')).toBe(
      'sinoflash-library-2026-03-09.json',
    )
  })

  it('holds just the live words: no deleted ones, drills, results, study time or settings', async () => {
    await sample()
    const raw = await createLibraryExport()
    expect(Object.keys(raw)).not.toContain('sessions') // older apps refuse it, not "restore" it
    const b = await libraryRoundTrip()
    expect(b.kind).toBe('library')
    expect(b.cards.map((c) => c.simplified)).toEqual(['一', '三'])
    expect([b.sessions, b.results, b.study, b.settings]).toEqual([[], [], [], {}])
  })

  it('merges words in and leaves drills, study time and settings alone', async () => {
    await sample()
    const b = await libraryRoundTrip()
    await db.delete()
    await db.open()
    await word('別')
    const s = await startSession({}, DEFAULT_SETTINGS)
    await updateSettings({ variant: 'zh-TW' })
    expect(await restoreBackup(b, 'merge')).toEqual({
      cardsAdded: 2,
      cardsUpdated: 0,
      sessionsAdded: 0,
      resultsAdded: 0,
    })
    expect(await words()).toBe('一別三') // 一 and 別 share number 1: the older one goes first
    expect((await db.sessions.toArray()).map((r) => r.id)).toEqual([s.id])
    expect((await getSettings()).variant).toBe('zh-TW')
  })

  it('cannot replace', async () => {
    await word('一')
    await expect(restoreBackup(await libraryRoundTrip(), 'replace')).rejects.toThrow(
      /only be merged/,
    )
    expect(await words()).toBe('一')
  })

  it('rejects a damaged library file, or a kind from a newer version', () => {
    const head = '"app":"sinoflash","format":1'
    expect(() => parseBackup(`{${head},"kind":"library"}`)).toThrow(/library file is damaged/)
    expect(() => parseBackup(`{${head},"kind":"deck","cards":[]}`)).toThrow(/newer version/)
  })
})
