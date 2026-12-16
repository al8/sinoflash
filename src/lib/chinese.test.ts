import { describe, expect, it } from 'vitest'
import { hanOnly, toPinyinSyllables, toSimplified, toTraditional } from './chinese'

describe('script conversion', () => {
  it('converts traditional to simplified and back', () => {
    expect(toSimplified('謝謝你')).toBe('谢谢你')
    expect(toTraditional('谢谢你')).toBe('謝謝你')
  })
})

describe('hanOnly', () => {
  it('strips punctuation, spaces and latin text', () => {
    expect(hanOnly('你好， world！ 嗎?')).toBe('你好嗎')
  })
})

describe('toPinyinSyllables', () => {
  it('gives tone-marked syllables', () => {
    expect(toPinyinSyllables('你好')).toEqual(['nǐ', 'hǎo'])
  })
  it('gives the same result for both scripts', () => {
    expect(toPinyinSyllables('謝謝')).toEqual(toPinyinSyllables('谢谢'))
  })
  it('can drop tones and ignores punctuation', () => {
    expect(toPinyinSyllables('你好！', { tones: false })).toEqual(['ni', 'hao'])
  })
  it('returns [] for text without Han characters', () => {
    expect(toPinyinSyllables('hello')).toEqual([])
  })
})
