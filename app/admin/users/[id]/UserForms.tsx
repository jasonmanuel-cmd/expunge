'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AdminResult } from '@/lib/admin'
import {
  confirmEmailAction,
  deleteUserAction,
  sendResetLinkAction,
  setDisabledAction,
  signOutUserAction,
  unlinkClientAction,
  updateFirmAction,
  updateSubscriptionAction,
  updateUserAction,
  verifyPhoneAction,
} from '../../actions'
import { buttonClass, dangerButtonClass, inputClass, secondaryButtonClass } from '../../ui'

/** Runs an admin action, shows its result, and refreshes the page on success. */
function useAction() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function run(fn: () => Promise<AdminResult>, okMessage = 'Saved.') {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const r = await fn()
      if (r.ok) {
        setMessage(okMessage)
        router.refresh()
      } else setError(r.error)
    } catch {
      setError('Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const feedback = (
    <>
      {error && <p className="text-sm text-[#DC2626] mt-3">{error}</p>}
      {message && <p className="text-sm text-[#16A34A] mt-3">{message}</p>}
    </>
  )
  return { busy, run, feedback }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm text-[#374151] mb-1.5">{label}</span>
      {children}
    </label>
  )
}

export function EditUserForm({
  userId,
  initial,
  isSelf,
}: {
  userId: string
  initial: { firstName: string; lastName: string; email: string; phone: string; role: string }
  isSelf: boolean
}) {
  const [v, setV] = useState(initial)
  const { busy, run, feedback } = useAction()
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(() => updateUserAction(userId, v))
      }}
      className="grid grid-cols-1 sm:grid-cols-2 gap-4"
    >
      <Field label="First name"><input className={inputClass} value={v.firstName} onChange={set('firstName')} required /></Field>
      <Field label="Last name"><input className={inputClass} value={v.lastName} onChange={set('lastName')} required /></Field>
      <Field label="Email"><input type="email" className={inputClass} value={v.email} onChange={set('email')} required /></Field>
      <Field label="Phone"><input type="tel" className={inputClass} value={v.phone} onChange={set('phone')} placeholder="(661) 555-0123" /></Field>
      <Field label="Role">
        <select className={inputClass} value={v.role} onChange={set('role')} disabled={isSelf}>
          <option value="partner">Firm</option>
          <option value="consumer">Client</option>
          <option value="admin">Admin</option>
        </select>
        {isSelf && <span className="block text-xs text-[#6B7280] mt-1">You can&apos;t change your own role.</span>}
      </Field>
      <div className="sm:col-span-2">
        <p className="text-xs text-[#6B7280] mb-3">
          Changing the email changes how they sign in. Changing the phone marks it unverified. Changing the role signs them out so their menus update.
        </p>
        <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Save changes'}</button>
        {feedback}
      </div>
    </form>
  )
}

export function AccountActions({
  userId,
  isSelf,
  emailConfirmed,
  hasPhone,
  phoneVerified,
  disabled,
}: {
  userId: string
  isSelf: boolean
  emailConfirmed: boolean
  hasPhone: boolean
  phoneVerified: boolean
  disabled: boolean
}) {
  const { busy, run, feedback } = useAction()
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={secondaryButtonClass} onClick={() => run(() => sendResetLinkAction(userId), 'Reset link emailed.')}>
          Email a password reset link
        </button>
        {!emailConfirmed && (
          <button type="button" disabled={busy} className={secondaryButtonClass} onClick={() => run(() => confirmEmailAction(userId), 'Email marked confirmed.')}>
            Mark email confirmed
          </button>
        )}
        {hasPhone && !phoneVerified && (
          <button type="button" disabled={busy} className={secondaryButtonClass} onClick={() => run(() => verifyPhoneAction(userId), 'Phone marked verified.')}>
            Mark phone verified
          </button>
        )}
        <button type="button" disabled={busy} className={secondaryButtonClass} onClick={() => run(() => signOutUserAction(userId), 'Signed out on every device.')}>
          Sign out everywhere
        </button>
        {!isSelf && (
          disabled ? (
            <button type="button" disabled={busy} className={secondaryButtonClass} onClick={() => run(() => setDisabledAction(userId, false), 'Account turned back on.')}>
              Turn account back on
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              className={dangerButtonClass}
              onClick={() => {
                if (confirm('Turn off this account? They are signed out at once and cannot sign in until you turn it back on.')) {
                  run(() => setDisabledAction(userId, true), 'Account turned off.')
                }
              }}
            >
              Turn off account
            </button>
          )
        )}
      </div>
      {feedback}
    </div>
  )
}

