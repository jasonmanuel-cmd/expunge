'use client'
import { useState } from 'react'
import { signOutAction } from '@/app/(auth)/actions'

export default function SignOutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        await signOutAction()
        // Full reload so every cached page forgets the session.
        window.location.href = '/login'
      }}
      className={className ?? 'text-sm text-[#6B7280] hover:text-[#111827] transition disabled:opacity-50'}
    >
      {busy ? 'Signing out...' : 'Sign out'}
    </button>
  )
}
