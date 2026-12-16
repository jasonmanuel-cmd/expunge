'use server'

import { revalidatePath } from 'next/cache'
import { appUrl, createLinkToken, getSessionUser, normalizeEmail } from '@/lib/auth'
import {
  adminConfirmEmail,
  adminDeleteUser,
  adminMarkPhoneVerified,
  adminSetDisabled,
  adminSignOutUser,
  adminUnlinkClient,
  adminUpdateFirm,
  adminUpdatePlanLimits,
  adminUpdateSubscription,
  adminUpdateUser,
  isAdmin,
  logAdminAction,
  type AdminResult,
  type PlanLimitEdit,
  type SubscriptionEdit,
  type UserEdit,
} from '@/lib/admin'
import { q1 } from '@/lib/db'
import { isUuid } from '@/lib/ids'
import { sendPasswordResetEmail } from '@/lib/email'
import { SETTING_KEYS, saveSiteSetting, type SettingKey } from '@/lib/site-settings'
import { normalizeUsPhone } from '@/lib/validation'

/**
 * Server actions behind the admin panel. Server actions can be called directly
 * by anyone who knows their id, so each one checks the caller is a signed-in,
 * enabled admin before doing anything (lib/admin.ts checks again).
 */

async function adminId(): Promise<string | null> {
  const user = await getSessionUser()
  return user && (await isAdmin(user.id)) ? user.id : null
}

const DENIED: AdminResult = { ok: false, error: 'Only admins can do this. Sign in again if you are one.' }

function refreshUser(id: string) {
  revalidatePath('/admin', 'layout')
  revalidatePath(`/admin/users/${id}`)
}

export async function updateUserAction(targetId: string, input: UserEdit): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminUpdateUser(me, targetId, input)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function setDisabledAction(targetId: string, disabled: boolean): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminSetDisabled(me, targetId, disabled)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function confirmEmailAction(targetId: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminConfirmEmail(me, targetId)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function verifyPhoneAction(targetId: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminMarkPhoneVerified(me, targetId)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function signOutUserAction(targetId: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminSignOutUser(me, targetId)
  if (r.ok) refreshUser(targetId)
  return r
}

/** Emails the account a password reset link (the admin never sees or sets the password). */
export async function sendResetLinkAction(targetId: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const user = await q1<{ email: string }>(`select email from users where id = $1`, [targetId])
  if (!user) return { ok: false, error: 'That account no longer exists.' }
  const token = await createLinkToken(targetId, 'reset')
  if (!token) return { ok: false, error: 'Too many reset links sent for this account in the last hour.' }
  const sent = await sendPasswordResetEmail(user.email, `${await appUrl()}/reset-password?token=${token}`)
  if (!sent) return { ok: false, error: 'The email could not be sent. Check the Resend setup.' }
  await logAdminAction(me, 'user.send_reset_link', { type: 'user', id: targetId })
  return { ok: true }
}

export async function deleteUserAction(targetId: string, typedEmail: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminDeleteUser(me, targetId, typedEmail)
  if (r.ok) revalidatePath('/admin', 'layout')
  return r
}

export async function updateSubscriptionAction(targetId: string, input: SubscriptionEdit): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminUpdateSubscription(me, targetId, input)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function updateFirmAction(
  targetId: string,
  input: { firmName: string; logoUrl: string; newInviteCode?: boolean }
): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(targetId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminUpdateFirm(me, targetId, input)
  if (r.ok) refreshUser(targetId)
  return r
}

export async function unlinkClientAction(firmId: string, clientId: string): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  if (!isUuid(firmId) || !isUuid(clientId)) return { ok: false, error: 'Unknown account.' }
  const r = await adminUnlinkClient(me, firmId, clientId)
  if (r.ok) {
    refreshUser(firmId)
    refreshUser(clientId)
  }
  return r
}

export async function updatePlanLimitsAction(plan: string, input: PlanLimitEdit): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  const r = await adminUpdatePlanLimits(me, plan, input)
  if (r.ok) revalidatePath('/admin/plans')
  return r
}

export interface SiteSettingsInput {
  announcement: string
  supportEmail: string
  supportPhone: string
  salesEmail: string
  firmSignupsOpen: boolean
}

export async function saveSiteSettingsAction(input: SiteSettingsInput): Promise<AdminResult> {
  const me = await adminId()
  if (!me) return DENIED
  const announcement = (input.announcement ?? '').replace(/\s+/g, ' ').trim()
  if (announcement.length > 300) return { ok: false, error: 'Keep the announcement to 300 characters or fewer.' }
  const supportEmail = input.supportEmail.trim() ? normalizeEmail(input.supportEmail) : ''
  if (supportEmail === null) return { ok: false, error: 'Support email is not a valid address.' }
  const salesEmail = input.salesEmail.trim() ? normalizeEmail(input.salesEmail) : ''
  if (salesEmail === null) return { ok: false, error: 'Sales email is not a valid address.' }
  const supportPhone = input.supportPhone.trim() ? normalizeUsPhone(input.supportPhone) : ''
  if (supportPhone === null) return { ok: false, error: 'Support phone is not a valid US number.' }

  const values: Record<SettingKey, string> = {
    announcement,
    support_email: supportEmail,
    support_phone: supportPhone,
    sales_email: salesEmail,
    firm_signups_open: input.firmSignupsOpen ? 'true' : 'false',
  }
  for (const key of SETTING_KEYS) await saveSiteSetting(key, values[key], me)
  await logAdminAction(me, 'site_settings.update', { type: 'site', id: 'settings' }, values)
  revalidatePath('/', 'layout')
  return { ok: true }
}
