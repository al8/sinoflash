import { beforeAll, describe, expect, it } from 'vitest'
import { type Dictionary, loadDictionary } from './dictionary'
import { fallbackDraft, lookupDraft, parseImport, shortMeaning } from './cardDraft'

let dict: Dictionary
beforeAll(async () => {
  dict = await loadDictionary()
})

describe('lookupDraft', () => {
  it('fills everything from the dictionary, in either script', () => {
    for (const w of ['谢谢', '謝謝']) {
      const { readings, inDictionary } = lookupDraft(w, dict)
      expect(inDictionary).toBe(true)
      expect(readings[0]).toMatchObject({
        simplified: '谢谢',
        traditional: '謝謝',
        pinyin: 'xiè xie',
      })
      expect(readings[0].meaning).toContain('thank')
    }
  })

  it('fills a short meaning: the first 3 senses, without "(bound form)"', () => {
    expect(lookupDraft('行', dict).readings[0].meaning).toBe('to walk; to go; to travel')
    expect(lookupDraft('是', dict).readings[0].meaning).toBe('to be; correct; right')
    expect(lookupDraft('把', dict).readings[0].meaning).toBe('to hold; to grasp')
  })

  it('offers every reading, most likely first', () => {
    expect(lookupDraft('行', dict).readings.map((r) => r.pinyin)).toEqual(['xíng', 'háng'])
  })

  it('prefers the traditional form that was typed', () => {
    expect(lookupDraft('髮', dict).readings[0]).toMatchObject({
      traditional: '髮',
      pinyin: 'fà',
      pinyinTW: 'fǎ',
    })
    expect(lookupDraft('發', dict).readings[0]).toMatchObject({ traditional: '發', pinyin: 'fā' })
  })

  it('falls back to script conversion + generated pinyin for phrases not in the dictionary', () => {
    const { readings, inDictionary } = lookupDraft('我們明天見', dict)
    expect(inDictionary).toBe(false)
    expect(readings).toEqual([
      {
        simplified: '我们明天见',
        traditional: '我們明天見',
        pinyin: 'wǒ men míng tiān jiàn',
        pinyinTW: '',
        meaning: '',
      },
    ])
  })

  it('works without a dictionary (still loading)', () => {
    expect(lookupDraft('你好', null).readings[0]).toEqual(fallbackDraft('你好'))
  })
})

describe('shortMeaning', () => {
  it('drops notes, keeps a note-only sense, stops near 30 characters', () => {
    expect(shortMeaning("to send out; to show (one's feeling); to issue")).toBe(
      'to send out; to show; to issue',
    )
    expect(shortMeaning('(completed action marker); (modal particle)')).toBe(
      'completed action marker',
    )
    expect(shortMeaning('to be able to (do sth); can (dialect (rare)); may')).toBe(
      'to be able to; can; may',
    )
    expect(shortMeaning('a very long first sense that is over the limit; second')).toBe(
      'a very long first sense that is over the limit',
    )
  })
})

describe('parseImport', () => {
  it('reads hanzi-only lines, comma or tab separated fields, and tags', () => {
    const text = [
      'hanzi, meaning, tags',
      '你好',
      '',
      '# a comment',
      '謝謝, thank you, hsk1;polite',
      '垃圾\tgarbage\thome',
      '行，"OK, fine"，hsk1；verbs',
      'hello, not chinese',
    ].join('\n')
    expect(parseImport(text)).toEqual([
      { line: 2, word: '你好', meaning: '', tags: [] },
      { line: 5, word: '謝謝', meaning: 'thank you', tags: ['hsk1', 'polite'] },
      { line: 6, word: '垃圾', meaning: 'garbage', tags: ['home'] },
      { line: 7, word: '行', meaning: 'OK, fine', tags: ['hsk1', 'verbs'] },
    ])
  })
})
