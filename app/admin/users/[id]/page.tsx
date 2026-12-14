import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getUserDetail, listAudit } from '@/lib/admin'
import { isUuid } from '@/lib/ids'
import { formatPhone } from '@/lib/validation'
import { holdsSeat, isFirmPlanActive, resolveSeatLimit, seatUsage } from '@/lib/partner/firm'
import { PLAN_DISPLAY_NAMES } from '@/lib/pricing'
import { requireAdminPage } from '../../guard'
import { Card, Pill, RoleBadge, fmtDate } from '../../ui'
import { AccountActions, DeleteUserForm, EditUserForm, FirmForm, SubscriptionForm, UnlinkButton } from './UserForms'

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdminPage()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [u, history] = await Promise.all([getUserDetail(id), listAudit({ targetId: id })])
  if (!u) notFound()

  const isSelf = me.id === u.id
  const isFirm = u.role === 'partner'
  const sub = u.subscription
  const planActive = isFirmPlanActive(sub?.plan, sub?.status, {
    periodEnd: sub?.current_period_end,
    squareSubscriptionId: sub?.square_subscription_id,
  })
  const seats = seatUsage(u.links.length, resolveSeatLimit(sub?.client_seats))

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/users" className="text-sm text-[#6B7280] hover:text-[#111827]">← All users</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{u.full_name || u.email}</h1>
          <RoleBadge role={u.role} />
          {u.disabled_at && <Pill tone="red">Turned off {fmtDate(u.disabled_at)}</Pill>}
          {isSelf && <Pill tone="gray">You</Pill>}
        </div>
        <div className="text-sm text-[#6B7280] mt-1">
          {u.email}{u.phone ? ` · ${formatPhone(u.phone)}` : ''} · joined {fmtDate(u.created_at)}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-[#6B7280]">Email</div>
          <div className="font-medium mt-1">{u.email_confirmed_at ? 'Confirmed' : 'Not confirmed'}</div>
          {u.pending_email && <div className="text-xs text-[#B45309] mt-1">Changing to {u.pending_email}</div>}
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-[#6B7280]">Phone</div>
          <div className="font-medium mt-1">{!u.phone ? 'None on file' : u.phone_verified_at ? 'Verified' : 'Not verified'}</div>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-[#6B7280]">Signed in on</div>
          <div className="font-medium mt-1">{u.sessions} device{u.sessions === 1 ? '' : 's'}</div>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-[#6B7280]">Reports</div>
          <div className="font-medium mt-1">{u.cases}</div>
        </div>
      </div>

      <Card title="Profile">
        <EditUserForm
          userId={u.id}
          isSelf={isSelf}
          initial={{
            firstName: u.first_name ?? u.full_name?.split(' ')[0] ?? '',
            lastName: u.last_name ?? u.full_name?.split(' ').slice(1).join(' ') ?? '',
            email: u.email,
            phone: formatPhone(u.phone),
            role: u.role,
          }}
        />
        {u.role === 'consumer' && (u.address_line1 || u.city) && (
          <div className="mt-5 pt-5 border-t border-[#E5E7EB] text-sm">
            <div className="text-[#6B7280] mb-1">Mailing address (from their profile)</div>
            <div>{[u.address_line1, u.address_line2].filter(Boolean).join(', ')}</div>
            <div>{[u.city, u.state, u.zip_code].filter(Boolean).join(', ')}</div>
          </div>
        )}
      </Card>

      <Card title="Account" description="Sign-in and access. Admins never see or set passwords; a reset link goes to the account's email.">
        <AccountActions
          userId={u.id}
          isSelf={isSelf}
          emailConfirmed={!!u.email_confirmed_at}
          hasPhone={!!u.phone}
          phoneVerified={!!u.phone_verified_at}
          disabled={!!u.disabled_at}
        />
      </Card>

      {isFirm && (
        <>
          <Card
            title="Firm plan"
            description={`${planActive ? 'Active' : 'Not active'} · ${PLAN_DISPLAY_NAMES[sub?.plan ?? 'free'] ?? sub?.plan} · ${seats.used} of ${seats.limit} client seats used${sub?.square_subscription_id ? ' · billed through Square' : ''}${sub?.cancel_at_period_end ? ' · cancels at period end' : ''}`}
          >
            <SubscriptionForm
              userId={u.id}
              initial={{
                plan: sub?.plan ?? 'free',
                status: sub?.status ?? 'active',
                clientSeats: sub?.client_seats ? String(sub.client_seats) : '',
                periodEnd: sub?.current_period_end ? sub.current_period_end.slice(0, 10) : '',
              }}
            />
          </Card>

          <Card title="Firm settings" description="What clients see when they join, and the firm's invite link.">
            {u.firm && (
              <p className="text-sm mb-4">
                Invite link: <span className="font-mono">/join/{u.firm.invite_code}</span>
              </p>
            )}
            <FirmForm userId={u.id} initial={{ firmName: u.firm?.firm_name ?? '', logoUrl: u.firm?.logo_url ?? '', hasInvite: !!u.firm }} />
          </Card>
        </>
      )}

      {(isFirm || u.links.length > 0) && (
        <Card title={isFirm ? `Clients (${u.links.length})` : 'Firm'}>
          {u.links.length === 0 ? (
            <p className="text-sm text-[#6B7280]">{isFirm ? 'No clients have joined yet.' : 'Not linked to a firm.'}</p>
          ) : (
            <ul className="divide-y divide-[#F3F4F6] text-sm">
              {u.links.map((l, i) => (
                <li key={l.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Link href={`/admin/users/${l.id}`} className="font-medium hover:text-[#F97316]">{l.full_name || l.email}</Link>
                    <div className="text-[#6B7280] truncate">
                      {l.email} · linked {fmtDate(l.created_at)}
                      {isFirm && !holdsSeat(i + 1, seats.limit) && <span className="text-[#C2410C]"> · over the seat limit</span>}
                    </div>
                  </div>
                  <UnlinkButton
                    firmId={isFirm ? u.id : l.id}
                    clientId={isFirm ? l.id : u.id}
                    label={l.full_name || l.email}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card title="History" description="Admin changes to this account.">
        {history.rows.length === 0 ? (
          <p className="text-sm text-[#6B7280]">No admin changes yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {history.rows.map((a) => (
              <li key={a.id} className="flex justify-between gap-4">
                <span><span className="font-medium">{a.action}</span> <span className="text-[#6B7280]">by {a.admin_email ?? 'a removed admin'}</span></span>
                <span className="text-[#6B7280] shrink-0">{fmtDate(a.created_at, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!isSelf && (
        <Card title="Delete account">
          <DeleteUserForm userId={u.id} email={u.email} />
        </Card>
      )}
    </div>
  )
}