export function SubscriptionForm({
  userId,
  initial,
}: {
  userId: string
  initial: { plan: string; status: string; clientSeats: string; periodEnd: string }
}) {
  const [v, setV] = useState(initial)
  const { busy, run, feedback } = useAction()
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(() => updateSubscriptionAction(userId, v))
      }}
      className="grid grid-cols-1 sm:grid-cols-2 gap-4"
    >
      <Field label="Plan">
        <select className={inputClass} value={v.plan} onChange={set('plan')}>
          <option value="partner">Firm</option>
          <option value="free">No plan</option>
          <option value="basic">Basic (retired)</option>
          <option value="pro">Pro (retired)</option>
        </select>
      </Field>
      <Field label="Status">
        <select className={inputClass} value={v.status} onChange={set('status')}>
          <option value="active">Active</option>
          <option value="trialing">Trial</option>
          <option value="past_due">Past due</option>
          <option value="paused">Paused</option>
          <option value="canceled">Canceled</option>
        </select>
      </Field>
      <Field label="Client seats (blank = plan default)">
        <input type="number" min={1} className={inputClass} value={v.clientSeats} onChange={set('clientSeats')} />
      </Field>
      <Field label="Paid through (invoiced licenses)">
        <input type="date" className={inputClass} value={v.periodEnd} onChange={set('periodEnd')} />
      </Field>
      <div className="sm:col-span-2">
        <p className="text-xs text-[#6B7280] mb-3">
          This changes what the firm can use in Expunge. It does not charge, refund or cancel anything in Square; do that in Square.
        </p>
        <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Save plan'}</button>
        {feedback}
      </div>
    </form>
  )
}

export function FirmForm({ userId, initial }: { userId: string; initial: { firmName: string; logoUrl: string; hasInvite: boolean } }) {
  const [firmName, setFirmName] = useState(initial.firmName)
  const [logoUrl, setLogoUrl] = useState(initial.logoUrl)
  const { busy, run, feedback } = useAction()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(() => updateFirmAction(userId, { firmName, logoUrl }))
      }}
      className="grid grid-cols-1 sm:grid-cols-2 gap-4"
    >
      <Field label="Firm name"><input className={inputClass} value={firmName} onChange={(e) => setFirmName(e.target.value)} required minLength={2} maxLength={120} /></Field>
      <Field label="Logo URL (https://)"><input type="url" className={inputClass} value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} /></Field>
      <div className="sm:col-span-2 flex flex-wrap gap-2">
        <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : initial.hasInvite ? 'Save firm' : 'Save and create invite link'}</button>
        {initial.hasInvite && (
          <button
            type="button"
            disabled={busy}
            className={secondaryButtonClass}
            onClick={() => {
              if (confirm('Make a new invite link? The old link stops working at once. Clients who already joined stay linked.')) {
                run(() => updateFirmAction(userId, { firmName, logoUrl, newInviteCode: true }), 'New invite link made.')
              }
            }}
          >
            Replace invite link
          </button>
        )}
      </div>
      <div className="sm:col-span-2">{feedback}</div>
    </form>
  )
}

export function UnlinkButton({ firmId, clientId, label }: { firmId: string; clientId: string; label: string }) {
  const { busy, run, feedback } = useAction()
  return (
    <span>
      <button
        type="button"
        disabled={busy}
        className="text-xs text-[#B91C1C] hover:underline disabled:opacity-50"
        onClick={() => {
          if (confirm(`Remove the link with ${label}? Both accounts stay; the seat frees up.`)) run(() => unlinkClientAction(firmId, clientId), 'Removed.')
        }}
      >
        Remove link
      </button>
      {feedback}
    </span>
  )
}

export function DeleteUserForm({ userId, email }: { userId: string; email: string }) {
  const router = useRouter()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        const r = await deleteUserAction(userId, typed)
        setBusy(false)
        if (r.ok) router.push('/admin/users')
        else setError(r.error)
      }}
      className="space-y-3"
    >
      <p className="text-sm text-[#6B7280]">
        Deletes the account and everything in it: reports, letters and firm links. This can&apos;t be undone. Type <span className="font-mono text-[#111827]">{email}</span> to confirm.
      </p>
      <input className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={email} autoComplete="off" />
      <button disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()} className={dangerButtonClass}>
        {busy ? 'Deleting...' : 'Delete account forever'}
      </button>
      {error && <p className="text-sm text-[#DC2626]">{error}</p>}
    </form>
  )
}
