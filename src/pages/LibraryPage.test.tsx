import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { addCard } from '../db/cards'
import { db } from '../db/db'
import LibraryPage from './LibraryPage'

beforeEach(async () => {
  await db.delete()
  await db.open()
  for (const [w, tags] of [
    ['一', ['hsk1', 'num']],
    ['二', ['num']],
    ['茶', ['food']],
  ] as const)
    await addCard({ simplified: w, traditional: w, pinyin: '', meaning: w, tags: [...tags] })
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <LibraryPage />
    </MemoryRouter>,
  )
const tagsOf = async () =>
  Object.fromEntries((await db.cards.toArray()).map((c) => [c.simplified, c.tags.join(' ')]))
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('Library: bulk tags', () => {
  it('selects words, adds and removes tags, and can undo', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
    // In select mode a row toggles its selection instead of opening the editor.
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select 一' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select 二' }))
    expect(screen.getByRole('checkbox', { name: 'Select 一' })).toBeChecked()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    click('Edit tags…')
    const dialog = screen.getByRole('dialog', { name: 'Edit tags' })
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Edit tags of 2 words')
    const input = within(dialog).getByLabelText('Add tag')
    fireEvent.change(input, { target: { value: 'count' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    // The selected words' tags, with how many have each; num is on both.
    fireEvent.click(within(dialog).getByRole('button', { name: 'num 2' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply to 2 words' }))

    expect(await screen.findByText('Tags added count; removed num on 2 words')).toBeInTheDocument()
    await waitFor(async () =>
      expect(await tagsOf()).toEqual({ 一: 'count hsk1', 二: 'count', 茶: 'food' }),
    )
    click('Undo')
    await waitFor(async () =>
      expect(await tagsOf()).toEqual({ 一: 'hsk1 num', 二: 'num', 茶: 'food' }),
    )
  })

  it('"Select all shown" follows the search and tag filter; Done clears the selection', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^num/ }))
    click('Select')
    fireEvent.click(await screen.findByRole('button', { name: 'Select all shown (2)' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    click('Unselect shown')
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit tags…' })).toBeDisabled()
    click('Select all shown (2)')
    click('Done')
    expect(screen.queryByText(/selected/)).toBeNull()
    // Rows open the editor again.
    fireEvent.click(screen.getByRole('button', { name: 'Edit 一' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

describe('Library: tag filter', () => {
  it('shows words with any picked tag; Match All narrows to words with every one', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^num/ }))
    expect(await screen.findByText('2 of 3')).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Match tags' })).toBeNull() // one tag
    click(/^food/)
    expect(await screen.findByText('3 of 3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    expect(await screen.findByText('0 of 3')).toBeInTheDocument()
    click(/^food/)
    click(/^hsk1/)
    expect(await screen.findByText('1 of 3')).toBeInTheDocument() // num + hsk1, all: 一
    fireEvent.click(screen.getByRole('radio', { name: 'Any' }))
    expect(await screen.findByText('2 of 3')).toBeInTheDocument()
  })
})

describe('Library: bulk delete', () => {
  it('deletes the selected words after confirming, with undo', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
    expect(screen.getByRole('button', { name: 'Delete…' })).toBeDisabled()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select 一' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select 茶' }))
    click('Delete…')
    expect(screen.getByText('Delete 2 words?')).toBeInTheDocument()
    click('Cancel')
    expect(await screen.findByText('3 words')).toBeInTheDocument() // nothing deleted
    click('Delete…')
    click('Yes, delete')
    expect(await screen.findByText('Deleted 2 words')).toBeInTheDocument()
    expect(await screen.findByText('1 word')).toBeInTheDocument()
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    click('Undo')
    expect(await screen.findByText('3 words')).toBeInTheDocument()
  })
})

describe('Library: Manage tags', () => {
  it('renames, merges and deletes tags across the library', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Manage tags…' }))
    const dialog = screen.getByRole('dialog', { name: 'Manage tags' })
    const row = (t: string) => within(dialog).getByText(t, { selector: '.chip' }).closest('li')!

    // Rename hsk1 → hsk-1.
    fireEvent.click(within(row('hsk1')).getByRole('button', { name: 'Rename' }))
    const name = within(dialog).getByLabelText('New name for hsk1')
    fireEvent.change(name, { target: { value: 'HSK 1' } })
    fireEvent.click(within(name.closest('form')!).getByRole('button', { name: 'Rename' }))
    expect(await screen.findByText('Renamed hsk1 into hsk-1 on 1 word')).toBeInTheDocument()

    // Rename food → num merges them.
    fireEvent.click(
      within(await waitFor(() => row('food'))).getByRole('button', { name: 'Rename' }),
    )
    fireEvent.change(within(dialog).getByLabelText('New name for food'), {
      target: { value: 'num' },
    })
    expect(within(dialog).getByText(/num is already on 2 words/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }))
    expect(await screen.findByText('Merged food into num on 1 word')).toBeInTheDocument()

    // Delete num (now on all 3), after confirming.
    await waitFor(() => expect(row('num')).toHaveTextContent('num 3'))
    fireEvent.click(within(await waitFor(() => row('num'))).getByRole('button', { name: 'Delete' }))
    expect(dialog.querySelector('.warn-text')).toHaveTextContent(
      'Remove num from 3 words? The words stay.',
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete tag' }))
    expect(await screen.findByText('Removed num from 3 words')).toBeInTheDocument()
    await waitFor(async () => expect(await tagsOf()).toEqual({ 一: 'hsk-1', 二: '', 茶: '' }))
  })

  it('a filtered tag that gets renamed drops out of the filter', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^food/ }))
    expect(await screen.findByText('1 of 3')).toBeInTheDocument()
    click('Manage tags…')
    const dialog = screen.getByRole('dialog', { name: 'Manage tags' })
    const li = within(dialog).getByText('food', { selector: '.chip' }).closest('li')!
    fireEvent.click(within(li).getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete tag' }))
    expect(await screen.findByText('3 words')).toBeInTheDocument()
  })
})

