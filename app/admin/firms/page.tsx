import Link from 'next/link'
import { listFirms } from '@/lib/admin'
import { isFirmPlanActive, resolveSeatLimit } from '@/lib/partner/firm'
import { requireAdminPage } from '../guard'
import { Pager, Pill, fmtDate, inputClass, one, secondaryButtonClass } from '../ui'

export default async function AdminFirmsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminPage()
  const sp = await searchParams
  const search = one(sp.q) ?? ''
  const page = Number(one(sp.page)) || 1
  const { rows, total, pages } = await listFirms({ search, page })

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Firms</h1>
        <span className="text-sm text-[#6B7280]">{total.toLocaleString()} found</span>
      </div>
      <form className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex gap-3" action="/admin/firms">
        <input name="q" defaultValue={search} placeholder="Search firm, owner or email" className={inputClass} />
        <button className={secondaryButtonClass}>Search</button>
      </form>
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[#6B7280] border-b border-[#E5E7EB]">
            <tr>
              <th className="px-4 py-3 font-medium">Firm</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Seats</th>
              <th className="px-4 py-3 font-medium">Paid through</th>
              <th className="px-4 py-3 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6]">
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-[#6B7280]">No firms match.</td></tr>
            )}
            {rows.map((f) => {
              const active = isFirmPlanActive(f.plan, f.status, {
                periodEnd: f.current_period_end,
                squareSubscriptionId: f.square_subscription_id,
              })
              const limit = resolveSeatLimit(f.client_seats)
              return (
                <tr key={f.id} className="hover:bg-[#FAFAFA]">
                  <td className="px-4 py-3">
                    <Link href={`/admin/users/${f.id}`} className="font-medium hover:text-[#F97316]">{f.firm_name || '(firm name not set)'}</Link>
                    <div className="text-[#6B7280]">{f.full_name} · {f.email}</div>
                  </td>
                  <td className="px-4 py-3">{active ? <Pill tone="green">Active</Pill> : <Pill tone="gray">{f.status === 'past_due' ? 'Past due' : 'No plan'}</Pill>}</td>
                  <td className="px-4 py-3">
                    <span className={f.clients >= limit ? 'text-[#C2410C] font-medium' : ''}>{f.clients} / {limit}</span>
                  </td>
                  <td className="px-4 py-3 text-[#6B7280]">{fmtDate(f.current_period_end)}</td>
                  <td className="px-4 py-3 text-[#6B7280] whitespace-nowrap">{fmtDate(f.created_at)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pager base="/admin/firms" page={page} pages={pages} params={{ q: search }} />
    </div>
  )
}
