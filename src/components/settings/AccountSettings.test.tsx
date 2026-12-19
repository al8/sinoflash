import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as auth from '../../cloud/auth.ts'
import * as sync from '../../cloud/sync.ts'
import AccountSettings from './AccountSettings'

// The sync engine has its own tests; here it must not touch the network.
vi.mock('../../cloud/sync.ts', () => ({
  startSync: vi.fn(),
  stopSync: vi.fn(),
  syncNow: vi.fn(async () => {}),
  answerFirstSync: vi.fn(async () => {}),
  clearDeviceAfterSync: vi.fn(async () => {}),
}))

beforeEach(() => {
  vi.mocked(auth.currentAccount).mockReset().mockResolvedValue(null)
  vi.mocked(auth.sendCode).mockReset().mockResolvedValue()
  vi.mocked(auth.signInWithCode)
    .mockReset()
    .mockImplementation(async (email) => ({ id: 'u1', email }))
  vi.mocked(auth.signOut).mockReset().mockResolvedValue()
})

const type = async (label: string, value: string) =>
  fireEvent.change(await screen.findByRole('textbox', { name: label }), { target: { value } })

describe('Settings → Account', () => {
  it('signs in with an emailed code, then out', async () => {
    render(<AccountSettings />)
    await type('Email', ' me@example.com ')
    fireEvent.click(await screen.findByRole('button', { name: 'Send sign-in code' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Sent a code to me@example.com.')
    expect(auth.sendCode).toHaveBeenCalledWith('me@example.com') // email fields trim

    await type('Code from the email', '123 456')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('me@example.com', { selector: 'strong' })).toBeInTheDocument()
    expect(auth.signInWithCode).toHaveBeenCalledWith('me@example.com', '123 456')
    expect(screen.getByText(/sync with your account/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out, keep them' }))
    expect(await screen.findByRole('button', { name: 'Send sign-in code' })).toBeInTheDocument()
    expect(auth.signOut).toHaveBeenCalled()
    expect(sync.clearDeviceAfterSync).not.toHaveBeenCalled()
  })

  it('can clear this device when signing out, and stays signed in if that fails', async () => {
    vi.mocked(auth.currentAccount).mockResolvedValue({ id: 'u1', email: 'a@b.c' })
    vi.mocked(sync.clearDeviceAfterSync).mockRejectedValueOnce(
      new Error('You’re offline, so this device couldn’t sync: nothing was cleared.'),
    )
    render(<AccountSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out and clear this device' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was cleared')
    expect(auth.signOut).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out and clear this device' }))
    expect(await screen.findByText(/were cleared/)).toBeInTheDocument()
    expect(auth.signOut).toHaveBeenCalled()
  })

  it('shows who is already signed in', async () => {
    vi.mocked(auth.currentAccount).mockResolvedValue({ id: 'u1', email: 'a@b.c' })
    render(<AccountSettings />)
    expect(await screen.findByText('a@b.c', { selector: 'strong' })).toBeInTheDocument()
  })

  it('says when a code is wrong, and lets you send another or change the email', async () => {
    vi.mocked(auth.signInWithCode).mockRejectedValue(
      new Error("That code isn't right. Check it, or send a new one."),
    )
    render(<AccountSettings />)
    await type('Email', 'me@example.com')
    fireEvent.click(await screen.findByRole('button', { name: 'Send sign-in code' }))
    await type('Code from the email', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right")
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
    await vi.waitFor(() => expect(auth.sendCode).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }))
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('me@example.com')
  })

  it('offers to try again when the service can’t be reached', async () => {
    vi.mocked(auth.currentAccount)
      .mockRejectedValueOnce(new Error("Couldn't reach the sign-in service."))
      .mockResolvedValueOnce(null)
    render(<AccountSettings />)
    expect(await screen.findByText("Couldn't reach the sign-in service.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Send sign-in code' })).toBeInTheDocument()
  })
})
