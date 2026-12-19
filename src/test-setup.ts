import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Vitest runs without globals, so Testing Library's automatic cleanup isn't registered.
afterEach(cleanup)

// Tests never call the real sign-in service: signed out by default. A test can change what
// these return with vi.mocked(...).
vi.mock('./cloud/auth.ts', () => ({
  accessToken: vi.fn(async () => 'test-token'),
  currentAccount: vi.fn(async () => null),
  sendCode: vi.fn(async () => {}),
  signInWithCode: vi.fn(async (email: string) => ({ id: 'u1', email })),
  signOut: vi.fn(async () => {}),
}))
