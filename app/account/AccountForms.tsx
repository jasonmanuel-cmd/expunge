'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { sendPhoneCodeAction } from '@/app/(auth)/actions'
import PasswordChecklist from '@/components/app/PasswordChecklist'
import { passwordError } from '@/lib/validation'
import { changeMyEmailAction, changeMyPasswordAction, signOutOtherDevicesAction, updateMyAccountAction } from './actions'

const inputClass =
  'w-full bg-white border border-[#D1D5DB] rounded-lg px-4 py-2.5 text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] transition'
const buttonClass = 'bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 transition px-5 py-2.5 rounded-lg text-sm font-bold text-white'
const secondaryClass = 'border border-[#D1D5DB] hover:border-[#F97316] disabled:opacity-50 transition px-4 py-2.5 rounded-lg text-sm font-medium bg-white'

function Feedback({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && <p className="text-sm text-[#DC2626] mt-3">{error}</p>}
      {message && <p className="text-sm text-[#16A34A] mt-3">{message}</p>}
    </>
  )
}

export function ProfileForm({
  initial,
  texting,
}: {
  initial: { firstName: string; lastName: string; phone: string }
  texting: boolean
}) {
  const router = useRouter()
  const [firstName, setFirstName] = useState(initial.firstName)
  const [lastName, setLastName] = useState(initial.lastName)
  const [phone, setPhone] = useState(initial.phone)
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const phoneChanged = phone.replace(/\D/g, '') !== initial.phone.replace(/\D/g, '')

  async function sendCode() {
    setError('')
    setMessage('')
    const r = await sendPhoneCodeAction(phone)
    if (r.error) setError(r.error)
    else {
      setCodeSent(true)
      setMessage('Code sent. It can take a minute to arrive.')
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        setMessage('')
        const r = await updateMyAccountAction({ firstName, lastName, phone, phoneCode: code })
        setBusy(false)
        if (r.error) setError(r.error)
        else {
          setMessage(r.message ?? 'Saved.')
          setCode('')
          setCodeSent(false)
          router.refresh()
        }
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block text-sm">
          <span className="block text-[#374151] mb-1.5">First name</span>
          <input className={inputClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoComplete="given-name" />
        </label>
        <label className="block text-sm">
          <span className="block text-[#374151] mb-1.5">Last name</span>
          <input className={inputClass} value={lastName} onChange={(e) => setLastName(e.target.value)} required autoComplete="family-name" />
        </label>
      </div>
      <label className="block text-sm">
        <span className="block text-[#374151] mb-1.5">Mobile phone</span>
        <div className="flex gap-2">
          <input type="tel" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel" placeholder="(661) 555-0123" />
          {texting && phoneChanged && (
            <button type="button" onClick={sendCode} className={`${secondaryClass} whitespace-nowrap`}>
              {codeSent ? 'Resend code' : 'Send code'}
            </button>
          )}
        </div>
      </label>
      {texting && phoneChanged && codeSent && (
        <label className="block text-sm">
          <span className="block text-[#374151] mb-1.5">Code from the text</span>
          <input inputMode="numeric" autoComplete="one-time-code" className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
      )}
      <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Save'}</button>
      <Feedback error={error} message={message} />
    </form>
  )
}

export function EmailForm({ email, pendingEmail }: { email: string; pendingEmail: string | null }) {
  const [open, setOpen] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div className="text-sm">
          <div className="font-medium">{email}</div>
          {pendingEmail && <div className="text-xs text-[#B45309] mt-1">Waiting for you to confirm {pendingEmail}</div>}
        </div>
        {!open && <button type="button" className={secondaryClass} onClick={() => setOpen(true)}>Change</button>}
      </div>
      {open && (
        <form
          className="mt-4 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            setMessage('')
            const r = await changeMyEmailAction(newEmail, password)
            setBusy(false)
            if (r.error) setError(r.error)
            else {
              setMessage(r.message ?? '')
              setPassword('')
            }
          }}
        >
          <input type="email" className={inputClass} placeholder="New email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
          <input type="password" className={inputClass} placeholder="Current password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          <div className="flex gap-2">
            <button disabled={busy} className={buttonClass}>{busy ? 'Sending...' : 'Send confirmation link'}</button>
            <button type="button" className={secondaryClass} onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <Feedback error={error} message={message} />
        </form>
      )}
    </div>
  )
}

export function PasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault()
        setError('')
        setMessage('')
        const problem = passwordError(next)
        if (problem) return setError(problem)
        if (next !== confirm) return setError("The new passwords don't match.")
        setBusy(true)
        const r = await changeMyPasswordAction(current, next)
        setBusy(false)
        if (r.error) setError(r.error)
        else {
          setMessage(r.message ?? 'Password changed.')
          setCurrent('')
          setNext('')
          setConfirm('')
        }
      }}
    >
      <input type="password" className={inputClass} placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
      <input type="password" className={inputClass} placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
      <PasswordChecklist password={next} />
      <input type="password" className={inputClass} placeholder="Type the new password again" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
      <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Change password'}</button>
      <Feedback error={error} message={message} />
    </form>
  )
}

export function SignOutOthersButton({ sessions }: { sessions: number }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="text-sm text-[#6B7280]">Signed in on {sessions} device{sessions === 1 ? '' : 's'}, including this one.</div>
      <div className="text-right">
        <button
          type="button"
          disabled={busy || sessions <= 1}
          className={secondaryClass}
          onClick={async () => {
            setBusy(true)
            const r = await signOutOtherDevicesAction()
            setBusy(false)
            setMessage(r.message ?? '')
            router.refresh()
          }}
        >
          Sign out other devices
        </button>
        {message && <p className="text-sm text-[#16A34A] mt-2">{message}</p>}
      </div>
    </div>
  )
}
