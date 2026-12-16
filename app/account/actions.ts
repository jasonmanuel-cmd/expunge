'use server'

import { revalidatePath } from 'next/cache'
import { appUrl, currentSessionToken, deleteUserSessions, getSessionUser } from '@/lib/auth'
import { changePassword, requestEmailChange } from '@/lib/auth-flows'
import { q, q1 } from '@/lib/db'
import { sendEmailChangeEmail } from '@/lib/email'
import { checkPhoneCode, phoneVerificationEnabled } from '@/lib/sms'
import { fullNameOf, normalizeCode, normalizeNamePart, normalizeUsPhone } from '@/lib/validation'

/** Account settings for every signed-in user (firm, client or admin). */

type Result = { error: string | null; message?: string }

export async function updateMyAccountAction(input: {
  firstName: string
  lastName: string
  phone: string
  phoneCode?: string
}): Promise<Result> {
  const user = await getSessionUser()
  if (!user) return { error: 'Please sign in again.' }
  const firstName = normalizeNamePart(input.firstName)
  const lastName = normalizeNamePart(input.lastName)
  if (!firstName || !lastName) return { error: 'Enter your first and last name.' }
  const phone = normalizeUsPhone(input.phone)
  if (!phone) return { error: 'Enter a valid US phone number.' }

  const current = await q1<{ phone: string | null; phone_verified_at: string | null }>(
    `select phone, phone_verified_at from profiles where id = $1`,
    [user.id]
  )
  const phoneChanged = current?.phone !== phone
  let verifiedNow = false
  if (phoneChanged && phoneVerificationEnabled()) {
    const code = normalizeCode(input.phoneCode)
    if (!code) return { error: 'Send a code to your new number and enter it to save it.' }
    if (!(await checkPhoneCode(phone, code))) return { error: "That code isn't right or has expired. Send a new one." }
    verifiedNow = true
  }

  await q(
    `update profiles set first_name = $2, last_name = $3, full_name = $4, phone = $5,
            phone_verified_at = case when $6::boolean then now()
                                     when phone is distinct from $5 then null
                                     else phone_verified_at end
      where id = $1`,
    [user.id, firstName, lastName, fullNameOf(firstName, lastName), phone, verifiedNow]
  )
  revalidatePath('/account')
  return { error: null, message: 'Saved.' }
}

export async function changeMyPasswordAction(currentPassword: string, newPassword: string): Promise<Result> {
  const user = await getSessionUser()
  if (!user) return { error: 'Please sign in again.' }
  const r = await changePassword(user.id, currentPassword, newPassword, await currentSessionToken())
  return r.ok ? { error: null, message: 'Password changed. Other devices were signed out.' } : { error: r.error }
}

export async function changeMyEmailAction(newEmail: string, password: string): Promise<Result> {
  const user = await getSessionUser()
  if (!user) return { error: 'Please sign in again.' }
  const r = await requestEmailChange(user.id, newEmail, password)
  if (!r.ok) return { error: r.error }
  if (!r.token) return { error: 'Too many email change requests. Try again in an hour.' }
  const sent = await sendEmailChangeEmail(r.email, `${await appUrl()}/auth/callback?token=${r.token}&type=email_change`)
  if (!sent) return { error: 'The confirmation email could not be sent. Try again later.' }
  revalidatePath('/account')
  return { error: null, message: `We sent a link to ${r.email}. Your email changes when you open it.` }
}

export async function signOutOtherDevicesAction(): Promise<Result> {
  const user = await getSessionUser()
  if (!user) return { error: 'Please sign in again.' }
  await deleteUserSessions(user.id, await currentSessionToken())
  revalidatePath('/account')
  return { error: null, message: 'Signed out on every other device.' }
}
