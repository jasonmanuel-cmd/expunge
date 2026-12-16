import Link from 'next/link'
import { listUsers } from '@/lib/admin'
import { formatPhone } from '@/lib/validation'
import { requireAdminPage } from '../guard'
import { Pager, Pill, RoleBadge, fmtDate, inputClass, one, secondaryButtonClass } from '../ui'

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminPage()
  const sp = await searchParams
  const search = one(sp.q) ?? ''
  const role = one(sp.role) ?? ''
  const status = one(sp.status) ?? ''
  const page = Number(one(sp.page)) || 1
  const { rows, total, pages } = await listUsers({ search, role, status, page })

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Users</h1>
        <span className="text-sm text-[#6B7280]">{total.toLocaleString()} found</span>
      </div>

      <form className="bg-white border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto_auto] gap-3" action="/admin/users">
        <input name="q" defaultValue={search} placeholder="Search name, email, phone or firm" className={inputClass} />
        <select name="role" defaultValue={role} className={inputClass}>
          <option value="">All roles</option>
          <option value="partner">Firms</option>
          <option value="consumer">Clients</option>
          <option value="admin">Admins</option>
        </select>
        <select name="status" defaultValue={status} className={inputClass}>
          <option value="">Any status</option>
          <option value="unconfirmed">Email not confirmed</option>
          <option value="disabled">Turned off</option>
        </select>
        <button className={secondaryButtonClass}>Search</button>
      </form>

      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[#6B7280] border-b border-[#E5E7EB]">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Contact</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6]">
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-[#6B7280]">No accounts match.</td></tr>
            )}
            {rows.map((u) => (
              <tr key={u.id} className="hover:bg-[#FAFAFA]">
                <td className="px-4 py-3">
                  <Link href={`/admin/users/${u.id}`} className="font-medium hover:text-[#F97316]">{u.full_name || '(no name)'}</Link>
                  {u.firm_name && <div className="text-[#6B7280]">{u.firm_name}</div>}
                </td>
                <td className="px-4 py-3">
                  <div>{u.email}</div>
                  {u.phone && <div className="text-[#6B7280]">{formatPhone(u.phone)}</div>}
                </td>
                <td className="px-4 py-3"><RoleBadge role={u.role} /></td>
                <td className="px-4 py-3 space-x-1">
                  {u.disabled_at ? <Pill tone="red">Turned off</Pill> : !u.email_confirmed_at ? <Pill tone="amber">Unconfirmed</Pill> : <Pill tone="green">Active</Pill>}
                  {u.role === 'partner' && u.plan === 'partner' && (u.status === 'active' || u.status === 'trialing') && <Pill tone="green">Paid plan</Pill>}
                </td>
                <td className="px-4 py-3 text-[#6B7280] whitespace-nowrap">{fmtDate(u.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager base="/admin/users" page={page} pages={pages} params={{ q: search, role, status }} />
    </div>
  )
}
