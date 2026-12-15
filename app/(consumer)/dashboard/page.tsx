import { getSessionUser } from '@/lib/auth'
import { q, q1 } from '@/lib/db'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import ExpungeLogo from '@/components/ExpungeLogo'
import { getUserPlan } from '@/lib/square/subscription'
import { getSponsoringFirm } from '@/lib/partner/server'
import AnnouncementBar from '@/components/app/AnnouncementBar'
import { getSiteSettings } from '@/lib/site-settings'
import SignOutButton from '@/components/app/SignOutButton'

const STATUS_COLORS: Record<string, string> = {
  analyzing: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
  routing: 'bg-[#F97316]/10 text-[#F97316] border-[#F97316]/30',
  active: 'bg-[#F97316]/10 text-[#F97316] border-[#F97316]/30',
  monitoring: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
  completed: 'bg-[#16A34A]/10 text-[#16A34A] border-[#16A34A]/30',
  escalated: 'bg-[#F97316]/10 text-[#F97316] border-[#F97316]/30',
}

const ITEM_STATUS_COLORS: Record<string, string> = {
  pending: 'text-[#6B7280]',
  letter_drafted: 'text-[#F97316]',
  dispatched: 'text-[#F97316]',
  filed: 'text-cyan-400',
  under_review: 'text-yellow-400',
  received: 'text-orange-400',
  removed: 'text-[#16A34A]',
  modified: 'text-[#16A34A]',
  verified: 'text-[#F97316]',
  no_response: 'text-[#F97316]',
}

