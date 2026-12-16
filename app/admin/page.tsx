import Link from 'next/link'
import { getAdminStats, listUsers, listAudit } from '@/lib/admin'
import { formatPhone } from '@/lib/validation'
import { requireAdminPage } from './guard'
import { Card, RoleBadge, fmtDate } from './ui'

export default async function AdminOverviewPage() {
  await requireAdminPage()
  const [stats, recent, activity] = await Promise.all([getAdminStats(), listUsers({ page: 1 }), listAudit({ page: 1 })])

  const tiles = [
    { label: 'Accounts', value: stats.users, href: '/admin/users' },
    { label: 'Firms', value: stats.firms, href: '/admin/firms' },
    { label: 'Firms on an active plan', value: stats.activeFirmPlans, href: '/admin/firms' },
    { label: 'Clients', value: stats.clients, href: '/admin/users?role=consumer' },
    { label: 'New in the last 7 days', value: stats.newUsers7d, href: '/admin/users' },
    { label: 'Reports reviewed', value: stats.cases },
    { label: 'Letters drafted', value: stats.letters },
    { label: 'Turned-off accounts', value: stats.disabled, href: '/admin/users?status=disabled' },
  ]

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Overview</h1>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {tiles.map((t) => {
          const body = (
            <>
              <div className="text-3xl font-bold">{t.value.toLocaleString()}</div>
              <div className="text-[#6B7280] text-sm mt-1">{t.label}</div>
            </>
          )
          return t.href ? (
            <Link key={t.label} href={t.href} className="bg-white border border-[#E5E7EB] rounded-2xl p-5 hover:border-[#F97316] transition">
              {body}
            </Link>
          ) : (
            <div key={t.label} className="bg-white border border-[#E5E7EB] rounded-2xl p-5">{body}</div>
          )
        })}
      </div>

      <Card title="Newest accounts">
        {recent.rows.length === 0 ? (
          <p className="text-sm text-[#6B7280]">No one has signed up yet.</p>
        ) : (
          <ul className="divide-y divide-[#F3F4F6]">
            {recent.rows.slice(0, 8).map((u) => (
              <li key={u.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <Link href={`/admin/users/${u.id}`} className="font-medium hover:text-[#F97316]">
                    {u.full_name || u.email}
                  </Link>
                  <div className="text-[#6B7280] truncate">
                    {u.email}{u.phone ? ` · ${formatPhone(u.phone)}` : ''}{u.firm_name ? ` · ${u.firm_name}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <RoleBadge role={u.role} />
                  <span className="text-[#6B7280]">{fmtDate(u.created_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/users" className="inline-block mt-4 text-sm text-[#F97316] font-medium">All accounts →</Link>
      </Card>

      <Card title="Recent admin changes">
        {activity.rows.length === 0 ? (
          <p className="text-sm text-[#6B7280]">No admin changes yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {activity.rows.slice(0, 6).map((a) => (
              <li key={a.id} className="flex justify-between gap-4">
                <span><span className="font-medium">{a.action}</span> <span className="text-[#6B7280]">by {a.admin_email ?? 'a removed admin'}</span></span>
                <span className="text-[#6B7280] shrink-0">{fmtDate(a.created_at, true)}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/activity" className="inline-block mt-4 text-sm text-[#F97316] font-medium">Full activity log →</Link>
      </Card>
    </div>
  )
}
