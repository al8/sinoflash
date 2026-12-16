import { beforeAll, describe, expect, it } from 'vitest'
import { type Dictionary, loadDictionary } from './dictionary'

let dict: Dictionary
beforeAll(async () => {
  dict = await loadDictionary()
})

describe('bundled dictionary', () => {
  it('loads ~20k entries with a source date', () => {
    expect(dict.size).toBeGreaterThan(15000)
    expect(dict.sourceDate).toMatch(/^\d{4}-\d{2}-\d{2}/)
  })

  it('finds a word typed in either script', () => {
    const [simp] = dict.lookup('谢谢')
    const [trad] = dict.lookup('謝謝')
    expect(simp).toEqual(trad)
    expect(simp).toMatchObject({
      traditional: '謝謝',
      simplified: '谢谢',
      pinyin: 'xiè xie',
      hsk: 1,
    })
    expect(simp.meaning).toContain('thank')
  })

  it('returns every reading, most likely first', () => {
    expect(dict.lookup('行').map((e) => e.pinyin)).toEqual(['xíng', 'háng'])
  })

  it('has whole-word Taiwan readings only', () => {
    expect(dict.lookup('垃圾')[0]).toMatchObject({ pinyin: 'lā jī', pinyinTW: 'lè sè' })
    expect(dict.lookup('行')[0].pinyinTW).toBeUndefined() // Taiwan xìng applies to one sense only
  })

  it('keeps distinct traditional characters that share a simplified form', () => {
    const forms = dict.lookup('发').map((e) => e.traditional)
    expect(forms).toEqual(expect.arrayContaining(['發', '髮']))
    expect(dict.lookup('髮')[0]).toMatchObject({ simplified: '发', pinyin: 'fà' })
  })

  it('ignores punctuation and spaces, and returns [] for unknown words', () => {
    expect(dict.lookup(' 你好！')[0].pinyin).toBe('nǐ hǎo')
    expect(dict.lookup('hello')).toEqual([])
    expect(dict.lookup('我們明天見')).toEqual([]) // phrases aren't dictionary entries
  })

  it('has no variant-only or classifier-only senses', () => {
    for (const e of dict.lookup('是')) expect(e.meaning).not.toMatch(/^variant of|^CL:/)
  })
})
