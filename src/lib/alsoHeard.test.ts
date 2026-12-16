import { beforeAll, describe, expect, it } from 'vitest'
import { alsoHeard } from './alsoHeard'
import { type Dictionary, loadDictionary } from './dictionary'

let dict: Dictionary
beforeAll(async () => {
  dict = await loadDictionary()
})

describe('alsoHeard', () => {
  it('offers common words read the same way, not the word itself', () => {
    const out = alsoHeard(['是'], dict, 'zh-CN')
    expect(out).toEqual(expect.arrayContaining(['事', '试']))
    expect(out).not.toContain('是')
    expect(out.length).toBeLessThanOrEqual(6)
  })

  it("puts the recognizer's other guesses first, without punctuation or repeats", () => {
    const out = alsoHeard(['是。', '市', '市！', '是'], dict, 'zh-CN')
    expect(out[0]).toBe('市')
    expect(out.filter((w) => w === '市')).toHaveLength(1)
  })

  it('matches tones exactly', () => {
    // 十 is shí, not shì
    expect(alsoHeard(['事'], dict, 'zh-CN')).not.toContain('十')
  })

  it("uses the variant's script and reading", () => {
    const out = alsoHeard(['試'], dict, 'zh-TW')
    expect(out).toContain('事')
    expect(out).toContain('識') // traditional 识: shì in Taiwan (shí on the Mainland)
    expect(alsoHeard(['试'], dict, 'zh-CN')).not.toContain('识')
  })

  it('is empty for no Chinese', () => {
    expect(alsoHeard([], dict, 'zh-CN')).toEqual([])
    expect(alsoHeard(['hello'], dict, 'zh-CN')).toEqual([])
  })

  it('still works without the dictionary (recognizer guesses only)', () => {
    expect(alsoHeard(['是', '事'], null, 'zh-CN')).toEqual(['事'])
  })
})