export default async function DashboardPage() {
  const user = await getSessionUser()

  if (!user) redirect('/login')

  const profile = await q1<{ role: string; full_name: string | null }>(
    `select role, full_name from profiles where id = $1`,
    [user.id]
  )

  if (profile?.role === 'partner') redirect('/partner/dashboard')
  if (profile?.role === 'admin') redirect('/admin')

  // Only this user's own cases.
  const cases = await q<{
    id: string
    status: string
    created_at: string
    dispute_items: Array<{ id: string; type: string; account_name: string; status: string; bureau: string }>
  }>(
    `select c.id, c.status, c.created_at, c.round, c.source_file,
            coalesce((select json_agg(json_build_object(
                        'id', di.id, 'type', di.type, 'account_name', di.account_name,
                        'status', di.status, 'bureau', di.bureau) order by di.created_at)
                      from dispute_items di where di.case_id = c.id), '[]'::json) as dispute_items
       from cases c
      where c.user_id = $1
      order by c.created_at desc`,
    [user.id]
  )

  // Effective plan: a client invited by a firm with an active firm plan is
  // covered. Clients never pay Expunge, so there are no upgrade prompts.
  const [userPlan, firm, site] = await Promise.all([
    getUserPlan(user.id),
    getSponsoringFirm(user.id),
    getSiteSettings(),
  ])
  const sponsored = userPlan.sponsored
  const notCovered = !userPlan.isActive

  const totalItems = cases?.flatMap((c) => c.dispute_items).length ?? 0
  const removedItems = cases?.flatMap((c) => c.dispute_items).filter((i) => i.status === 'removed').length ?? 0
  const activeItems = cases?.flatMap((c) => c.dispute_items).filter((i) => ['filed', 'under_review', 'dispatched'].includes(i.status)).length ?? 0

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#111827]">
      <AnnouncementBar text={site.announcement} />
      {/* Header */}
      <header className="border-b border-[#E5E7EB] px-8 py-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3">
          <ExpungeLogo variant="primary" width={160} height={40} />
        </Link>
        <div className="flex items-center gap-4">
          {!sponsored && !notCovered && <Link href="/billing" className="text-sm text-[#6B7280] hover:text-[#111827] transition">Billing</Link>}
          <Link href="/account" className="text-sm text-[#6B7280] hover:text-[#111827] transition">{profile?.full_name || user.email}</Link>
          <SignOutButton />
          <Link href="/upload" className="bg-[#F97316] hover:bg-[#EA580C] transition px-4 py-2.5 rounded-lg text-sm font-bold text-white">
            + New dispute
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-8 py-10">
        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-10">
          {[
            { label: 'Total items disputed', value: totalItems, color: 'text-[#111827]' },
            { label: 'Items in progress', value: activeItems, color: 'text-[#F97316]' },
            { label: 'Items removed', value: removedItems, color: 'text-[#16A34A]' },
          ].map((s) => (
            <div key={s.label} className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-6">
              <div className={`text-4xl font-bold mb-1 ${s.color}`}>{s.value}</div>
              <div className="text-[#6B7280] text-sm">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Firm banner */}
        {firm && (
          <div className="mb-10 bg-white border border-[#E5E7EB] rounded-2xl p-5 flex items-center gap-4">
            {firm.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={firm.logoUrl} alt="" className="h-10 w-10 object-contain" />
            )}
            <div className="text-sm">
              <div className="font-semibold text-[#111827]">Provided by {firm.firmName}</div>
              {sponsored ? (
                <div className="text-[#6B7280]">Your Expunge access is covered by {firm.firmName}.</div>
              ) : notCovered && firm.active && !firm.seated ? (
                <div className="text-[#6B7280]">{firm.firmName} has used all of its client seats, so new reviews are paused for your account. Your past letters are still here. Ask {firm.firmName} to free up a seat or add more.</div>
              ) : notCovered ? (
                <div className="text-[#6B7280]">{firm.firmName}&apos;s plan isn&apos;t active right now, so new reviews are paused. Your past letters are still here.</div>
              ) : null}
            </div>
          </div>
        )}

        {/* No firm behind this account */}
        {notCovered && !firm && (
          <div className="mb-10 bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-5 text-sm text-[#374151]">
            <div className="font-semibold text-[#111827]">Your account isn&apos;t linked to a firm</div>
            <div className="mt-0.5">
              Expunge is provided through tax and finance firms. If your firm uses Expunge, open the invite link they sent you while signed in.
              You can also dispute errors with the credit bureaus yourself, for free.
            </div>
          </div>
        )}

        {/* Cases */}
        <h2 className="text-xl font-semibold mb-4">Your cases</h2>

        {!cases || cases.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-16 text-center">
            <div className="text-5xl mb-4">📋</div>
            <div className="font-semibold text-lg mb-2">No disputes yet</div>
            <div className="text-[#6B7280] text-sm mb-6">Upload your credit report to get started</div>
            <Link href="/upload" className="bg-[#F97316] hover:bg-[#EA580C] transition px-6 py-3 rounded-lg font-bold text-white">
              Upload credit report
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {cases.map((c) => (
              <div key={c.id} className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="font-semibold">Case #{c.id.slice(0, 8).toUpperCase()}</div>
                    <div className="text-[#6B7280] text-sm">
                      {new Date(c.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-medium border px-3 py-1 rounded-full ${STATUS_COLORS[c.status] ?? 'text-[#6B7280]'}`}>
                      {c.status.replace('_', ' ').toUpperCase()}
                    </span>
                    <Link href={`/disputes/${c.id}`} className="text-sm text-[#F97316] hover:text-[#6B7280] transition">
                      View details →
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {(c.dispute_items ?? []).slice(0, 8).map((item: { id: string; account_name: string; type: string; bureau: string; status: string }) => (
                    <div key={item.id} className="bg-[#F5F5F7] rounded-lg px-3 py-2">
                      <div className="text-xs font-medium truncate">{item.account_name}</div>
                      <div className="text-xs text-[#6B7280] capitalize">{item.type.replace('_', ' ')} · {item.bureau}</div>
                      <div className={`text-xs font-medium mt-1 ${ITEM_STATUS_COLORS[item.status] ?? 'text-[#6B7280]'}`}>
                        {item.status === 'dispatched' ? 'mailed' : item.status === 'letter_drafted' ? 'letter ready' : item.status.replace('_', ' ')}
                      </div>
                    </div>
                  ))}
                  {(c.dispute_items ?? []).length > 8 && (
                    <div className="bg-[#F5F5F7] rounded-lg px-3 py-2 flex items-center justify-center">
                      <span className="text-xs text-[#6B7280]">+{c.dispute_items.length - 8} more</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
