import { describe, expect, it } from 'vitest'
import { numberedToMarks, syllableToMarks } from './pinyinNumbers'

describe('numberedToMarks', () => {
  it.each([
    ['ni3 hao3', 'nǐ hǎo'],
    ['la1 ji1', 'lā jī'],
    ['le4 se4', 'lè sè'],
    ['xie4 xie5', 'xiè xie'],
    ['xing2', 'xíng'],
    ['nu:3 er2', 'nǚ ér'],
    ['lu:4', 'lǜ'],
    ['dou1', 'dōu'],
    ['gui4', 'guì'],
    ['liu2', 'liú'],
    ['huai4', 'huài'],
    ['Bei3 jing1', 'Běi jīng'],
    ['Ou1 zhou1', 'Ōu zhōu'],
    ['er4', 'èr'],
    ['xiang4 r5', 'xiàng r'],
    ['A1 la1 bo2', 'Ā lā bó'],
  ])('%s -> %s', (from, to) => {
    expect(numberedToMarks(from)).toBe(to)
  })

  it('passes through non-syllable tokens', () => {
    expect(numberedToMarks('Ma3 · Ke4 si1')).toBe('Mǎ · Kè sī')
    expect(syllableToMarks('A')).toBe('A')
    expect(syllableToMarks(',')).toBe(',')
  })
})
