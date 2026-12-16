import { describe, expect, it } from 'vitest'
import { voiceCommand } from './voiceCommands'

describe('voiceCommand', () => {
  it('understands English and Mandarin, in either script, ignoring case and punctuation', () => {
    expect(voiceCommand(['Next.'])).toBe('next')
    expect(voiceCommand(['next card'])).toBe('next')
    expect(voiceCommand(['下一個'])).toBe('next')
    expect(voiceCommand(['下一张'])).toBe('next')
    expect(voiceCommand(['Previous'])).toBe('previous')
    expect(voiceCommand(['go back'])).toBe('previous')
    expect(voiceCommand(['上一個。'])).toBe('previous')
  })

  it('checks every alternative', () => {
    expect(voiceCommand(['耐克斯', 'next'])).toBe('next')
  })

  it('ignores anything else', () => {
    expect(voiceCommand(['你好'])).toBeNull()
    expect(voiceCommand(['next time'])).toBeNull()
    expect(voiceCommand([])).toBeNull()
  })
})
