import { q, q1, tx, type Querier } from '@/lib/db'
import { deleteUserSessions, normalizeEmail, type Role } from '@/lib/auth'
import { generateInviteCode, normalizeFirmName, normalizeLogoUrl } from '@/lib/partner/firm'
import { fullNameOf, normalizeNamePart, normalizeUsPhone } from '@/lib/validation'

/**
 * Admin operations. Every function here takes the acting admin's id and
 * re-checks that the id belongs to a live admin account, so a caller that
 * forgets its own check still can't change anything. Every change is written
 * to admin_audit_log. The server actions in app/admin/actions.ts wrap these.
 */

export type AdminResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

const ROLES: Role[] = ['consumer', 'partner', 'admin']
const PLANS = ['free', 'basic', 'pro', 'partner'] as const
const STATUSES = ['active', 'canceled', 'past_due', 'trialing', 'paused'] as const

export const PAGE_SIZE = 25

export async function isAdmin(userId: string | null | undefined, on?: Querier): Promise<boolean> {
  if (!userId) return false
  const row = await q1<{ ok: boolean }>(
    `select true as ok from users u join profiles p on p.id = u.id
      where u.id = $1 and p.role = 'admin' and u.disabled_at is null`,
    [userId],
    on
  )
  return !!row
}

export async function logAdminAction(
  adminId: string,
  action: string,
  target: { type: string; id: string } | null,
  details?: Record<string, unknown>,
  on?: Querier
): Promise<void> {
  await q(
    `insert into admin_audit_log (admin_id, admin_email, action, target_type, target_id, details)
     values ($1, (select email from users where id = $1), $2, $3, $4, $5)`,
    [adminId, action, target?.type ?? null, target?.id ?? null, details ? JSON.stringify(details) : null],
    on
  )
}

