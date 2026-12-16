// TypeScript's DOM lib has the event/result types but not the recognizer itself.
// Minimal declaration of the Web Speech API recognizer (standard + WebKit-prefixed).

interface SpeechRecognitionEventMap {
  audiostart: Event
  audioend: Event
  end: Event
  error: SpeechRecognitionErrorEvent
  nomatch: SpeechRecognitionEvent
  result: SpeechRecognitionEvent
  soundstart: Event
  soundend: Event
  speechstart: Event
  speechend: Event
  start: Event
}

interface SpeechRecognition extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  // Newer Chrome additions (feature-detect before relying on them):
  /** Run recognition on-device instead of in the cloud. */
  processLocally?: boolean
  /** Contextual biasing: words/phrases the recognizer should favour. */
  phrases?: SpeechRecognitionPhrase[]
  /** 'command' (Chrome default) | 'dictation' | 'conversation' */
  quality?: string
  /** Optional audio track: recognize from a specific microphone. */
  start(audioTrack?: MediaStreamTrack): void
  stop(): void
  abort(): void
  addEventListener<K extends keyof SpeechRecognitionEventMap>(
    type: K,
    listener: (this: SpeechRecognition, ev: SpeechRecognitionEventMap[K]) => void,
  ): void
}

type SpeechAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
interface SpeechRecognitionOptions {
  langs: string[]
  processLocally?: boolean
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognition
  available?(options: SpeechRecognitionOptions): Promise<SpeechAvailability>
  /** Download the on-device model; resolves true when installed. */
  install?(options: SpeechRecognitionOptions): Promise<boolean>
}

declare class SpeechRecognitionPhrase {
  constructor(phrase: string, boost?: number)
  readonly phrase: string
  readonly boost: number
}

interface Window {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
  SpeechRecognitionPhrase?: typeof SpeechRecognitionPhrase
}
