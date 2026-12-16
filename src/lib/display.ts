import type { Card, Script, Settings } from '../db/types.ts'
import { toSimplified, toTraditional } from './chinese.ts'

type Hanzi = Pick<Card, 'simplified' | 'traditional'>

/** The script shown first (or only): how words being added are written, too. */
export const firstScript = (script: Script): 'simplified' | 'traditional' =>
  script === 'traditional' || script === 'both-traditional' ? 'traditional' : 'simplified'

/** The forms to show, in the setting's order; both forms show once if they're identical. */
export function scriptForms(card: Hanzi, script: Script): string[] {
  const first = card[firstScript(script)]
  if (script === 'simplified' || script === 'traditional') return [first]
  const second = script === 'both' ? card.traditional : card.simplified
  return first === second ? [first] : [first, second]
}

/** The hanzi to show for the script setting, e.g. "谢谢 / 謝謝". */
export const hanziText = (card: Hanzi, script: Script): string =>
  scriptForms(card, script).join(' / ')

/** A word (in either script) written in the setting's first script. */
export const inFirstScript = (word: string, script: Script): string =>
  firstScript(script) === 'traditional' ? toTraditional(word) : toSimplified(word)

/** The reading for the variant: Taiwan cards use their Taiwan reading when they have one. */
export function pinyinFor(
  card: Pick<Card, 'pinyin' | 'pinyinTW'>,
  variant: Settings['variant'],
): string {
  return variant === 'zh-TW' && card.pinyinTW ? card.pinyinTW : card.pinyin
}
