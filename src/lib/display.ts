import type { Card, Settings } from '../db/types.ts'

type Hanzi = Pick<Card, 'simplified' | 'traditional'>

/** The hanzi to show for the script setting; "Both" shows one form if they're identical. */
export function hanziText(card: Hanzi, script: Settings['script']): string {
  if (script === 'simplified') return card.simplified
  if (script === 'traditional') return card.traditional
  return card.simplified === card.traditional
    ? card.simplified
    : `${card.simplified} · ${card.traditional}`
}

/** The reading for the variant: Taiwan cards use their Taiwan reading when they have one. */
export function pinyinFor(
  card: Pick<Card, 'pinyin' | 'pinyinTW'>,
  variant: Settings['variant'],
): string {
  return variant === 'zh-TW' && card.pinyinTW ? card.pinyinTW : card.pinyin
}
