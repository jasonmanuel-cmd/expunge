'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { PlanLimitRow } from '@/lib/admin'
import { updatePlanLimitsAction } from '../actions'
import { buttonClass, inputClass } from '../ui'

export default function PlanLimitForm({ row, label }: { row: PlanLimitRow; label: string }) {
  const router = useRouter()
  const [maxCases, setMaxCases] = useState(String(row.max_cases))
  const [maxItems, setMaxItems] = useState(String(row.max_items_per_case))
  const [triBureau, setTriBureau] = useState(row.tri_bureau)
  const [escalationBot, setEscalationBot] = useState(row.escalation_bot)
  const [partnerDashboard, setPartnerDashboard] = useState(row.partner_dashboard)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  return (
    <form
      className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setMsg('')
        setErr('')
        const r = await updatePlanLimitsAction(row.plan, {
          maxCases,
          maxItemsPerCase: maxItems,
          triBureau,
          escalationBot,
          partnerDashboard,
        })
        setBusy(false)
        if (r.ok) {
          setMsg('Saved.')
          router.refresh()
        } else setErr(r.error)
      }}
    >
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">{label}</h2>
        <span className="text-xs text-[#6B7280] font-mono">{row.plan}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="block text-[#374151] mb-1">Reports allowed</span>
          <input type="number" min={0} className={inputClass} value={maxCases} onChange={(e) => setMaxCases(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="block text-[#374151] mb-1">Items per report</span>
          <input type="number" min={0} className={inputClass} value={maxItems} onChange={(e) => setMaxItems(e.target.value)} />
        </label>
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={triBureau} onChange={(e) => setTriBureau(e.target.checked)} /> Letters for all three bureaus</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={escalationBot} onChange={(e) => setEscalationBot(e.target.checked)} /> Round 2 escalation letters</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={partnerDashboard} onChange={(e) => setPartnerDashboard(e.target.checked)} /> Firm dashboard</label>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy} className={buttonClass}>{busy ? 'Saving...' : 'Save'}</button>
        {msg && <span className="text-sm text-[#16A34A]">{msg}</span>}
      </div>
      {err && <p className="text-sm text-[#DC2626]">{err}</p>}
    </form>
  )
}
