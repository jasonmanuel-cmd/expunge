'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SiteSettings } from '@/lib/site-settings'
import { saveSiteSettingsAction } from '../actions'
import { buttonClass, inputClass } from '../ui'

export default function SiteSettingsForm({ initial, defaults }: { initial: SiteSettings; defaults: SiteSettings }) {
  const router = useRouter()
  const [v, setV] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const set = (k: 'announcement' | 'supportEmail' | 'supportPhone' | 'salesEmail') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value })

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setMsg('')
        setErr('')
        const r = await saveSiteSettingsAction(v)
        setBusy(false)
        if (r.ok) {
          setMsg('Saved. Changes show on the site right away.')
          router.refresh()
        } else setErr(r.error)
      }}
    >
      <label className="block">
        <span className="block text-sm font-medium mb-1">Announcement</span>
        <span className="block text-xs text-[#6B7280] mb-2">Shown in a bar at the top of every signed-in page. Leave empty to hide it.</span>
        <textarea rows={2} maxLength={300} className={inputClass} value={v.announcement} onChange={set('announcement')} placeholder="Scheduled maintenance Sunday 2-3 AM Pacific." />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-sm font-medium mb-1">Support email</span>
          <input type="email" className={inputClass} value={v.supportEmail} onChange={set('supportEmail')} placeholder={defaults.supportEmail} />
        </label>
        <label className="block">
          <span className="block text-sm font-medium mb-1">Support phone (optional)</span>
          <input type="tel" className={inputClass} value={v.supportPhone} onChange={set('supportPhone')} placeholder="(661) 555-0123" />
        </label>
        <label className="block">
          <span className="block text-sm font-medium mb-1">Sales email (demo requests)</span>
          <input type="email" className={inputClass} value={v.salesEmail} onChange={set('salesEmail')} placeholder={defaults.salesEmail} />
        </label>
      </div>
      <label className="flex items-start gap-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-4">
        <input type="checkbox" className="mt-1" checked={v.firmSignupsOpen} onChange={(e) => setV({ ...v, firmSignupsOpen: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">New firms can sign up</span>
          <span className="block text-xs text-[#6B7280]">Untick to pause new firm accounts. Clients with a firm&apos;s invite link can still join, and everyone can still sign in.</span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Save settings'}</button>
        {msg && <span className="text-sm text-[#16A34A]">{msg}</span>}
      </div>
      {err && <p className="text-sm text-[#DC2626]">{err}</p>}
    </form>
  )
}