async function guard(adminId: string): Promise<AdminResult | null> {
  return (await isAdmin(adminId)) ? null : { ok: false, error: 'Only admins can do this.' }
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export interface AdminStats {
  users: number
  firms: number
  clients: number
  admins: number
  activeFirmPlans: number
  newUsers7d: number
  cases: number
  letters: number
  disabled: number
}

export async function getAdminStats(): Promise<AdminStats> {
  const row = await q1<AdminStats & Record<string, unknown>>(
    `select
       (select count(*)::int from users) as users,
       (select count(*)::int from profiles where role = 'partner') as firms,
       (select count(*)::int from profiles where role = 'consumer') as clients,
       (select count(*)::int from profiles where role = 'admin') as admins,
       (select count(*)::int from subscriptions s join profiles p on p.id = s.user_id
         where p.role = 'partner' and s.plan = 'partner' and s.status in ('active', 'trialing')) as "activeFirmPlans",
       (select count(*)::int from users where created_at > now() - interval '7 days') as "newUsers7d",
       (select count(*)::int from cases) as cases,
       (select count(*)::int from letters) as letters,
       (select count(*)::int from users where disabled_at is not null) as disabled`
  )
  return row!
}

export interface AdminUserRow {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  full_name: string | null
  phone: string | null
  role: Role
  created_at: string
  email_confirmed_at: string | null
  disabled_at: string | null
  firm_name: string | null
  plan: string | null
  status: string | null
}

/** Escapes % and _ so a search term is matched literally. */
function likeTerm(s: string): string {
  return `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

export async function listUsers(opts: {
  search?: string
  role?: string
  status?: string
  page?: number
}): Promise<{ rows: AdminUserRow[]; total: number; page: number; pages: number }> {
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  const params: unknown[] = []
  const where: string[] = []
  const search = opts.search?.trim().slice(0, 100)
  if (search) {
    params.push(likeTerm(search.toLowerCase()))
    const digits = search.replace(/\D/g, '')
    const phoneClause = digits.length >= 3 ? ` or p.phone like '%' || $${params.length + 1} || '%'` : ''
    where.push(
      `(lower(u.email) like $${params.length} or lower(coalesce(p.full_name, '')) like $${params.length}
        or lower(coalesce(ps.firm_name, '')) like $${params.length}${phoneClause})`
    )
    if (phoneClause) params.push(digits)
  }
  if (opts.role && (ROLES as string[]).includes(opts.role)) {
    params.push(opts.role)
    where.push(`p.role = $${params.length}`)
  }
  if (opts.status === 'disabled') where.push(`u.disabled_at is not null`)
  if (opts.status === 'unconfirmed') where.push(`u.email_confirmed_at is null`)
  const whereSql = where.length ? `where ${where.join(' and ')}` : ''
  const from = `from users u
      left join profiles p on p.id = u.id
      left join partner_settings ps on ps.partner_id = u.id
      left join subscriptions s on s.user_id = u.id`
  const total = (await q1<{ n: number }>(`select count(*)::int as n ${from} ${whereSql}`, params))?.n ?? 0
  const rows = await q<AdminUserRow & Record<string, unknown>>(
    `select u.id, u.email, p.first_name, p.last_name, p.full_name, p.phone, coalesce(p.role, 'consumer') as role,
            u.created_at, u.email_confirmed_at, u.disabled_at, ps.firm_name,
            s.plan::text as plan, s.status::text as status
       ${from} ${whereSql}
      order by u.created_at desc
      limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    params
  )
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export interface AdminUserDetail extends AdminUserRow {
  phone_verified_at: string | null
  pending_email: string | null
  address_line1: string | null
  address_line2: string | null
  city: string | null
  state: string | null
  zip_code: string | null
  sessions: number
  subscription: {
    plan: string
    status: string
    client_seats: number | null
    current_period_end: string | null
    square_subscription_id: string | null
    cancel_at_period_end: boolean | null
  } | null
  firm: { firm_name: string; logo_url: string | null; invite_code: string } | null
  /** For a firm: its clients. For a client: the firms it belongs to. */
  links: Array<{ id: string; email: string; full_name: string | null; created_at: string }>
  cases: number
}

export async function getUserDetail(id: string): Promise<AdminUserDetail | null> {
  const user = await q1<AdminUserDetail & Record<string, unknown>>(
    `select u.id, u.email, u.created_at, u.email_confirmed_at, u.disabled_at, u.pending_email,
            p.first_name, p.last_name, p.full_name, p.phone, p.phone_verified_at, coalesce(p.role, 'consumer') as role,
            p.address_line1, p.address_line2, p.city, p.state, p.zip_code,
            (select count(*)::int from sessions where user_id = u.id and expires_at > now()) as sessions,
            (select count(*)::int from cases where user_id = u.id) as cases,
            (select to_jsonb(x) from (select plan::text as plan, status::text as status, client_seats,
                    current_period_end, square_subscription_id, cancel_at_period_end
               from subscriptions where user_id = u.id) x) as subscription,
            (select to_jsonb(y) from (select firm_name, logo_url, invite_code
               from partner_settings where partner_id = u.id) y) as firm
       from users u left join profiles p on p.id = u.id
      where u.id = $1`,
    [id]
  )
  if (!user) return null
  user.links =
    user.role === 'partner'
      ? await q(
          `select p.id, p.email, p.full_name, pc.created_at from partner_clients pc
             join profiles p on p.id = pc.consumer_id where pc.partner_id = $1 order by pc.created_at asc`,
          [id]
        )
      : await q(
          `select p.id, p.email, coalesce(ps.firm_name, p.full_name) as full_name, pc.created_at
             from partner_clients pc join profiles p on p.id = pc.partner_id
             left join partner_settings ps on ps.partner_id = pc.partner_id
            where pc.consumer_id = $1 order by pc.created_at asc`,
          [id]
        )
  return user
}

export interface AdminFirmRow {
  id: string
  email: string
  full_name: string | null
  firm_name: string | null
  plan: string | null
  status: string | null
  client_seats: number | null
  current_period_end: string | null
  square_subscription_id: string | null
  clients: number
  created_at: string
}

export async function listFirms(opts: { search?: string; page?: number }) {
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  const params: unknown[] = []
  let whereSql = `where p.role = 'partner'`
  const search = opts.search?.trim().slice(0, 100)
  if (search) {
    params.push(likeTerm(search.toLowerCase()))
    whereSql += ` and (lower(u.email) like $1 or lower(coalesce(ps.firm_name, '')) like $1 or lower(coalesce(p.full_name, '')) like $1)`
  }
  const from = `from profiles p join users u on u.id = p.id
      left join partner_settings ps on ps.partner_id = p.id
      left join subscriptions s on s.user_id = p.id`
  const total = (await q1<{ n: number }>(`select count(*)::int as n ${from} ${whereSql}`, params))?.n ?? 0
  const rows = await q<AdminFirmRow & Record<string, unknown>>(
    `select p.id, u.email, p.full_name, ps.firm_name, s.plan::text as plan, s.status::text as status,
            s.client_seats, s.current_period_end, s.square_subscription_id, u.created_at,
            (select count(*)::int from partner_clients where partner_id = p.id) as clients
       ${from} ${whereSql}
      order by u.created_at desc
      limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    params
  )
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export interface AuditRow {
  id: string
  admin_email: string | null
  action: string
  target_type: string | null
  target_id: string | null
  details: Record<string, unknown> | null
  created_at: string
}

export async function listAudit(opts: { page?: number; targetId?: string }) {
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  const params: unknown[] = []
  let whereSql = ''
  if (opts.targetId) {
    params.push(opts.targetId)
    whereSql = `where target_id = $1`
  }
  const total = (await q1<{ n: number }>(`select count(*)::int as n from admin_audit_log ${whereSql}`, params))?.n ?? 0
  const rows = await q<AuditRow & Record<string, unknown>>(
    `select id, admin_email, action, target_type, target_id, details, created_at
       from admin_audit_log ${whereSql}
      order by created_at desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    params
  )
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export interface PlanLimitRow {
  plan: string
  max_cases: number
  max_items_per_case: number
  tri_bureau: boolean
  escalation_bot: boolean
  partner_dashboard: boolean
  monthly_price_cents: number
}

export async function listPlanLimits(): Promise<PlanLimitRow[]> {
  return q<PlanLimitRow & Record<string, unknown>>(
    `select plan::text as plan, max_cases, max_items_per_case, tri_bureau, escalation_bot, partner_dashboard, monthly_price_cents
       from plan_limits order by monthly_price_cents, plan`
  )
}

// ---------------------------------------------------------------------------
// Changing
// ---------------------------------------------------------------------------

async function adminCount(on?: Querier): Promise<number> {
  return (
    (await q1<{ n: number }>(
      `select count(*)::int as n from profiles p join users u on u.id = p.id
        where p.role = 'admin' and u.disabled_at is null`,
      [],
      on
    ))?.n ?? 0
  )
}

export interface UserEdit {
  firstName: string
  lastName: string
  email: string
  phone: string
  role: string
}

export async function adminUpdateUser(adminId: string, targetId: string, input: UserEdit): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  const firstName = normalizeNamePart(input.firstName)
  const lastName = normalizeNamePart(input.lastName)
  if (!firstName || !lastName) return { ok: false, error: 'Enter a first and last name.' }
  const email = normalizeEmail(input.email)
  if (!email) return { ok: false, error: 'Enter a valid email address.' }
  const phone = input.phone.trim() ? normalizeUsPhone(input.phone) : null
  if (input.phone.trim() && !phone) return { ok: false, error: 'Enter a valid US phone number, or leave it blank.' }
  if (!(ROLES as string[]).includes(input.role)) return { ok: false, error: 'Pick a role.' }
  const role = input.role as Role

  const before = await q1<{ email: string; role: Role; phone: string | null; full_name: string | null }>(
    `select u.email, coalesce(p.role, 'consumer') as role, p.phone, p.full_name
       from users u left join profiles p on p.id = u.id where u.id = $1`,
    [targetId]
  )
  if (!before) return { ok: false, error: 'That account no longer exists.' }
  if (targetId === adminId && role !== 'admin') {
    return { ok: false, error: "You can't remove your own admin role. Ask another admin." }
  }

  try {
    await tx(async (t) => {
      await q(`update users set email = $2 where id = $1`, [targetId, email], t)
      await q(
        `update profiles set email = $2, first_name = $3, last_name = $4, full_name = $5, role = $6,
                phone = $7,
                phone_verified_at = case when phone is distinct from $7 then null else phone_verified_at end
          where id = $1`,
        [targetId, email, firstName, lastName, fullNameOf(firstName, lastName), role, phone],
        t
      )
      // A role change takes effect at once: drop sessions so menus and access refresh.
      if (role !== before.role && targetId !== adminId) await deleteUserSessions(targetId, null, t)
      if (before.role === 'admin' && role !== 'admin' && (await adminCount(t)) < 1) {
        throw Object.assign(new Error('last admin'), { code: 'LAST_ADMIN' })
      }
      await logAdminAction(
        adminId,
        'user.update',
        { type: 'user', id: targetId },
        {
          ...(before.email !== email ? { email: [before.email, email] } : {}),
          ...(before.role !== role ? { role: [before.role, role] } : {}),
          ...(before.phone !== phone ? { phone: 'changed' } : {}),
          ...(before.full_name !== fullNameOf(firstName, lastName) ? { name: [before.full_name, fullNameOf(firstName, lastName)] } : {}),
        },
        t
      )
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === '23505') return { ok: false, error: 'Another account already uses that email address.' }
    if (code === 'LAST_ADMIN') return { ok: false, error: 'There must always be at least one admin.' }
    throw err
  }
  return { ok: true }
}

export async function adminSetDisabled(adminId: string, targetId: string, disabled: boolean): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  if (targetId === adminId) return { ok: false, error: "You can't turn off your own account." }
  const done = await tx(async (t) => {
    const row = await q1<{ id: string }>(
      `update users set disabled_at = case when $2::boolean then coalesce(disabled_at, now()) else null end
        where id = $1 returning id`,
      [targetId, disabled],
      t
    )
    if (!row) return false
    if (disabled) await deleteUserSessions(targetId, null, t)
    await logAdminAction(adminId, disabled ? 'user.disable' : 'user.enable', { type: 'user', id: targetId }, undefined, t)
    return true
  })
  return done ? { ok: true } : { ok: false, error: 'That account no longer exists.' }
}

export async function adminConfirmEmail(adminId: string, targetId: string): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  await q(`update users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1`, [targetId])
  await logAdminAction(adminId, 'user.confirm_email', { type: 'user', id: targetId })
  return { ok: true }
}

