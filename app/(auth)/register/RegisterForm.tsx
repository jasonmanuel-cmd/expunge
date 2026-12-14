'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { sendPhoneCodeAction, signUpAction } from '@/app/(auth)/actions'
import ExpungeLogo from '@/components/ExpungeLogo'
import PasswordChecklist from '@/components/app/PasswordChecklist'
import { normalizeUsPhone, passwordError } from '@/lib/validation'

interface Props {
  /** Valid invite code from /join/CODE, already checked on the server. */
  inviteCode: string | null
  inviteFirm: { firmName: string; logoUrl: string | null } | null
  initialRole: 'consumer' | 'partner'
  /** True when sign-up must prove the phone with a texted code. */
  texting: boolean
}

export default function RegisterForm({ inviteCode, inviteFirm, initialRole, texting }: Props) {
  const router = useRouter()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneCode, setPhoneCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const [sendingCode, setSendingCode] = useState(false)
  const [codeNote, setCodeNote] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  // Clients only sign up through a firm's invite; everyone else creates a firm account.
  const role: 'consumer' | 'partner' = inviteCode ? 'consumer' : initialRole
  const [addressLine1, setAddressLine1] = useState('')
  const [addressLine2, setAddressLine2] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [zipCode, setZipCode] = useState('')
  const [ssnLast4, setSsnLast4] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const isFirm = role === 'partner'

  const normalizedPhone = normalizeUsPhone(phone)
  const codeMatchesPhone = !!codeSentTo && codeSentTo === normalizedPhone

  async function sendCode() {
    setError('')
    setCodeNote('')
    if (!normalizedPhone) {
      setError('Enter a valid US mobile number first.')
      return
    }
    setSendingCode(true)
    const r = await sendPhoneCodeAction(phone)
    setSendingCode(false)
    if (r.error) {
      setError(r.error)
      return
    }
    setCodeSentTo(normalizedPhone)
    setCodeNote('Code sent. It can take a minute to arrive.')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!normalizedPhone) {
      setError('Enter a valid US mobile number.')
      return
    }
    const pwProblem = passwordError(password)
    if (pwProblem) {
      setError(pwProblem)
      return
    }
    if (password !== confirmPassword) {
      setError("The passwords don't match.")
      return
    }
    if (texting && !codeMatchesPhone) {
      setError('Tap "Send code" and enter the code we text you.')
      return
    }
    if (texting && !phoneCode.trim()) {
      setError('Enter the code we texted to your phone.')
      return
    }
    setLoading(true)

    // A firm that arrived from a plan CTA (/register?plan=partner) continues to
    // checkout after signup. Invited clients are covered by their firm and
    // never see checkout; there are no consumer plans.
    const planParam = isFirm ? new URLSearchParams(window.location.search).get('plan') : null
    const isFirmPlan = planParam === 'partner' || planParam === 'partner_annual'
    const next = isFirmPlan
      ? `/checkout?plan=${planParam}`
      : isFirm
        ? '/partner/dashboard'
        : '/dashboard'
    // The server creates the account and profile, and links an invited client
    // to their firm. Firm accounts don't dispute their own credit, so they skip
    // the personal details. `next` is remembered for after the confirm link.
    const result = await signUpAction({
      email,
      password,
      firstName,
      lastName,
      phone,
      phoneCode: texting ? phoneCode : undefined,
      role,
      next,
      ...(isFirm
        ? {}
        : {
            addressLine1,
            addressLine2: addressLine2 || null,
            city,
            state,
            zipCode,
            ssnLast4,
            dateOfBirth,
            inviteCode,
          }),
    })

    if (result.error) {
      setError(result.error)
      setLoading(false)
      return
    }

    // With email confirmation off the user is signed in already.
    if (result.signedIn) {
      router.push(next)
      router.refresh()
      return
    }

    setEmailSent(true)
    setLoading(false)
  }

  const inputClass =
    'w-full bg-white border border-[#D1D5DB] rounded-lg px-4 py-3 text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] transition'

  if (emailSent) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] text-[#111827] flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg">
          <div className="mb-10 flex justify-center">
            <Link href="/">
              <ExpungeLogo variant="primary" width={200} height={50} />
            </Link>
          </div>
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-sm">
            <div className="text-5xl mb-4">📧</div>
            <h1 className="text-2xl font-bold text-[#111827] mb-3">Check your inbox</h1>
            <p className="text-[#6B7280] text-sm mb-2">
              We sent a confirmation link to <span className="text-[#111827] font-medium">{email}</span>.
            </p>
            <p className="text-[#6B7280] text-sm mb-6">
              Click it to verify your account, then you&apos;ll be taken to your dashboard.
              The link may take a minute to arrive — check spam too.
            </p>
            <Link
              href="/login"
              className="inline-block w-full bg-[#F97316] hover:bg-[#EA580C] transition py-3 rounded-lg font-bold text-white shadow-md shadow-orange-200"
            >
              Go to sign in
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#111827] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <div className="mb-10 flex justify-center">
          <Link href="/">
            <ExpungeLogo variant="primary" width={200} height={50} />
          </Link>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 shadow-sm">
          {inviteFirm && (
            <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-4 py-3 text-sm mb-5 flex items-center gap-3">
              {inviteFirm.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={inviteFirm.logoUrl} alt="" className="h-8 w-8 object-contain" />
              )}
              <span>
                <span className="font-semibold">{inviteFirm.firmName}</span> invited you. Your access is covered by them.
              </span>
            </div>
          )}
          <h1 className="text-2xl font-bold text-[#111827] mb-2">
            {isFirm ? 'Create your firm account' : 'Create account'}
          </h1>
          <p className="text-[#6B7280] text-sm mb-6">
            {isFirm
              ? 'Business accounts for tax, finance and lending firms. Your clients join free from your invite link.'
              : 'Review your credit report and prepare dispute letters you mail yourself'}
          </p>

          {error && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-lg px-4 py-3 text-sm mb-4">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="firstName" className="block text-sm text-[#374151] mb-1.5">First name <span className="text-[#DC2626]">*</span></label>
                <input
                  id="firstName"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  maxLength={60}
                  autoComplete="given-name"
                  className={inputClass}
                  placeholder="Jane"
                />
              </div>
              <div>
                <label htmlFor="lastName" className="block text-sm text-[#374151] mb-1.5">Last name <span className="text-[#DC2626]">*</span></label>
                <input
                  id="lastName"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                  maxLength={60}
                  autoComplete="family-name"
                  className={inputClass}
                  placeholder="Smith"
                />
              </div>
            </div>
            <div>
              <label htmlFor="email" className="block text-sm text-[#374151] mb-1.5">{isFirm ? 'Work email' : 'Email'} <span className="text-[#DC2626]">*</span></label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className={inputClass}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-sm text-[#374151] mb-1.5">Mobile phone <span className="text-[#DC2626]">*</span></label>
              <div className="flex gap-2">
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  autoComplete="tel"
                  className={inputClass}
                  placeholder="(661) 555-0123"
                />
                {texting && (
                  <button
                    type="button"
                    onClick={sendCode}
                    disabled={sendingCode}
                    className="border border-[#D1D5DB] hover:border-[#F97316] disabled:opacity-50 transition px-4 rounded-lg text-sm font-medium whitespace-nowrap"
                  >
                    {sendingCode ? 'Sending...' : codeMatchesPhone ? 'Resend code' : 'Send code'}
                  </button>
                )}
              </div>
              {texting ? (
                <p className="text-xs text-[#6B7280] mt-1.5">We text a code to confirm it&apos;s your number. Message and data rates may apply.</p>
              ) : (
                <p className="text-xs text-[#6B7280] mt-1.5">US numbers only.</p>
              )}
              {codeNote && <p className="text-xs text-[#16A34A] mt-1.5">{codeNote}</p>}
            </div>
            {texting && codeMatchesPhone && (
              <div>
                <label htmlFor="phoneCode" className="block text-sm text-[#374151] mb-1.5">Code from the text <span className="text-[#DC2626]">*</span></label>
                <input
                  id="phoneCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value)}
                  required
                  maxLength={10}
                  className={inputClass}
                  placeholder="123456"
                />
              </div>
            )}
            <div>
              <label htmlFor="password" className="block text-sm text-[#374151] mb-1.5">Password <span className="text-[#DC2626]">*</span></label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                className={inputClass}
              />
              <div className="mt-2"><PasswordChecklist password={password} /></div>
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm text-[#374151] mb-1.5">Confirm password <span className="text-[#DC2626]">*</span></label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                className={inputClass}
              />
              {confirmPassword && confirmPassword !== password && (
                <p className="text-xs text-[#DC2626] mt-1.5">The passwords don&apos;t match yet.</p>
              )}
            </div>

            {/* Address section (clients only) */}
            {!isFirm && (
            <div className="pt-2 border-t border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#111827] mb-3">Personal information for dispute letters</h2>
              <p className="text-xs text-[#6B7280] mb-4">Required by credit bureaus to process your disputes. Stored encrypted.</p>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-[#374151] mb-1.5">Address line 1 <span className="text-[#DC2626]">*</span></label>
                  <input
                    type="text"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    required
                    className={inputClass}
                    placeholder="123 Main St"
                  />
                </div>
                <div>
                  <label className="block text-sm text-[#374151] mb-1.5">Address line 2 <span className="text-[#9CA3AF] text-xs">(optional)</span></label>
                  <input
                    type="text"
                    value={addressLine2}
                    onChange={(e) => setAddressLine2(e.target.value)}
                    className={inputClass}
                    placeholder="Apt 4B, Suite 200"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm text-[#374151] mb-1.5">City <span className="text-[#DC2626]">*</span></label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      required
                      className={inputClass}
                      placeholder="Los Angeles"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#374151] mb-1.5">State <span className="text-[#DC2626]">*</span></label>
                    <input
                      type="text"
                      value={state}
                      onChange={(e) => setState(e.target.value.toUpperCase())}
                      required
                      maxLength={2}
                      minLength={2}
                      pattern="[A-Za-z]{2}"
                      className={`${inputClass} uppercase`}
                      placeholder="CA"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm text-[#374151] mb-1.5">ZIP code <span className="text-[#DC2626]">*</span></label>
                  <input
                    type="text"
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    required
                    pattern="[0-9]{5}(-[0-9]{4})?"
                    className={inputClass}
                    placeholder="90210"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm text-[#374151] mb-1.5">SSN (last 4) <span className="text-[#DC2626]">*</span></label>
                    <input
                      type="password"
                      value={ssnLast4}
                      onChange={(e) => setSsnLast4(e.target.value)}
                      required
                      pattern="[0-9]{4}"
                      maxLength={4}
                      minLength={4}
                      autoComplete="off"
                      className={inputClass}
                      placeholder="••••"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#374151] mb-1.5">Date of birth <span className="text-[#DC2626]">*</span></label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      required
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 disabled:cursor-not-allowed transition py-3 rounded-lg font-bold text-white shadow-md shadow-orange-200"
            >
              {loading ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          {isFirm && (
            <p className="text-center text-[#6B7280] text-xs mt-6">
              Not a business? Expunge is provided through firms. If your tax preparer or advisor uses
              Expunge, sign up with the invite link they sent you.
            </p>
          )}

          <p className="text-center text-[#6B7280] text-sm mt-6">
            Already have an account?{' '}
            <Link href="/login" className="text-[#F97316] hover:text-[#EA580C] transition font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
