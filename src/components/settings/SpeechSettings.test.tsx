import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../db/db'
import { getSettings } from '../../db/settings'
import { LanguageSettings } from './DrillSettings'
import SpeechSettings from './SpeechSettings'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('Settings → Speech', () => {
  it('saves the variant (App → Language) and tones', async () => {
    render(
      <>
        <LanguageSettings />
        <SpeechSettings />
      </>,
    )
    expect(screen.getByRole('radio', { name: 'Taiwan' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Mainland' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Strict' }))
    await waitFor(async () => {
      const s = await getSettings()
      expect(s.variant).toBe('zh-CN')
      expect(s.tones).toBe('strict')
    })
    expect(await screen.findByText(/Tones must match the Mainland reading/)).toBeInTheDocument()
  })

  it('falls back to cloud recognition without the browser API, and disables boost', async () => {
    render(<SpeechSettings />)
    expect(await screen.findByText(/this browser can't recognize on-device/)).toBeInTheDocument()
    expect(screen.getByLabelText('On-device recognition')).toBeChecked()
    expect(
      screen.getByText("Uses cloud recognition: on-device isn't available here."),
    ).toBeVisible()
    expect(screen.getByLabelText("Boost the card's word")).toBeDisabled()
  })

  it('has a recognition check under the microphone', () => {
    render(<SpeechSettings />)
    expect(screen.getByText('Recognition check')).toBeInTheDocument()
    // jsdom has no speech recognition, so the tester says so in place of its 🎤 button.
    expect(screen.getByText(/Speech recognition isn't available/)).toBeInTheDocument()
  })

  it('saves the Chinese and English speeds separately', async () => {
    render(<SpeechSettings />)
    fireEvent.change(screen.getByLabelText('Chinese speed'), { target: { value: '0.75' } })
    fireEvent.change(screen.getByLabelText('English speed'), { target: { value: '1.2' } })
    await waitFor(async () => {
      const s = await getSettings()
      expect(s.rate).toBe(0.75)
      expect(s.englishRate).toBe(1.2)
    })
  })
})