describe('Library: decks', () => {
  const picker = () => screen.getByRole('combobox', { name: 'Deck' }) as HTMLSelectElement
  const rows = () =>
    screen.queryAllByRole('button', { name: /^Edit / }).map((r) => r.getAttribute('aria-label'))

  it('creates a deck, adds selected words, filters by it and takes words out', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Edit 一' })
    // New deck… opens the Decks panel; creating one picks it.
    fireEvent.change(picker(), { target: { value: '__new' } })
    const dialog = await screen.findByRole('dialog', { name: 'Decks' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'New deck name' }), {
      target: { value: 'Numbers' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    await screen.findByText('Numbers', { selector: 'strong' }) // the empty-deck hint
    await waitFor(() => expect(picker().selectedOptions[0].textContent).toBe('Numbers (0)'))

    // Back to all words; select 一 and 二, Add to deck… → Numbers.
    fireEvent.change(picker(), { target: { value: '' } })
    click('Select')
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select 一' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select 二' }))
    click('Add to deck…')
    const add = await screen.findByRole('dialog', { name: 'Add to deck' })
    fireEvent.click(within(add).getByRole('button', { name: 'Add to Numbers' }))
    expect(await screen.findByText('Added 2 words to Numbers')).toBeInTheDocument()
    click('Done')

    // Picking the deck shows just its words.
    const id = [...picker().options].find((o) => o.textContent === 'Numbers (2)')!.value
    fireEvent.change(picker(), { target: { value: id } })
    await waitFor(() => expect(rows()).toEqual(['Edit 一', 'Edit 二']))

    // Remove from deck (only offered with a deck picked), with undo.
    click('Select')
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select 一' }))
    click('Remove from deck')
    expect(await screen.findByText('Took 1 word out of Numbers')).toBeInTheDocument()
    click('Done')
    await waitFor(() => expect(rows()).toEqual(['Edit 二']))
    expect(await db.cards.count()).toBe(3) // the word itself stays
    click('Undo')
    await waitFor(() => expect(rows()).toEqual(['Edit 一', 'Edit 二']))
  })

  it('a word added while a deck is picked goes into it', async () => {
    const { createDeck } = await import('../db/decks')
    const d = await createDeck('Trip')
    renderPage()
    await screen.findByRole('button', { name: 'Edit 一' })
    await waitFor(() => expect(picker().options.length).toBeGreaterThan(2))
    fireEvent.change(picker(), { target: { value: d.id } })
    await screen.findByText('Trip', { selector: 'strong' })
    click('+ Add word')
    const editor = await screen.findByRole('dialog')
    expect(within(editor).getByText(/Also goes into the deck/)).toBeInTheDocument()
  })
})