export async function adminMarkPhoneVerified(adminId: string, targetId: string): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  await q(`update profiles set phone_verified_at = coalesce(phone_verified_at, now()) where id = $1 and phone is not null`, [targetId])
  await logAdminAction(adminId, 'user.verify_phone', { type: 'user', id: targetId })
  return { ok: true }
}

export async function adminSignOutUser(adminId: string, targetId: string): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  await deleteUserSessions(targetId)
  await logAdminAction(adminId, 'user.sign_out_everywhere', { type: 'user', id: targetId })
  return { ok: true }
}

/**
 * Deletes an account and everything that belongs to it (cases, letters,
 * firm links), by cascade. The admin must type the account's email to confirm.
 */
export async function adminDeleteUser(adminId: string, targetId: string, typedEmail: string): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  if (targetId === adminId) return { ok: false, error: "You can't delete your own account here." }
  const target = await q1<{ email: string; role: Role; square_subscription_id: string | null; sub_status: string | null }>(
    `select u.email, coalesce(p.role, 'consumer') as role, s.square_subscription_id, s.status::text as sub_status
       from users u left join profiles p on p.id = u.id left join subscriptions s on s.user_id = u.id
      where u.id = $1`,
    [targetId]
  )
  if (!target) return { ok: false, error: 'That account no longer exists.' }
  if (normalizeEmail(typedEmail) !== target.email.toLowerCase()) {
    return { ok: false, error: "The email you typed doesn't match this account." }
  }
  // A Square subscription that isn't canceled can still charge the card, and
  // deleting the account would lose the only record of it. A canceled one
  // keeps its id for history and doesn't block deletion.
  if (target.square_subscription_id && target.sub_status !== 'canceled') {
    return {
      ok: false,
      error: 'This account has a Square subscription that is not canceled. Cancel it in Square first; once its status here shows Canceled, you can delete the account.',
    }
  }
  await tx(async (t) => {
    await logAdminAction(adminId, 'user.delete', { type: 'user', id: targetId }, { email: target.email, role: target.role }, t)
    await q(`delete from users where id = $1`, [targetId], t)
  })
  return { ok: true }
}

