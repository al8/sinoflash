// Spoken navigation in Learn mode. The recognizer runs in Mandarin, so English words may
// come back in Latin letters ("Next") or not at all; the Mandarin forms are a fallback.
import { toSimplified } from './chinese.ts'

export type VoiceCommand = 'next' | 'previous'

const COMMANDS: Record<VoiceCommand, string[]> = {
  next: ['next', 'nextcard', 'nextone', '下一个', '下一张', '下个', '下一'],
  previous: ['previous', 'previouscard', 'back', 'goback', '上一个', '上一张', '上个', '上一'],
}

/** "Next." / "下一個" → 'next'; anything else → null. Checks every alternative. */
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
