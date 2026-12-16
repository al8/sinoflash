import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addCard, listCards } from '../db/cards'
import { db } from '../db/db'
import ImportPanel from './ImportPanel'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await addCard({
    simplified: '谢谢',
    traditional: '謝謝',
    pinyin: 'xiè xie',
    meaning: 'thanks a lot',
    tags: ['polite'],
  })
})

async function previewOf(text: string) {
  const onImported = vi.fn()
  render(<ImportPanel tagSuggestions={[]} onClose={() => {}} onImported={onImported} />)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
  const preview = await screen.findByRole('button', { name: 'Preview' }, { timeout: 5000 })
  fireEvent.click(preview)
  await screen.findByRole('table')
  return onImported
}

const rowOf = (word: string) =>
  screen.getByRole('checkbox', { name: new RegExp(word) }).closest('tr')!

describe('Import: words already in the library', () => {
  it('adds only the new tags to the existing card', async () => {
    const onImported = await previewOf('谢谢, ignored, hsk1;polite\n你好')
    const row = rowOf('谢谢')
    // What the card has is gray; the new tag is dark.
    expect(within(row).getByRole('textbox', { name: 'Meaning' })).toHaveValue('thanks a lot')
    expect(within(row).getByRole('textbox', { name: 'Meaning' })).toHaveClass('old')
    expect(within(row).getByText('polite')).toHaveClass('old')
    expect(within(row).getByText(/hsk1/)).toHaveClass('new-tag')
    expect(within(row).getByText(/adds the new tags/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Update 谢谢' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Add 1 word · update 1' }))
    await waitFor(() => expect(onImported).toHaveBeenCalledWith(1, 1))
    const cards = await listCards()
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({ meaning: 'thanks a lot', tags: ['hsk1', 'polite'] })
  }, 10000)

  it('leaves a word with nothing new unticked', async () => {
    await previewOf('谢谢, , polite')
    const box = screen.getByRole('checkbox', { name: 'Update 谢谢' })
    expect(box).not.toBeChecked()
    expect(box).toBeDisabled()
    expect(screen.getByText(/nothing new/)).toBeInTheDocument()
  }, 10000)

  it('can change the meaning of a word already in the library', async () => {
    const onImported = await previewOf('谢谢, , polite')
    const box = screen.getByRole('checkbox', { name: 'Update 谢谢' })
    expect(box).not.toBeChecked()
    const meaning = screen.getByRole('textbox', { name: 'Meaning' })
    fireEvent.change(meaning, { target: { value: 'thank you' } })
    expect(meaning).not.toHaveClass('old') // the change shows dark
    expect(box).toBeChecked()
    expect(screen.getByText(/updates the meaning/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Update 1 word' }))
    await waitFor(() => expect(onImported).toHaveBeenCalledWith(0, 1))
    const [card] = await listCards()
    expect(card).toMatchObject({ meaning: 'thank you', tags: ['polite'] })
  }, 10000)

  it('changing the meaning back unticks the row', async () => {
    await previewOf('谢谢, , polite')
    const meaning = screen.getByRole('textbox', { name: 'Meaning' })
    fireEvent.change(meaning, { target: { value: 'thank you' } })
    fireEvent.change(meaning, { target: { value: 'thanks a lot' } })
    expect(screen.getByRole('checkbox', { name: 'Update 谢谢' })).not.toBeChecked()
  }, 10000)
})
