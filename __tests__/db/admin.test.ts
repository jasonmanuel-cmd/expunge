/**
 * Admin panel: only admins can change anything, every change is logged, and
 * the guard rails (no self-lockout, last admin, typed-email delete) hold.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { cookieJar, cookieStore, makeCase, makeFirm, makeTestDb, makeUser, signInAs } from './helpers'

vi.mock('next/headers', () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers({ host: 'localhost:3000' }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: vi.fn(async () => true),
  sendConfirmEmail: vi.fn(async () => true),
  canSendAuthEmail: () => true,
}))

import {
  adminDeleteUser,
  adminSetDisabled,
  adminUpdateFirm,
  adminUpdatePlanLimits,
  adminUpdateSubscription,
  adminUpdateUser,
  getAdminStats,
  getUserDetail,
  isAdmin,
  listAudit,
  listFirms,
  listUsers,
} from '@/lib/admin'
import { createSessionToken, userForSessionToken } from '@/lib/auth'
import { getFirmPlanState } from '@/lib/partner/server'
import { getSiteSettings } from '@/lib/site-settings'
import {
  deleteUserAction,
  saveSiteSettingsAction,
  sendResetLinkAction,
  updateUserAction,
} from '@/app/admin/actions'

let pg: PGlite
let admin: string

beforeAll(async () => {
  ;({ pg } = await makeTestDb())
  admin = await makeUser(pg, 'admin', 'Boss Admin')
})
beforeEach(() => cookieJar.clear())

const edit = (over: Partial<Record<string, string>> = {}) => ({
  firstName: 'Pat',
  lastName: 'Lee',
  email: `pat${Math.random().toString(36).slice(2, 8)}@example.com`,
  phone: '661-555-0199',
  role: 'consumer',
  ...over,
})

describe('who counts as an admin', () => {
  it('only an enabled account with the admin role', async () => {
    const firm = await makeUser(pg, 'partner', 'Not Admin')
    expect(await isAdmin(admin)).toBe(true)
    expect(await isAdmin(firm)).toBe(false)
    expect(await isAdmin(null)).toBe(false)
    const off = await makeUser(pg, 'admin', 'Off Admin')
    await pg.query(`update users set disabled_at = now() where id = $1`, [off])
    expect(await isAdmin(off)).toBe(false)
  })

  it('non-admins are refused by every change, even calling lib/admin directly', async () => {
    const firm = await makeUser(pg, 'partner', 'Sneaky Firm')
    const victim = await makeUser(pg, 'consumer', 'Victim')
    expect(await adminUpdateUser(firm, victim, edit())).toMatchObject({ ok: false })
    expect(await adminSetDisabled(firm, victim, true)).toMatchObject({ ok: false })
    expect(await adminUpdateSubscription(firm, firm, { plan: 'partner', status: 'active', clientSeats: '999', periodEnd: '' })).toMatchObject({ ok: false })
    expect(await adminDeleteUser(firm, victim, 'x')).toMatchObject({ ok: false })
    const still = await pg.query(`select disabled_at from users where id = $1`, [victim])
    expect(still.rows[0]).toEqual({ disabled_at: null })
  })

  it('server actions refuse a signed-in non-admin and a signed-out caller', async () => {
    const firm = await makeUser(pg, 'partner', 'Action Firm')
    const victim = await makeUser(pg, 'consumer', 'Action Victim')
    await signInAs(firm)
    expect(await updateUserAction(victim, edit())).toMatchObject({ ok: false })
    expect(await saveSiteSettingsAction({ announcement: 'hacked', supportEmail: '', supportPhone: '', salesEmail: '', firmSignupsOpen: false })).toMatchObject({ ok: false })
    await signInAs(null)
    expect(await deleteUserAction(victim, 'x')).toMatchObject({ ok: false })
    expect((await getSiteSettings()).announcement).toBe('')
  })
})

describe('editing accounts', () => {
  it('updates name, email, phone and role, and logs it', async () => {
    const u = await makeUser(pg, 'consumer', 'Edit Me')
    const session = await createSessionToken(u)
    const r = await adminUpdateUser(admin, u, edit({ email: 'Edited@Example.com', role: 'partner' }))
    expect(r).toEqual({ ok: true })
    const row = (await pg.query(`select u.email, p.full_name, p.role, p.phone from users u join profiles p on p.id = u.id where u.id = $1`, [u])).rows[0]
    expect(row).toEqual({ email: 'edited@example.com', full_name: 'Pat Lee', role: 'partner', phone: '+16615550199' })
    // Role change signs them out so their access refreshes.
    expect(await userForSessionToken(session)).toBeNull()
    const log = await listAudit({ targetId: u })
    expect(log.rows[0]).toMatchObject({ action: 'user.update' })
  })

  it("won't take an email another account uses", async () => {
    const a = await makeUser(pg, 'consumer', 'Has Email')
    const b = await makeUser(pg, 'consumer', 'Wants Email')
    const aEmail = (await pg.query<{ email: string }>(`select email from users where id = $1`, [a])).rows[0].email
    expect(await adminUpdateUser(admin, b, edit({ email: aEmail }))).toMatchObject({ ok: false, error: expect.stringMatching(/already/) })
  })

  it("an admin can't remove their own admin role or turn themselves off", async () => {
    expect(await adminUpdateUser(admin, admin, edit({ role: 'consumer' }))).toMatchObject({ ok: false })
    expect(await adminSetDisabled(admin, admin, true)).toMatchObject({ ok: false })
    expect(await isAdmin(admin)).toBe(true)
  })

  it('turning an account off signs it out; turning it on lets it back in', async () => {
    const u = await makeUser(pg, 'consumer', 'Switch Me')
    const t = await createSessionToken(u)
    expect(await adminSetDisabled(admin, u, true)).toEqual({ ok: true })
    expect(await userForSessionToken(t)).toBeNull()
    expect(await adminSetDisabled(admin, u, false)).toEqual({ ok: true })
    expect(await userForSessionToken(await createSessionToken(u))).not.toBeNull()
  })

  it('deletes only when the typed email matches, and never a Square-billed account', async () => {
    const u = await makeUser(pg, 'consumer', 'Delete Me')
    await makeCase(pg, u)
    const email = (await pg.query<{ email: string }>(`select email from users where id = $1`, [u])).rows[0].email
    expect(await adminDeleteUser(admin, u, 'wrong@example.com')).toMatchObject({ ok: false })
    expect(await adminDeleteUser(admin, u, email.toUpperCase())).toEqual({ ok: true })
    expect((await pg.query(`select 1 from cases where user_id = $1`, [u])).rows.length).toBe(0)
    expect(await getUserDetail(u)).toBeNull()

    const { firmId } = await makeFirm(pg, 'Square Firm', [])
    const firmEmail = (await pg.query<{ email: string }>(`select email from users where id = $1`, [firmId])).rows[0].email
    expect(await adminDeleteUser(admin, firmId, firmEmail)).toMatchObject({ ok: false, error: expect.stringMatching(/Square/) })
    // Once the Square subscription is canceled (the id stays for history), it can be deleted.
    await pg.query(`update subscriptions set status = 'canceled' where user_id = $1`, [firmId])
    expect(await adminDeleteUser(admin, firmId, firmEmail)).toEqual({ ok: true })
  })

  it('the firms list counts a Square-billed firm as active past its saved period end, like sign-in checks do', async () => {
    const { firmId } = await makeFirm(pg, 'Lapsed Date Firm', [])
    await pg.query(`update subscriptions set current_period_end = now() - interval '3 days' where user_id = $1`, [firmId])
    const row = (await listFirms({ search: 'lapsed date' })).rows[0]
    expect(row.square_subscription_id).toBeTruthy()
    expect((await getFirmPlanState(firmId)).active).toBe(true)
  })

  it('a reset link is emailed, never shown', async () => {
    const u = await makeUser(pg, 'consumer', 'Forgot Pass')
    await signInAs(admin)
    expect(await sendResetLinkAction(u)).toEqual({ ok: true })
    const tokens = await pg.query(`select 1 from auth_tokens where user_id = $1 and kind = 'reset'`, [u])
    expect(tokens.rows.length).toBe(1)
  })
})

describe('firms and plans', () => {
  it('sets an invoiced license with extra seats, which the firm dashboard then uses', async () => {
    const firm = await makeUser(pg, 'partner', 'Invoice Firm')
    const end = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10)
    expect(await adminUpdateSubscription(admin, firm, { plan: 'partner', status: 'active', clientSeats: '120', periodEnd: end })).toEqual({ ok: true })
    expect(await getFirmPlanState(firm)).toEqual({ active: true, seatLimit: 120 })
    expect(await adminUpdateSubscription(admin, firm, { plan: 'partner', status: 'active', clientSeats: '0', periodEnd: '' })).toMatchObject({ ok: false })
  })

  it('edits firm name and replaces the invite link on request only', async () => {
    const { firmId, code } = await makeFirm(pg, 'Brand Firm', [])
    expect(await adminUpdateFirm(admin, firmId, { firmName: 'Brand Firm LLC', logoUrl: '' })).toEqual({ ok: true })
    let row = (await pg.query<{ firm_name: string; invite_code: string }>(`select firm_name, invite_code from partner_settings where partner_id = $1`, [firmId])).rows[0]
    expect(row).toEqual({ firm_name: 'Brand Firm LLC', invite_code: code })
    expect(await adminUpdateFirm(admin, firmId, { firmName: 'Brand Firm LLC', logoUrl: 'http://not-https.example/logo.png' })).toMatchObject({ ok: false })
    expect(await adminUpdateFirm(admin, firmId, { firmName: 'Brand Firm LLC', logoUrl: '', newInviteCode: true })).toEqual({ ok: true })
    row = (await pg.query<{ firm_name: string; invite_code: string }>(`select firm_name, invite_code from partner_settings where partner_id = $1`, [firmId])).rows[0]
    expect(row.invite_code).not.toBe(code)
  })

  it('edits plan limits and checks the numbers', async () => {
    expect(await adminUpdatePlanLimits(admin, 'pro', { maxCases: '50', maxItemsPerCase: '20', triBureau: true, escalationBot: true, partnerDashboard: false })).toEqual({ ok: true })
    const row = (await pg.query(`select max_cases, max_items_per_case from plan_limits where plan = 'pro'`)).rows[0]
    expect(row).toEqual({ max_cases: 50, max_items_per_case: 20 })
    expect(await adminUpdatePlanLimits(admin, 'pro', { maxCases: '-1', maxItemsPerCase: '20', triBureau: true, escalationBot: true, partnerDashboard: false })).toMatchObject({ ok: false })
    expect(await adminUpdatePlanLimits(admin, 'gold', { maxCases: '1', maxItemsPerCase: '1', triBureau: true, escalationBot: true, partnerDashboard: false })).toMatchObject({ ok: false })
  })
})

describe('lists and settings', () => {
  it('searches users by name, email, phone and firm, and filters by role', async () => {
    const { firmId } = await makeFirm(pg, 'Searchable Tax Co', ['Findable Client'])
    expect((await listUsers({ search: 'searchable tax' })).rows.map((r) => r.id)).toContain(firmId)
    expect((await listUsers({ search: 'Findable' })).rows[0].full_name).toBe('Findable Client')
    expect((await listUsers({ search: '100%_' })).total).toBe(0)
    const firms = await listUsers({ role: 'partner' })
    expect(firms.rows.every((r) => r.role === 'partner')).toBe(true)
    expect((await listFirms({ search: 'searchable' })).rows[0]).toMatchObject({ firm_name: 'Searchable Tax Co', clients: 1 })
    const stats = await getAdminStats()
    expect(stats.firms).toBeGreaterThan(0)
  })

  it('saves site settings and closes firm sign-ups', async () => {
    await signInAs(admin)
    expect(await saveSiteSettingsAction({ announcement: '  Maintenance  Sunday ', supportEmail: 'Help@Example.com', supportPhone: '(661) 555-0100', salesEmail: '', firmSignupsOpen: false })).toEqual({ ok: true })
    const s = await getSiteSettings()
    expect(s).toMatchObject({ announcement: 'Maintenance Sunday', supportEmail: 'help@example.com', supportPhone: '+16615550100', firmSignupsOpen: false })
    expect(s.salesEmail).toBeTruthy() // blank falls back to the default
    expect(await saveSiteSettingsAction({ announcement: '', supportEmail: 'not-an-email', supportPhone: '', salesEmail: '', firmSignupsOpen: true })).toMatchObject({ ok: false })
  })
})
