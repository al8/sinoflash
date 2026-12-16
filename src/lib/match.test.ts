import { describe, expect, it } from 'vitest'
import {
  digitsToHanzi,
  heardPinyin,
  matchAnswer,
  matchedChars,
  matchesCard,
  type MatchCard,
} from './match'

const card = (simplified: string, traditional: string, pinyin: string, pinyinTW = '') =>
  ({ simplified, traditional, pinyin, pinyinTW }) satisfies MatchCard

const NIHAO = card('你好', '你好', 'nǐ hǎo')
const XIEXIE = card('谢谢', '謝謝', 'xiè xie')
const XING = card('行', '行', 'xíng')
const LAJI = card('垃圾', '垃圾', 'lā jī', 'lè sè')
const WOMEN = card('我们明天见', '我們明天見', 'wǒmen míngtiān jiàn')
const BUKEQI = card('不客气', '不客氣', 'bù kè qi')
const LV = card('绿', '綠', 'lǜ')

const lenientTW = { tones: 'lenient', variant: 'zh-TW' } as const
const strictTW = { tones: 'strict', variant: 'zh-TW' } as const
const strictCN = { tones: 'strict', variant: 'zh-CN' } as const

describe('matchesCard', () => {
  it('accepts the same characters in either script, ignoring punctuation and spaces', () => {
    for (const opts of [lenientTW, strictTW, strictCN]) {
      expect(matchesCard('你好', NIHAO, opts)).toBe(true)
      expect(matchesCard('你好！', NIHAO, opts)).toBe(true)
      expect(matchesCard('谢谢', XIEXIE, opts)).toBe(true)
      expect(matchesCard('謝謝。', XIEXIE, opts)).toBe(true)
      expect(matchesCard('我們 明天見', WOMEN, opts)).toBe(true)
      // Same characters pass even when the reading differs by variant (Taiwan lè sè).
      expect(matchesCard('垃圾', LAJI, opts)).toBe(true)
    }
  })

  it('lenient: accepts homophones with any tone', () => {
    expect(matchesCard('妳好', NIHAO, lenientTW)).toBe(true) // nǐ hǎo, other character
    expect(matchesCard('醒', XING, lenientTW)).toBe(true) // xǐng
    expect(matchesCard('星', XING, lenientTW)).toBe(true) // xīng
    expect(matchesCard('拉机', LAJI, lenientTW)).toBe(true) // Mainland reading lā jī
    expect(matchesCard('樂色', LAJI, lenientTW)).toBe(true) // Taiwan reading lè sè
  })

  it('forgives wrong words before the answer (2+ characters), but not after it', () => {
    expect(matchesCard('嗯你好', NIHAO, lenientTW)).toBe(true)
    expect(matchesCard('我们明我們明天見', WOMEN, lenientTW)).toBe(true)
    expect(matchesCard('那个泥好', NIHAO, lenientTW)).toBe(true) // by sound
    expect(matchesCard('请行', XING, strictTW)).toBe(false) // single characters: said alone
    expect(matchesCard('不行', XING, lenientTW)).toBe(false)
    expect(matchesCard('你好吗', NIHAO, lenientTW)).toBe(false) // extra after
    expect(matchesCard('你好你', NIHAO, lenientTW)).toBe(false)
  })

  it('lenient: every syllable must match', () => {
    expect(matchesCard('请不行', card('行不行', '行不行', 'xíng bù xíng'), lenientTW)).toBe(false)
    expect(matchesCard('你', NIHAO, lenientTW)).toBe(false)
    expect(matchesCard('你好吗', NIHAO, lenientTW)).toBe(false)
    expect(matchesCard('是', XING, lenientTW)).toBe(false)
    expect(matchesCard('', NIHAO, lenientTW)).toBe(false)
    expect(matchesCard('hello', NIHAO, lenientTW)).toBe(false)
  })

  it('uses any reading of a character with several (行 xíng / háng)', () => {
    const bank = card('银行', '銀行', 'yín háng')
    expect(matchesCard('银行', bank, strictCN)).toBe(true)
    expect(matchesCard('银杭', bank, lenientTW)).toBe(true)
    expect(matchesCard('银形', bank, lenientTW)).toBe(false) // xíng is not háng
  })

  it('strict: tones must match', () => {
    expect(matchesCard('醒', XING, strictTW)).toBe(false)
    expect(matchesCard('形', XING, strictTW)).toBe(true) // xíng, same tone
    expect(matchesCard('泥好', NIHAO, strictCN)).toBe(false) // ní hǎo
  })

  it('strict: uses the selected variant reading', () => {
    expect(matchesCard('拉机', LAJI, strictCN)).toBe(true) // lā jī
    expect(matchesCard('拉机', LAJI, strictTW)).toBe(false) // Taiwan expects lè sè
    expect(matchesCard('樂色', LAJI, strictTW)).toBe(true)
  })

  it('strict: a neutral-tone syllable accepts any tone; tone changes are allowed', () => {
    expect(matchesCard('谢写', XIEXIE, strictTW)).toBe(true) // xiè xiě; card has neutral xie
    expect(matchesCard('不客器', BUKEQI, strictTW)).toBe(true) // bù/bú kè qì
    expect(matchesCard('不刻器', BUKEQI, strictTW)).toBe(true)
    expect(matchesCard('不渴器', BUKEQI, strictTW)).toBe(false) // kě ≠ kè
  })

  it('handles ü in either spelling', () => {
    expect(matchesCard('律', LV, lenientTW)).toBe(true)
    expect(matchesCard('律', card('绿', '綠', 'lv'), lenientTW)).toBe(true)
    expect(matchesCard('路', LV, lenientTW)).toBe(true) // lenient folds ü into u
    expect(matchesCard('路', LV, strictTW)).toBe(false)
  })

  it('reads digits as Chinese numbers', () => {
    expect(matchesCard('3', card('三', '三', 'sān'), lenientTW)).toBe(true)
    expect(matchesCard('12个', card('十二个', '十二個', 'shí èr gè'), lenientTW)).toBe(true)
  })
})

