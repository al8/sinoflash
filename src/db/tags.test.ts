import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCard,
  deleteCard,
  deleteCards,
  deleteTag,
  editTags,
  listCards,
  renameTag,
  restoreCards,
  tagCounts,
  undoTags,
} from './cards'
import { db } from './db'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const word = (w: string, tags: string[]) =>
  addCard({ simplified: w, traditional: w, pinyin: '', meaning: w, tags })
const tagsOf = async () =>
  Object.fromEntries((await db.cards.toArray()).map((c) => [c.simplified, c.tags.join(' ')]))

describe('bulk tag edits', () => {
  it('adds and removes tags on the chosen cards, touching only those that change', async () => {
    const a = await word('一', ['hsk1', 'num'])
    const b = await word('二', ['num'])
    const c = await word('三', [])
    const before = (await db.cards.get(b.id))!.updatedAt
    const undo = await editTags([a.id, b.id], { add: ['Numbers'], remove: ['hsk1'] })
    expect(await tagsOf()).toEqual({ 一: 'num numbers', 二: 'num numbers', 三: '' })
    expect(undo.words).toBe(2)

    // Nothing to change on 二 now: it isn't saved again.
    const again = await editTags([b.id, c.id], { add: ['num'] })
    expect(again.before.map((x) => x.id)).toEqual([c.id])
    expect((await db.cards.get(b.id))!.updatedAt).toBeGreaterThanOrEqual(before)

    await undoTags(undo)
    expect(await tagsOf()).toEqual({ 一: 'hsk1 num', 二: 'num', 三: 'num' })
  })

  it('leaves deleted cards alone', async () => {
    const a = await word('一', [])
    await deleteCard(a.id)
    expect((await editTags([a.id], { add: ['x'] })).words).toBe(0)
    expect(await tagsOf()).toEqual({ 一: '' })
  })

  it('renames a tag everywhere (deleted cards too), counting live words', async () => {
    await word('一', ['hsk1'])
    const b = await word('二', ['hsk1', 'num'])
    await deleteCard(b.id)
    const undo = await renameTag('hsk1', 'HSK 1')
    expect(await tagsOf()).toEqual({ 一: 'hsk-1', 二: 'hsk-1 num' })
    expect(undo.words).toBe(1)
    await undoTags(undo)
    expect(await tagsOf()).toEqual({ 一: 'hsk1', 二: 'hsk1 num' })
  })

  it('renaming onto a tag in use merges them', async () => {
    await word('一', ['one', 'uno'])
    await word('二', ['uno'])
    await renameTag('uno', 'one')
    expect(await tagsOf()).toEqual({ 一: 'one', 二: 'one' })
    expect([...(await tagCounts())]).toEqual([['one', 2]])
  })

  it('deletes a tag from every word, and undo puts it back', async () => {
    await word('一', ['a', 'b'])
    await word('二', ['b'])
    const undo = await deleteTag('b')
    expect(await tagsOf()).toEqual({ 一: 'a', 二: '' })
    await undoTags(undo)
    expect(await tagsOf()).toEqual({ 一: 'a b', 二: 'b' })
  })
})

describe('bulk delete', () => {
  it('deletes the chosen live words, and undo brings them back in their places', async () => {
    const [a, , c] = [await word('一', []), await word('二', []), await word('三', [])]
    await deleteCard(c.id)
    const ids = await deleteCards([a.id, c.id])
    expect(ids).toEqual([a.id]) // 三 was already deleted
    expect((await listCards()).map((x) => x.simplified)).toEqual(['二'])
    await restoreCards(ids)
    expect((await listCards()).map((x) => x.simplified)).toEqual(['一', '二'])
  })
})
