/**
 * Shared rules for names, phone numbers and passwords. Pure functions, used by
 * the sign-up form (live checklist), the server actions and the tests, so the
 * browser and the server always agree.
 */

export const MIN_PASSWORD = 8
export const MAX_PASSWORD = 72 // bcrypt ignores anything past 72 bytes

export interface PasswordRule {
  id: string
  label: string
  test: (pw: string) => boolean
}

export const PASSWORD_RULES: PasswordRule[] = [
  { id: 'length', label: `At least ${MIN_PASSWORD} characters`, test: (pw) => pw.length >= MIN_PASSWORD },
  { id: 'upper', label: 'One capital letter (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'lower', label: 'One lowercase letter (a-z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'number', label: 'One number (0-9)', test: (pw) => /[0-9]/.test(pw) },
  { id: 'special', label: 'One special character (like ! @ # $ %)', test: (pw) => /[^A-Za-z0-9\s]/.test(pw) },
]

/** Null when the password is acceptable, otherwise one message naming what's missing. */
export function passwordError(pw: unknown): string | null {
  if (typeof pw !== 'string') return 'Enter a password.'
  if (new TextEncoder().encode(pw).length > MAX_PASSWORD) return `Password must be ${MAX_PASSWORD} characters or fewer.`
  const missing = PASSWORD_RULES.filter((r) => !r.test(pw)).map((r) => r.label.toLowerCase())
  if (missing.length === 0) return null
  return `Password needs: ${missing.join(', ')}.`
}

/** Trims and collapses spaces in a person's name part; null if empty or too long. */
export function normalizeNamePart(raw: unknown, max = 60): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.replace(/\s+/g, ' ').trim()
  if (!v || v.length > max) return null
  // Letters (any language), spaces, apostrophes, hyphens and periods.
  if (!/^[\p{L}\p{M}' .-]+$/u.test(v)) return null
  return v
}

export function fullNameOf(first: string | null | undefined, last: string | null | undefined): string {
  return [first, last].filter(Boolean).join(' ')
}

/**
 * US phone numbers only (Expunge serves US credit reports). Returns E.164
 * (+1XXXXXXXXXX) or null. Accepts "(661) 555-0123", "661-555-0123",
 * "+1 661 555 0123" and the like.
 */
export function normalizeUsPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let digits = raw.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1)
  if (digits.length !== 10) return null
  // Area code and exchange can't start with 0 or 1 (NANP).
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null
  return `+1${digits}`
}

/** "+16615550123" -> "(661) 555-0123". Anything else comes back as given. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return ''
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164
}

/** A texted code: 4 to 10 digits. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.replace(/\s/g, '')
  return /^\d{4,10}$/.test(v) ? v : null
}
