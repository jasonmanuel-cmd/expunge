import { Resend } from 'resend'
import { BRAND } from '@/lib/brand'

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null

const FROM = BRAND.emailFrom

function isConfigured(): boolean {
  if (!resend) {
    console.log('[Email] Resend not configured — set RESEND_API_KEY to enable')
    return false
  }
  return true
}

export async function sendLettersReadyEmail(
  to: string,
  name: string,
  caseId: string,
  itemCount: number
): Promise<void> {
  if (!isConfigured()) return
  try {
    await resend!.emails.send({
      from: FROM,
      to,
      subject: `Your dispute letters are ready to mail — ${itemCount} items`,
      text: `Hi ${name},\n\nYour dispute letters have been generated and are ready for download.\n\nItems disputed: ${itemCount}\n\nView them in your dashboard:\n${process.env.NEXT_PUBLIC_APP_URL}/disputes/${caseId}\n\n${BRAND.name} does not mail letters for you. Download each letter as a PDF from the detail view, mail it to the bureau (certified mail with return receipt is a good idea), then click "I mailed this" next to the letter so we can track the 30-day response window.\n\n— ${BRAND.name}`,
    })
  } catch (err) {
    console.error('[Email] Failed to send letters-ready notification:', err)
  }
}

export async function sendOutcomeEmail(
  to: string,
  name: string,
  accountName: string,
  bureau: string,
  result: string,
  caseId: string
): Promise<void> {
  if (!isConfigured()) return
  try {
    await resend!.emails.send({
      from: FROM,
      to,
      subject: `Dispute outcome received — ${accountName} (${bureau})`,
      text: `Hi ${name},\n\nWe received an outcome for your dispute:\n\nAccount: ${accountName}\nBureau: ${bureau}\nResult: ${result.toUpperCase()}\n\nView full details:\n${process.env.NEXT_PUBLIC_APP_URL}/disputes/${caseId}\n\n— ${BRAND.name}`,
    })
  } catch (err) {
    console.error('[Email] Failed to send outcome notification:', err)
  }
}

export async function sendNoResponseEmail(
  to: string,
  name: string,
  accountName: string,
  bureau: string,
  caseId: string
): Promise<void> {
  if (!isConfigured()) return
  try {
    await resend!.emails.send({
      from: FROM,
      to,
      subject: `No response from ${bureau} — escalation available`,
      text: `Hi ${name},\n\nThe 30-day response window has expired for your dispute:\n\nAccount: ${accountName}\nBureau: ${bureau}\n\nYou can escalate this dispute (Round 2 letter + CFPB complaint) from your dashboard.\n\nView:\n${process.env.NEXT_PUBLIC_APP_URL}/disputes/${caseId}\n\n— ${BRAND.name}`,
    })
  } catch (err) {
    console.error('[Email] Failed to send no-response notification:', err)
  }
}

/**
 * Sign-in emails (confirm address, reset password). These replace the emails
 * Supabase Auth used to send. Returns false when the email could not be sent,
 * so the caller can tell the user instead of failing silently.
 */
export function canSendAuthEmail(): boolean {
  return !!resend
}

export async function sendConfirmEmail(to: string, link: string): Promise<boolean> {
  if (!isConfigured()) return false
  try {
    const { error } = await resend!.emails.send({
      from: FROM,
      to,
      subject: `Confirm your ${BRAND.name} account`,
      text: `Welcome to ${BRAND.name}.\n\nConfirm your email address to finish creating your account:\n${link}\n\nThis link works once and expires in 24 hours. If you didn't sign up, you can ignore this email.\n\n— ${BRAND.name}`,
    })
    if (error) {
      console.error('[Email] Confirm email rejected:', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[Email] Failed to send confirm email:', err)
    return false
  }
}

export async function sendPasswordResetEmail(to: string, link: string): Promise<boolean> {
  if (!isConfigured()) return false
  try {
    const { error } = await resend!.emails.send({
      from: FROM,
      to,
      subject: `Reset your ${BRAND.name} password`,
      text: `Someone asked to reset the password for this ${BRAND.name} account.\n\nSet a new password here:\n${link}\n\nThis link works once and expires in 1 hour. If you didn't ask for this, you can ignore this email and your password stays the same.\n\n— ${BRAND.name}`,
    })
    if (error) {
      console.error('[Email] Reset email rejected:', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[Email] Failed to send reset email:', err)
    return false
  }
}

export async function sendEmailChangeEmail(to: string, link: string): Promise<boolean> {
  if (!isConfigured()) return false
  try {
    const { error } = await resend!.emails.send({
      from: FROM,
      to,
      subject: `Confirm your new ${BRAND.name} email address`,
      text: `Someone asked to use this address for a ${BRAND.name} account.\n\nConfirm it here:\n${link}\n\nUntil you do, the account keeps its old email address. This link works once and expires in 24 hours. If you didn't ask for this, you can ignore this email.\n\n— ${BRAND.name}`,
    })
    if (error) {
      console.error('[Email] Email-change email rejected:', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[Email] Failed to send email-change email:', err)
    return false
  }
}
