'use server'

import { cookies, headers } from 'next/headers'
import {
  appUrl,
  createLinkToken,
  endSession,
  getSessionUser,
  startSession,
} from '@/lib/auth'
import {
  authenticate,
  findUserByEmail,
  registerAccount,
  resetPasswordWithToken,
  type RegisterInput,
} from '@/lib/auth-flows'
import { canSendAuthEmail, sendConfirmEmail, sendPasswordResetEmail } from '@/lib/email'
import { checkPhoneCode, phoneVerificationEnabled, sendPhoneCode } from '@/lib/sms'
import { getSiteSettings } from '@/lib/site-settings'
import { normalizeCode, normalizeUsPhone } from '@/lib/validation'

/**
 * Server actions behind the sign-in pages. They replace the supabase.auth.*
 * calls the pages used to make from the browser.
 */

/** Email confirmation is on unless AUTH_EMAIL_CONFIRMATION=off. */
function confirmationRequired(): boolean {
  return process.env.AUTH_EMAIL_CONFIRMATION !== 'off'
}

/** Where to go after confirming: set by the register form, same as before. */
async function rememberNext(next: string | undefined) {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return
  const store = await cookies()
  store.set('expunge_next', next, { path: '/', maxAge: 600, sameSite: 'lax' })
}

async function sendConfirmLink(userId: string, email: string): Promise<boolean> {
  const token = await createLinkToken(userId, 'confirm')
  if (!token) return true // rate-limited: say it was sent, don't send more
  return sendConfirmEmail(email, `${await appUrl()}/auth/callback?token=${token}&type=confirm`)
}

export async function signInAction(email: string, password: string) {
  const result = await authenticate(email, password)
  if (!result.ok) return { error: result.error, needsConfirm: !!result.needsConfirm }
  await startSession(result.userId)
  return { error: null, needsConfirm: false }
}

export async function signUpAction(input: RegisterInput & { next?: string; phoneCode?: string }) {
  const needConfirm = confirmationRequired()
  if (needConfirm && !canSendAuthEmail()) {
    return { error: 'Sign-up email is not set up yet. Please contact support.', emailSent: false, signedIn: false }
  }

  // With texting on, the phone must be proven with the code we texted.
  let phoneVerified = false
  if (phoneVerificationEnabled()) {
    const phone = normalizeUsPhone(input.phone)
    if (!phone) return { error: 'Enter a valid US phone number.', emailSent: false, signedIn: false }
    const code = normalizeCode(input.phoneCode)
    if (!code) return { error: 'Enter the code we texted to your phone.', emailSent: false, signedIn: false }
    if (!(await checkPhoneCode(phone, code))) {
      return { error: "That code isn't right or has expired. Send a new one.", emailSent: false, signedIn: false }
    }
    phoneVerified = true
  }

  const { firmSignupsOpen } = await getSiteSettings()
  const result = await registerAccount(input, { confirmed: !needConfirm, phoneVerified, firmSignupsOpen })
  if (!result.ok) return { error: result.error, emailSent: false, signedIn: false }

  if (result.existing) {
    // Don't reveal that the email is taken. If it was never confirmed, send a fresh link.
    if (result.userId && !result.confirmed && needConfirm) {
      await rememberNext(input.next)
      await sendConfirmLink(result.userId, input.email.trim().toLowerCase())
    }
    return { error: null, emailSent: true, signedIn: false }
  }

  if (!needConfirm) {
    await startSession(result.userId)
    return { error: null, emailSent: false, signedIn: true }
  }

  await rememberNext(input.next)
  const sent = await sendConfirmLink(result.userId, input.email.trim().toLowerCase())
  if (!sent) {
    return {
      error: 'Your account was created but the confirmation email could not be sent. Use "Resend confirmation email" on the sign-in page.',
      emailSent: false,
      signedIn: false,
    }
  }
  return { error: null, emailSent: true, signedIn: false }
}

export async function resendConfirmationAction(email: string) {
  const user = await findUserByEmail(email)
  if (user && !user.email_confirmed_at) {
    const sent = await sendConfirmLink(user.id, user.email)
    if (!sent) return { error: 'The confirmation email could not be sent. Please try again later.' }
  }
  return { error: null }
}

export async function requestPasswordResetAction(email: string) {
  if (!canSendAuthEmail()) {
    return { error: 'Password reset email is not set up yet. Please contact support.' }
  }
  const user = await findUserByEmail(email)
  if (user) {
    const token = await createLinkToken(user.id, 'reset')
    if (token) {
      const sent = await sendPasswordResetEmail(user.email, `${await appUrl()}/reset-password?token=${token}`)
      if (!sent) return { error: 'The reset email could not be sent. Please try again later.' }
    }
  }
  // Same answer whether or not the email has an account.
  return { error: null }
}

export async function resetPasswordAction(token: string, password: string) {
  const result = await resetPasswordWithToken(token, password)
  return { error: result.ok ? null : result.error }
}

export async function signOutAction() {
  await endSession()
  return { error: null }
}

/** For client pages that only need to know who is signed in. */
export async function currentUserAction() {
  const user = await getSessionUser()
  return user ? { id: user.id, email: user.email, role: user.role } : null
}

/** Client IP for rate limits (Vercel sets x-forwarded-for). */
async function clientIp(): Promise<string | null> {
  const h = await headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null
}

/**
 * Texts a sign-up code. Only when texting is turned on (lib/sms.ts); the
 * sign-up form hides the code step otherwise.
 */
export async function sendPhoneCodeAction(rawPhone: string): Promise<{ error: string | null }> {
  if (!phoneVerificationEnabled()) return { error: 'Phone codes are not turned on.' }
  const phone = normalizeUsPhone(rawPhone)
  if (!phone) return { error: 'Enter a valid US phone number.' }
  const r = await sendPhoneCode(phone, await clientIp())
  return { error: r.ok ? null : r.error }
}