export interface SubscriptionEdit {
  plan: string
  status: string
  clientSeats: string
  periodEnd: string
}

/**
 * Sets a firm's plan by hand: invoiced licenses, comps, extra seats, or fixing
 * a row Square got wrong. This changes what Expunge allows, not what Square
 * charges; Square billing is changed in Square.
 */
export async function adminUpdateSubscription(adminId: string, targetId: string, input: SubscriptionEdit): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  if (!(PLANS as readonly string[]).includes(input.plan)) return { ok: false, error: 'Pick a plan.' }
  if (!(STATUSES as readonly string[]).includes(input.status)) return { ok: false, error: 'Pick a status.' }
  let seats: number | null = null
  if (input.clientSeats.trim()) {
    seats = Number(input.clientSeats)
    if (!Number.isInteger(seats) || seats < 1 || seats > 100000) return { ok: false, error: 'Client seats must be a whole number of 1 or more.' }
  }
  let periodEnd: string | null = null
  if (input.periodEnd.trim()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.periodEnd.trim()) || Number.isNaN(Date.parse(input.periodEnd.trim()))) {
      return { ok: false, error: 'Enter the end date as YYYY-MM-DD, or leave it blank.' }
    }
    periodEnd = `${input.periodEnd.trim()}T23:59:59Z`
  }
  const before = await q1<Record<string, unknown>>(
    `select plan::text as plan, status::text as status, client_seats, current_period_end from subscriptions where user_id = $1`,
    [targetId]
  )
  const row = await q1(
    `insert into subscriptions (user_id, plan, status, client_seats, current_period_end)
     values ($1, $2::plan_tier, $3::sub_status, $4, $5)
     on conflict (user_id) do update set plan = excluded.plan, status = excluded.status,
       client_seats = excluded.client_seats, current_period_end = excluded.current_period_end
     returning user_id`,
    [targetId, input.plan, input.status, seats, periodEnd]
  )
  if (!row) return { ok: false, error: 'That account no longer exists.' }
  await logAdminAction(adminId, 'subscription.update', { type: 'user', id: targetId }, {
    before,
    after: { plan: input.plan, status: input.status, client_seats: seats, current_period_end: periodEnd },
  })
  return { ok: true }
}

