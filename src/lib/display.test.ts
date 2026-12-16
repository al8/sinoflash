import { describe, expect, it } from 'vitest'
import { firstScript, hanziText, inFirstScript, scriptForms } from './display'

const xiexie = { simplified: '谢谢', traditional: '謝謝' }
const ni = { simplified: '你', traditional: '你' }

describe('script order', () => {
  it('shows both forms in the chosen order', () => {
    expect(hanziText(xiexie, 'both')).toBe('谢谢 / 謝謝')
    expect(hanziText(xiexie, 'both-traditional')).toBe('謝謝 / 谢谢')
    expect(scriptForms(xiexie, 'simplified')).toEqual(['谢谢'])
    expect(scriptForms(xiexie, 'traditional')).toEqual(['謝謝'])
  })

  it('shows identical forms once', () => {
    expect(scriptForms(ni, 'both')).toEqual(['你'])
    expect(scriptForms(ni, 'both-traditional')).toEqual(['你'])
  })

  it('writes added words in the first script', () => {
    expect(firstScript('both')).toBe('simplified')
    expect(firstScript('both-traditional')).toBe('traditional')
    expect(inFirstScript('謝謝', 'both')).toBe('谢谢')
    expect(inFirstScript('谢谢', 'both-traditional')).toBe('謝謝')
    expect(inFirstScript('谢谢', 'traditional')).toBe('謝謝')
  })
})
