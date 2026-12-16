import { listPlanLimits } from '@/lib/admin'
import { FIRM_ANNUAL, FIRM_MONTHLY, PLAN_DISPLAY_NAMES } from '@/lib/pricing'
import { requireAdminPage } from '../guard'
import { Card } from '../ui'
import PlanLimitForm from './PlanLimitForm'

export default async function AdminPlansPage() {
  await requireAdminPage()
  const rows = await listPlanLimits()
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Plans</h1>

      <Card title="Prices" description="Prices are set in two places that must match, so they aren't editable here.">
        <ul className="text-sm space-y-1">
          <li><span className="font-medium">{FIRM_MONTHLY.name}:</span> {FIRM_MONTHLY.priceLabel}, {FIRM_MONTHLY.clientSeats} client seats</li>
          <li><span className="font-medium">{FIRM_ANNUAL.name}:</span> {FIRM_ANNUAL.priceLabel}, {FIRM_ANNUAL.clientSeats} client seats</li>
        </ul>
        <p className="text-xs text-[#6B7280] mt-3">
          What Square charges is set on the plan in Square. What the site shows is in lib/pricing.ts. Change both together.
          To give one firm more seats or an invoiced license, open the firm under Users or Firms.
        </p>
      </Card>

      <div>
        <h2 className="text-lg font-semibold mb-1">What each plan can do</h2>
        <p className="text-sm text-[#6B7280] mb-4">
          Changes apply at once to everyone on that plan. Clients of a firm with an active plan use the Pro limits.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {rows.map((r) => (
            <PlanLimitForm key={r.plan} row={r} label={PLAN_DISPLAY_NAMES[r.plan] === 'Pro (retired)' ? 'Pro (used by firm clients)' : PLAN_DISPLAY_NAMES[r.plan] ?? r.plan} />
          ))}
        </div>
      </div>
    </div>
  )
}