describe('matchAnswer', () => {
  const XBX = card('行不行', '行不行', 'xíng bù xíng')

  it('returns the first matching alternative, with every character right', () => {
    expect(matchAnswer(['请不行', '行不行', '形不行'], XBX, lenientTW)).toEqual({
      correct: true,
      index: 1,
      heard: '行不行',
      heardPinyin: 'xíng bù xíng',
      matched: [true, true, true],
      partial: false,
      falseStart: false,
    })
  })

  it('reports a partial answer, from the alternative with most characters right', () => {
    const r = matchAnswer(['请部', '请不行'], XBX, lenientTW)
    expect(r).toMatchObject({
      correct: false,
      index: -1,
      heard: '请不行',
      matched: [false, true, true],
      partial: true,
    })
  })

  it('flags a false start, but prefers a clean alternative', () => {
    expect(matchAnswer(['嗯你好'], NIHAO, lenientTW)).toMatchObject({
      correct: true,
      falseStart: true,
    })
    expect(matchAnswer(['嗯你好', '你好'], NIHAO, lenientTW)).toMatchObject({
      correct: true,
      index: 1,
      falseStart: false,
    })
  })

  it('reports the best guess when nothing is right', () => {
    const r = matchAnswer(['是', '事'], XING, lenientTW)
    expect(r).toEqual({
      correct: false,
      index: -1,
      heard: '是',
      heardPinyin: 'shì',
      matched: [false],
      partial: false,
      falseStart: false,
    })
    expect(matchAnswer([], XING, lenientTW)).toMatchObject({
      correct: false,
      heard: '',
      matched: [false],
      partial: false,
    })
  })
})

describe('matchedChars', () => {
  it('marks each card character, by character or by reading', () => {
    expect(matchedChars('我們明天件', WOMEN, lenientTW)).toEqual([true, true, true, true, true]) // 件 = jiàn
    expect(matchedChars('我們明天走', WOMEN, lenientTW)).toEqual([true, true, true, true, false])
    expect(matchedChars('你', NIHAO, lenientTW)).toEqual([true, false])
    expect(matchedChars('hello', NIHAO, lenientTW)).toEqual([false, false])
  })

  it('lines up around a missing or extra character', () => {
    expect(matchedChars('我們天見', WOMEN, lenientTW)).toEqual([true, true, false, true, true])
    expect(matchedChars('我們的明天見', WOMEN, lenientTW)).toEqual([true, true, true, true, true])
    expect(matchedChars('好', NIHAO, lenientTW)).toEqual([false, true])
  })

  it('follows the tone setting', () => {
    expect(matchedChars('醒不行', card('行不行', '行不行', 'xíng bù xíng'), lenientTW)).toEqual([
      true,
      true,
      true,
    ])
    expect(matchedChars('醒不行', card('行不行', '行不行', 'xíng bù xíng'), strictTW)).toEqual([
      false,
      true,
      true,
    ])
    expect(matchedChars('谢写', XIEXIE, strictTW)).toEqual([true, true]) // neutral tone
  })

  it('uses the reading that fits better; the selected variant on a tie', () => {
    expect(matchedChars('拉机', LAJI, lenientTW)).toEqual([true, true]) // Mainland fits
    expect(matchedChars('樂機', LAJI, lenientTW)).toEqual([true, false]) // lè ✓, jī ≠ sè
    expect(matchedChars('拉色', LAJI, lenientTW)).toEqual([false, true]) // tie: Taiwan lè sè
    expect(matchedChars('拉色', LAJI, { ...lenientTW, variant: 'zh-CN' })).toEqual([true, false])
  })
})

describe('helpers', () => {
  it('digitsToHanzi', () => {
    expect(digitsToHanzi('3')).toBe('三')
    expect(digitsToHanzi('10')).toBe('十')
    expect(digitsToHanzi('12')).toBe('十二')
    expect(digitsToHanzi('25')).toBe('二十五')
    expect(digitsToHanzi('2024年')).toBe('二零二四年')
    expect(digitsToHanzi('07')).toBe('零七')
  })

  it('heardPinyin converts either script', () => {
    expect(heardPinyin('我們明天見')).toBe('wǒ men míng tiān jiàn')
    expect(heardPinyin('hello')).toBe('')
  })

  describe('heardPinyin', () => {
    const lese = { simplified: '垃圾', traditional: '垃圾', pinyin: 'lā jī', pinyinTW: 'lè sè' }
    it("reads the card's characters the card's way, in the selected variant", () => {
      expect(heardPinyin('垃圾', lese, { tones: 'lenient', variant: 'zh-TW' })).toBe('lè sè')
      expect(heardPinyin('垃圾', lese, { tones: 'lenient', variant: 'zh-CN' })).toBe('lā jī')
      expect(heardPinyin('我說垃圾', lese, { tones: 'lenient', variant: 'zh-TW' })).toBe(
        'wǒ shuō lè sè',
      )
    })
    it('reads other characters from the dictionary', () => {
      expect(heardPinyin('請不行')).toBe('qǐng bù xíng')
      expect(heardPinyin('拉機', lese, { tones: 'lenient', variant: 'zh-TW' })).toBe('lā jī')
    })
    it('matchAnswer reports it', () => {
      const r = matchAnswer(['垃圾'], lese, { tones: 'lenient', variant: 'zh-TW' })
      expect(r.heardPinyin).toBe('lè sè')
    })
  })
})
