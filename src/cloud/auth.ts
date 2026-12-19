// Optional sign-in with Neon Auth (emailed code). Only Settings → Account loads this module,
// so the sign-in library stays out of the main bundle. Nothing here touches the local data.
import { createAuthClient } from '@neon/auth'
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla/adapters'

/**
 * The production branch's sign-in URL. Not a secret: it's in the browser bundle either way.
 * The dev server (npm run dev, port 5174) sets VITE_NEON_AUTH_URL in the git-ignored
 * .env.development.local to a test branch, so test accounts stay off production.
 */
const PRODUCTION_AUTH_URL =
  'https://ep-damp-mouse-bfryr32v.neonauth.c-5.us-west-2.aws.neon.tech/neondb/auth'
export const AUTH_URL: string = import.meta.env.VITE_NEON_AUTH_URL || PRODUCTION_AUTH_URL

export interface Account {
  id: string
  email: string
}

const makeClient = () => createAuthClient(AUTH_URL, { adapter: BetterAuthVanillaAdapter() })
let client: ReturnType<typeof makeClient> | undefined
const auth = () => (client ??= makeClient())

interface AuthError {
  code?: string
  message?: string
  status?: number
}

/** An error for people, from the auth service's error (or a failed request). */
function problem(e: AuthError | unknown): Error {
  const { code, message, status } = (e ?? {}) as AuthError
  if (code === 'INVALID_OTP')
    return new Error("That code isn't right. Check it, or send a new one.")
  if (code === 'OTP_EXPIRED') return new Error('That code has expired. Send a new one.')
  if (code === 'TOO_MANY_ATTEMPTS')
    return new Error('Too many tries with that code. Send a new one.')
  if (status === 429) return new Error('Too many tries. Wait a minute, then try again.')
  if (e instanceof TypeError || !navigator.onLine)
    return new Error("Couldn't reach the sign-in service. Check your connection and try again.")
  return new Error(message ? `Sign-in failed: ${message}` : 'Sign-in failed. Try again.')
}

/** Who's signed in on this browser, or null. Throws if the service can't be reached. */
export async function currentAccount(): Promise<Account | null> {
  try {
    const { data, error } = await auth().getSession()
    if (error) throw problem(error)
    const user = data?.user
    return user ? { id: user.id, email: user.email } : null
  } catch (e) {
    throw e instanceof Error && !(e instanceof TypeError) ? e : problem(e)
  }
}

/** Email a sign-in code. An account is made on first sign-in. */
export async function sendCode(email: string): Promise<void> {
  try {
    const { error } = await auth().emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: 'sign-in',
    })
    if (error) throw problem(error)
  } catch (e) {
    throw e instanceof Error && !(e instanceof TypeError) ? e : problem(e)
  }
}

/** Sign in with the emailed code. */
export async function signInWithCode(email: string, code: string): Promise<Account> {
  try {
    const { data, error } = await auth().signIn.emailOtp({
      email: email.trim(),
      otp: code.replace(/\s+/g, ''),
    })
    if (error) throw problem(error)
    const account = data?.user
      ? { id: data.user.id, email: data.user.email }
      : await currentAccount()
    if (!account) throw new Error('Sign-in failed. Try again.')
    return account
  } catch (e) {
    throw e instanceof Error && !(e instanceof TypeError) ? e : problem(e)
  }
}

export async function signOut(): Promise<void> {
  try {
    const { error } = await auth().signOut()
    if (error) throw problem(error)
  } catch (e) {
    throw e instanceof Error && !(e instanceof TypeError) ? e : problem(e)
  }
}
