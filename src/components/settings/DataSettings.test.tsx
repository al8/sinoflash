import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackup, createLibraryExport } from '../../db/backup'
import { addCard, listCards } from '../../db/cards'
import { db } from '../../db/db'
import { getSettings } from '../../db/settings'
import DataSettings from './DataSettings'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await addCard({ simplified: '一', traditional: '一', pinyin: 'yī', meaning: 'one' })
})
afterEach(() => vi.unstubAllGlobals())

const chooseFile = async (json: unknown, name = 'sinoflash-backup.json') => {
  const file = new File([typeof json === 'string' ? json : JSON.stringify(json)], name, {
    type: 'application/json',
  })
  fireEvent.change(screen.getByLabelText('Backup file'), { target: { files: [file] } })
}

describe('Settings → Data', () => {
  it('exports a backup file and records the date', async () => {
    const createObjectURL = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<DataSettings />)
    expect(await screen.findByText('Never backed up')).toHaveClass('warn-text')
    await screen.findByText(/1 word, 0 drills/)

    fireEvent.click(screen.getByRole('button', { name: /Export backup/ }))
    expect(await screen.findByText(/Last backup .* \(today\)/)).toHaveClass('muted')
    expect(click).toHaveBeenCalled()
    expect((await getSettings()).lastBackupAt).toBeGreaterThan(0)
    click.mockRestore()
  })

  it('merges a backup', async () => {
    const backup = await createBackup()
    await db.cards.clear()
    await addCard({ simplified: '二', traditional: '二', pinyin: 'èr', meaning: 'two' })
    render(<DataSettings />)
    await chooseFile(backup)
    expect(await screen.findByText(/Backed up .* · 1 word · 0 drills/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Merge into this app' }))
    expect(await screen.findByText('Merged: 1 word added.')).toBeInTheDocument()
    expect((await listCards()).map((c) => c.simplified)).toEqual(['一', '二'])
  })

  it('replaces everything only after confirming', async () => {
    const backup = await createBackup()
    await addCard({ simplified: '二', traditional: '二', pinyin: 'èr', meaning: 'two' })
    render(<DataSettings />)
    await chooseFile(backup)
    fireEvent.click(await screen.findByRole('button', { name: 'Replace everything…' }))
    expect(
      await screen.findByText(/This deletes everything here \(2 words, 0 drills\)/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace everything…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, replace everything' }))
    expect(await screen.findByText('Restored 1 word and 0 drills.')).toBeInTheDocument()
    await waitFor(async () => expect((await listCards()).map((c) => c.simplified)).toEqual(['一']))
  })

  it('exports the library alone, without touching the backup date', async () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<DataSettings />)
    await screen.findByText(/Saves just your words \(1 word\)/)
    fireEvent.click(screen.getByRole('button', { name: /Export library/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const a = click.mock.contexts[0] as HTMLAnchorElement
    expect(a.download).toMatch(/^sinoflash-library-\d{4}-\d\d-\d\d\.json$/)
    const file = JSON.parse(await createObjectURL.mock.calls[0][0].text())
    expect(file).toMatchObject({ kind: 'library', cards: [{ simplified: '一' }] })
    expect((await getSettings()).lastBackupAt).toBeNull()
    click.mockRestore()
  })

  it('merges a library file, with no option to replace', async () => {
    const library = await createLibraryExport()
    await db.cards.clear()
    await addCard({ simplified: '二', traditional: '二', pinyin: 'èr', meaning: 'two' })
    render(<DataSettings />)
    await chooseFile(library, 'sinoflash-library.json')
    expect(await screen.findByText(/Library only, exported .* · 1 word$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Merge words into this app' }))
    expect(await screen.findByText('Merged: 1 word added.')).toBeInTheDocument()
    expect((await listCards()).map((c) => c.simplified).sort()).toEqual(['一', '二'])
  })

  it('explains a file that is not a backup', async () => {
    render(<DataSettings />)
    await chooseFile('{"hello": 1}', 'notes.json')
    expect(await screen.findByRole('alert')).toHaveTextContent("isn't a SinoFlash backup")
  })
})
