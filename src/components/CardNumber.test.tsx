import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { addCard, listCards } from '../db/cards'
import { db } from '../db/db'
import CardNumber from './CardNumber'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const word = (w: string) => ({ simplified: w, traditional: w, pinyin: '', meaning: '' })
const order = async () => (await listCards()).map((c) => c.simplified).join('')

describe('CardNumber', () => {
  it('turns into an input; Enter moves the card there', async () => {
    for (const w of '一二三') await addCard(word(w))
    const three = (await listCards())[2]
    render(<CardNumber card={three} number={3} total={3} />)
    fireEvent.click(screen.getByRole('button', { name: /Card number 3/ }))
    const input = screen.getByRole('spinbutton', { name: 'New number for 三' })
    fireEvent.change(input, { target: { value: '1' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(async () => expect(await order()).toBe('三一二'))
  })

  it('Escape cancels', async () => {
    for (const w of '一二') await addCard(word(w))
    const two = (await listCards())[1]
    render(<CardNumber card={two} number={2} total={2} />)
    fireEvent.click(screen.getByRole('button', { name: /Card number 2/ }))
    const input = screen.getByRole('spinbutton')
    fireEvent.change(input, { target: { value: '1' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.getByRole('button', { name: /Card number 2/ })).toBeInTheDocument()
    expect(await order()).toBe('一二')
  })
})
