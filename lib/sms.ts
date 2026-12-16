import { q, q1 } from '@/lib/db'

/**
 * Texted phone codes at sign-up (and when someone changes their phone).
 *
 * OFF unless PHONE_VERIFICATION=twilio and the three Twilio settings are set.
 * While it's off, sign-up still asks for a phone number and saves it, marked
 * unverified, so nothing breaks before a texting account is chosen.
 *
 * Uses Twilio Verify, which makes the code, texts it, checks it and expires
 * it, so no code is ever stored here. Each text costs money, so sends are
 * rate limited per number and per IP address below, and only US numbers
 * (+1) are accepted (lib/validation.ts) to limit toll fraud.
 *
 *   PHONE_VERIFICATION=twilio
 *   TWILIO_ACCOUNT_SID=AC...
 *   TWILIO_AUTH_TOKEN=...
 *   TWILIO_VERIFY_SERVICE_SID=VA...
 */

export function phoneVerificationEnabled(): boolean {
  return (
    process.env.PHONE_VERIFICATION === 'twilio' &&
    !!process.env.TWILIO_ACCOUNT_SID &&
    !!process.env.TWILIO_AUTH_TOKEN &&
    !!process.env.TWILIO_VERIFY_SERVICE_SID
  )
}

const MAX_PER_PHONE_10_MIN = 3
const MAX_PER_PHONE_DAY = 8
const MAX_PER_IP_HOUR = 10

export type SendCodeResult = { ok: true } | { ok: false; error: string }

/** Rate check, then record the send. Exported for tests. */
export async function reserveSmsSend(phone: string, ip: string | null): Promise<SendCodeResult> {
  const row = await q1<{ p10: number; pday: number; ip1: number }>(
    `select
       count(*) filter (where phone = $1 and at > now() - interval '10 minutes')::int as p10,
       count(*) filter (where phone = $1 and at > now() - interval '1 day')::int as pday,
       count(*) filter (where $2::text is not null and ip = $2 and at > now() - interval '1 hour')::int as ip1
     from sms_sends
     where at > now() - interval '1 day' and (phone = $1 or ip = $2)`,
    [phone, ip]
  )
  if ((row?.p10 ?? 0) >= MAX_PER_PHONE_10_MIN || (row?.pday ?? 0) >= MAX_PER_PHONE_DAY) {
    return { ok: false, error: 'Too many codes sent to this number. Wait a few minutes and try again.' }
  }
  if ((row?.ip1 ?? 0) >= MAX_PER_IP_HOUR) {
    return { ok: false, error: 'Too many codes requested. Try again in an hour.' }
  }
  await q(`insert into sms_sends (phone, ip) values ($1, $2)`, [phone, ip])
  await q(`delete from sms_sends where at < now() - interval '1 day'`)
  return { ok: true }
}

function twilioAuth(): string {
  const creds = `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`
  return `Basic ${Buffer.from(creds).toString('base64')}`
}

function verifyUrl(path: string): string {
  return `https://verify.twilio.com/v2/Services/${encodeURIComponent(process.env.TWILIO_VERIFY_SERVICE_SID!)}/${path}`
}

/** Texts a code to an E.164 US number. */
export async function sendPhoneCode(phone: string, ip: string | null): Promise<SendCodeResult> {
  if (!phoneVerificationEnabled()) return { ok: false, error: 'Phone codes are not turned on.' }
  const reserved = await reserveSmsSend(phone, ip)
  if (!reserved.ok) return reserved
  try {
    const res = await fetch(verifyUrl('Verifications'), {
      method: 'POST',
      headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: phone, Channel: 'sms' }),
    })
    if (!res.ok) {
      console.error('[sms] Twilio send failed:', res.status, await res.text().catch(() => ''))
      return { ok: false, error: 'The code could not be sent. Check the number and try again.' }
    }
    return { ok: true }
  } catch (err) {
    console.error('[sms] Twilio send error:', err)
    return { ok: false, error: 'The code could not be sent. Try again in a minute.' }
  }
}

/** True when the code is the one Twilio texted to this number (and not expired). */
export async function checkPhoneCode(phone: string, code: string): Promise<boolean> {
  if (!phoneVerificationEnabled()) return false
  try {
    const res = await fetch(verifyUrl('VerificationCheck'), {
      method: 'POST',
      headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: phone, Code: code }),
    })
    if (!res.ok) return false // 404 = no pending code (expired or already used)
    const data = (await res.json()) as { status?: string }
    return data.status === 'approved'
  } catch (err) {
    console.error('[sms] Twilio check error:', err)
    return false
  }
}
