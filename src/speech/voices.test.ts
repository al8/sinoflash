import { describe, expect, it } from 'vitest'
import { pickVoice } from './voices'

const v = (name: string, lang: string, localService = true) =>
  ({ name, lang, localService, voiceURI: `uri:${name}`, default: false }) as SpeechSynthesisVoice

// The order Chrome lists them on macOS: the low-quality voices come first.
const MAC = [
  v('Eddy (Chinese (Taiwan))', 'zh-TW'),
  v('Flo (Chinese (Taiwan))', 'zh-TW'),
  v('Meijia', 'zh-TW'),
  v('Eddy (Chinese (China mainland))', 'zh-CN'),
  v('Tingting', 'zh-CN'),
  v('Google 國語（臺灣）', 'zh-TW', false),
  v('Samantha', 'en-US'),
  v('Grandma (English (US))', 'en-US'),
]

describe('pickVoice', () => {
  it('prefers the good macOS voice over the first one listed', () => {
    expect(pickVoice(MAC, 'zh-TW')?.name).toBe('Meijia')
    expect(pickVoice(MAC, 'zh-CN')?.name).toBe('Tingting')
    expect(pickVoice(MAC, 'en')?.name).toBe('Samantha')
  })

  it('prefers an Enhanced/Premium download of the preferred voice', () => {
    expect(pickVoice([...MAC, v('Meijia (Enhanced)', 'zh-TW')], 'zh-TW')?.name).toBe(
      'Meijia (Enhanced)',
    )
  })

  it("uses the user's chosen voice when it exists", () => {
    expect(pickVoice(MAC, 'zh-TW', 'uri:Flo (Chinese (Taiwan))')?.name).toBe(
      'Flo (Chinese (Taiwan))',
    )
    expect(pickVoice(MAC, 'zh-TW', 'uri:gone')?.name).toBe('Meijia')
  })

  it('avoids low-quality voices but still returns one if that is all there is', () => {
    const only = [v('Eddy (Chinese (Taiwan))', 'zh-TW'), v('Google 國語（臺灣）', 'zh-TW', false)]
    expect(pickVoice(only, 'zh-TW')?.name).toBe('Google 國語（臺灣）')
    expect(pickVoice([v('Eddy (Chinese (Taiwan))', 'zh-TW')], 'zh-TW')?.name).toBe(
      'Eddy (Chinese (Taiwan))',
    )
    expect(pickVoice([], 'zh-TW')).toBeUndefined()
  })

  it('handles underscore language tags (some Android browsers)', () => {
    expect(pickVoice([v('Meijia', 'zh_TW')], 'zh-TW')?.name).toBe('Meijia')
  })
})