export async function adminUpdateFirm(
  adminId: string,
  targetId: string,
  input: { firmName: string; logoUrl: string; newInviteCode?: boolean }
): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  const firmName = normalizeFirmName(input.firmName)
  if (!firmName) return { ok: false, error: 'Firm name must be 2 to 120 characters.' }
  const logoUrl = normalizeLogoUrl(input.logoUrl)
  if (logoUrl === null) return { ok: false, error: 'Logo must be an https:// image link, or left blank.' }
  const role = await q1<{ role: string }>(`select role from profiles where id = $1`, [targetId])
  if (role?.role !== 'partner') return { ok: false, error: 'Only firm accounts have firm settings.' }
  await q(
    `insert into partner_settings (partner_id, firm_name, logo_url, invite_code)
     values ($1, $2, $3, $4)
     on conflict (partner_id) do update
       set firm_name = excluded.firm_name, logo_url = excluded.logo_url,
           invite_code = case when $5::boolean then excluded.invite_code else partner_settings.invite_code end`,
    [targetId, firmName, logoUrl || null, generateInviteCode(), !!input.newInviteCode]
  )
  await logAdminAction(adminId, input.newInviteCode ? 'firm.update_new_invite' : 'firm.update', { type: 'user', id: targetId }, {
    firm_name: firmName,
  })
  return { ok: true }
}

/** Removes the link between a firm and a client (frees the seat; keeps both accounts). */
export async function adminUnlinkClient(adminId: string, firmId: string, clientId: string): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  const row = await q1(`delete from partner_clients where partner_id = $1 and consumer_id = $2 returning id`, [firmId, clientId])
  if (!row) return { ok: false, error: 'They are not linked.' }
  await logAdminAction(adminId, 'firm.unlink_client', { type: 'user', id: firmId }, { client_id: clientId })
  return { ok: true }
}

export interface PlanLimitEdit {
  maxCases: string
  maxItemsPerCase: string
  triBureau: boolean
  escalationBot: boolean
  partnerDashboard: boolean
}

export async function adminUpdatePlanLimits(adminId: string, plan: string, input: PlanLimitEdit): Promise<AdminResult> {
  const denied = await guard(adminId)
  if (denied) return denied
  if (!(PLANS as readonly string[]).includes(plan)) return { ok: false, error: 'Unknown plan.' }
  const maxCases = Number(input.maxCases)
  const maxItems = Number(input.maxItemsPerCase)
  if (!Number.isInteger(maxCases) || maxCases < 0 || maxCases > 100000) return { ok: false, error: 'Reports must be a whole number from 0 up.' }
  if (!Number.isInteger(maxItems) || maxItems < 0 || maxItems > 100000) return { ok: false, error: 'Items per report must be a whole number from 0 up.' }
  const before = await q1<Record<string, unknown>>(`select * from plan_limits where plan = $1::plan_tier`, [plan])
  const row = await q1(
    `update plan_limits set max_cases = $2, max_items_per_case = $3, tri_bureau = $4, escalation_bot = $5, partner_dashboard = $6
      where plan = $1::plan_tier returning plan`,
    [plan, maxCases, maxItems, input.triBureau, input.escalationBot, input.partnerDashboard]
  )
  if (!row) return { ok: false, error: 'Unknown plan.' }
  await logAdminAction(adminId, 'plan_limits.update', { type: 'plan', id: plan }, {
    before,
    after: { max_cases: maxCases, max_items_per_case: maxItems, tri_bureau: input.triBureau, escalation_bot: input.escalationBot, partner_dashboard: input.partnerDashboard },
  })
  return { ok: true }
}
