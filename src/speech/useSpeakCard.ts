import type { Card } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { speak } from './tts.ts'
import { pickVoice, useVoices } from './voices.ts'

/** Returns a function that reads a card's word aloud with the chosen variant, voice and speed. */
export function useSpeakCard(): (card: Pick<Card, 'simplified' | 'traditional'>) => void {
  const settings = useSettings()
  const voices = useVoices()
  return (card) =>
    speak(settings.variant === 'zh-TW' ? card.traditional : card.simplified, {
      voice: pickVoice(voices, settings.variant, settings.voiceURI),
      lang: settings.variant,
      rate: settings.rate,
    })
}
