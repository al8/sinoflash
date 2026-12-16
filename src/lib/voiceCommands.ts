// Spoken commands (Learn and the drill). The recognizer runs in Mandarin, so English words may
// come back in Latin letters ("Next") or not at all; the Mandarin forms are a fallback.
// 不知道 ("I don't know") asks for the answer.
import { toSimplified } from './chinese.ts'

export type VoiceCommand = 'next' | 'previous' | 'skip' | 'dont-know'

const COMMANDS: Record<VoiceCommand, string[]> = {
  next: ['next', 'nextcard', 'nextone', '下一个', '下一张', '下个', '下一'],
  previous: ['previous', 'previouscard', 'back', 'goback', '上一个', '上一张', '上个', '上一'],
  skip: ['skip', 'skipit', 'skipthis', 'pass', '跳过', '跳过去', '下一题'],
  'dont-know': ['不知道', '我不知道', '不知', '我不知'], // 不知: the recognizer often drops 道
}

/** "Next." / "下一個" → 'next', "不知道" → 'dont-know'; else null. Checks every alternative. */
export function voiceCommand(alternatives: readonly string[]): VoiceCommand | null {
  for (const alt of alternatives) {
    const said = toSimplified(alt)
      .toLowerCase()
      .replace(/[^\p{Letter}]/gu, '')
    for (const [cmd, words] of Object.entries(COMMANDS) as [VoiceCommand, string[]][])
      if (words.includes(said)) return cmd
  }
  return null
}
