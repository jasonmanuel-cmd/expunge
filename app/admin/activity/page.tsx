import Link from 'next/link'
import { listAudit } from '@/lib/admin'
import { requireAdminPage } from '../guard'
import { Pager, fmtDate, one } from '../ui'

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminPage()
  const sp = await searchParams
  const page = Number(one(sp.page)) || 1
  const { rows, total, pages } = await listAudit({ page })
  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Activity log</h1>
        <span className="text-sm text-[#6B7280]">{total.toLocaleString()} changes</span>
      </div>
      <p className="text-sm text-[#6B7280]">Every change made in the admin panel, newest first. Entries can&apos;t be edited or removed from here.</p>
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[#6B7280] border-b border-[#E5E7EB]">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Admin</th>
              <th className="px-4 py-3 font-medium">Change</th>
              <th className="px-4 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6] align-top">
            {rows.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-10 text-center text-[#6B7280]">No admin changes yet.</td></tr>
            )}
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 text-[#6B7280] whitespace-nowrap">{fmtDate(a.created_at, true)}</td>
                <td className="px-4 py-3">{a.admin_email ?? 'removed admin'}</td>
                <td className="px-4 py-3">
                  <div className="font-medium">{a.action}</div>
                  {a.target_type === 'user' && a.target_id && (
                    <Link href={`/admin/users/${a.target_id}`} className="text-xs text-[#F97316]">Open account</Link>
                  )}
                </td>
                <td className="px-4 py-3">
                  {a.details && <pre className="text-xs text-[#4B5563] whitespace-pre-wrap break-all max-w-md">{JSON.stringify(a.details, null, 1)}</pre>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager base="/admin/activity" page={page} pages={pages} params={{}} />
    </div>
  )
}
