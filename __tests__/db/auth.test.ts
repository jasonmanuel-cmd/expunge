/**
 * Sign-in that replaces Supabase Auth, tested against a real Postgres.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import bcrypt from 'bcryptjs'
import type { PGlite } from '@electric-sql/pglite'
import { cookieJar, cookieStore, makeFirm, makeTestDb, signInAs } from './helpers'

vi.mock('next/headers', () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers({ host: 'localhost:3000' }),
}))

import {
  ACCOUNT_DISABLED,
  authenticate,
  BAD_LOGIN,
  changePassword,
  confirmEmailChangeToken,
  requestEmailChange,
  confirmEmailToken,
  registerAccount,
  resetPasswordWithToken,
} from '@/lib/auth-flows'
import { createLinkToken, getSessionUser, userForSessionToken, createSessionToken } from '@/lib/auth'

let pg: PGlite

beforeAll(async () => {
  ;({ pg } = await makeTestDb())
})
beforeEach(() => cookieJar.clear())

const base = {
  password: 'Correct-Horse-9!',
  firstName: 'Test',
  lastName: 'Person',
  phone: '(661) 555-0123',
  role: 'consumer' as const,
}

describe('registerAccount', () => {
  it('creates the user, profile and free subscription in one go', async () => {
    const r = await registerAccount({ ...base, email: 'New.Person@Example.com' }, { confirmed: true })
    expect(r.ok && !r.existing).toBe(true)
    if (!r.ok || r.existing) return
    const row = (
      await pg.query<{ email: string; role: string; plan: string }>(
        `select u.email, p.role, s.plan::text as plan from users u join profiles p on p.id = u.id
           join subscriptions s on s.user_id = u.id where u.id = $1`,
        [r.userId]
      )
    ).rows[0]
    expect(row).toEqual({ email: 'new.person@example.com', role: 'consumer', plan: 'free' })
    const p = (
      await pg.query<{ first_name: string; last_name: string; full_name: string; phone: string; phone_verified_at: string | null }>(
        `select first_name, last_name, full_name, phone, phone_verified_at from profiles where id = $1`,
        [r.userId]
      )
    ).rows[0]
    expect(p).toMatchObject({ first_name: 'Test', last_name: 'Person', full_name: 'Test Person', phone: '+16615550123', phone_verified_at: null })
  })

  it('requires first name, last name, a US phone and a strong password', async () => {
    const tries: Array<[Partial<typeof base>, RegExp]> = [
      [{ firstName: '' }, /first name/],
      [{ lastName: '  ' }, /last name/],
      [{ phone: '555-0123' }, /phone/],
      [{ phone: '+44 20 7946 0958' }, /phone/],
      [{ password: 'alllowercase1!' }, /capital/],
      [{ password: 'NoSpecialChar1' }, /special/],
      [{ password: 'Sh0rt!' }, /8 characters/],
    ]
    for (const [change, msg] of tries) {
      const r = await registerAccount({ ...base, email: 'rules@example.com', ...change }, { confirmed: true })
      expect(r.ok).toBe(false)
      expect(r.ok ? '' : r.error.toLowerCase()).toMatch(msg)
    }
  })

  it('marks the phone verified only when the texted code was checked', async () => {
    const r = await registerAccount({ ...base, email: 'texted@example.com' }, { confirmed: true, phoneVerified: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const p = await pg.query<{ phone_verified_at: string | null }>(`select phone_verified_at from profiles where id = $1`, [r.userId])
    expect(p.rows[0].phone_verified_at).toBeTruthy()
  })

  it('refuses new firms while sign-ups are closed but still lets invited clients join', async () => {
    const firm = await makeFirm(pg, 'Closed Firm', [])
    const f = await registerAccount({ ...base, email: 'closedfirm@example.com', role: 'partner' }, { confirmed: true, firmSignupsOpen: false })
    expect(f.ok).toBe(false)
    const c = await registerAccount(
      { ...base, email: 'closedclient@example.com', inviteCode: firm.code },
      { confirmed: true, firmSignupsOpen: false }
    )
    expect(c.ok).toBe(true)
  })

  it('links an invited client to the firm that owns the code', async () => {
    const firm = await makeFirm(pg, 'Invite Firm', [])
    const r = await registerAccount({ ...base, email: 'invited@example.com', inviteCode: firm.code.toUpperCase() }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const link = await pg.query(`select 1 from partner_clients where partner_id = $1 and consumer_id = $2`, [firm.firmId, r.userId])
    expect(link.rows.length).toBe(1)
  })

  it("never makes an admin, and doesn't link a firm sign-up to another firm", async () => {
    const firm = await makeFirm(pg, 'Other Firm', [])
    const r = await registerAccount(
      { ...base, email: 'sneaky@example.com', role: 'admin' as never, inviteCode: firm.code },
      { confirmed: true }
    )
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const p = await pg.query<{ role: string }>(`select role from profiles where id = $1`, [r.userId])
    expect(p.rows[0].role).toBe('consumer')

    const f = await registerAccount({ ...base, email: 'firm2@example.com', role: 'partner', inviteCode: firm.code }, { confirmed: true })
    if (!f.ok || f.existing) throw new Error('expected a new account')
    const link = await pg.query(`select 1 from partner_clients where consumer_id = $1`, [f.userId])
    expect(link.rows.length).toBe(0)
  })

  it('a taken email changes nothing and gives the same answer', async () => {
    const r = await registerAccount({ ...base, email: 'NEW.person@example.com', password: 'Different-Pass-1!' }, { confirmed: true })
    expect(r.ok && r.existing).toBe(true)
    expect(await authenticate('new.person@example.com', base.password)).toMatchObject({ ok: true })
  })
})

describe('authenticate', () => {
  it('accepts a password hash copied from Supabase ($2a$10 bcrypt)', async () => {
    const legacy = bcrypt.hashSync('old-supabase-pass', 10).replace(/^\$2b\$/, '$2a$')
    expect(legacy.startsWith('$2a$10$')).toBe(true)
    await pg.query(`insert into users (email, password_hash, email_confirmed_at) values ('legacy@example.com', $1, now())`, [legacy])
    expect(await authenticate('Legacy@Example.com', 'old-supabase-pass')).toMatchObject({ ok: true })
    expect(await authenticate('legacy@example.com', 'wrong')).toEqual({ ok: false, error: BAD_LOGIN })
  })

  it('gives the same answer for an unknown email as for a wrong password', async () => {
    expect(await authenticate('nobody@example.com', 'whatever-1')).toEqual({ ok: false, error: BAD_LOGIN })
  })

  it('refuses an unconfirmed email until the confirm link is used, once', async () => {
    const r = await registerAccount({ ...base, email: 'unconfirmed@example.com' }, { confirmed: false })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    expect(await authenticate('unconfirmed@example.com', base.password)).toMatchObject({ ok: false, needsConfirm: true })
    const token = await createLinkToken(r.userId, 'confirm')
    expect(await confirmEmailToken(token)).toBe(r.userId)
    expect(await confirmEmailToken(token)).toBeNull()
    expect(await authenticate('unconfirmed@example.com', base.password)).toMatchObject({ ok: true })
  })

  it('locks an email after 10 failed tries', async () => {
    await registerAccount({ ...base, email: 'locked@example.com' }, { confirmed: true })
    for (let i = 0; i < 10; i++) await authenticate('locked@example.com', `bad-${i}`)
    const r = await authenticate('locked@example.com', base.password)
    expect(r.ok).toBe(false)
    expect(r.ok ? '' : r.error).toMatch(/Too many/)
  })
})

describe('password reset', () => {
  it('a reset link works once, signs out other sessions, and a confirm link is not a reset link', async () => {
    const r = await registerAccount({ ...base, email: 'reset@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const oldSession = await createSessionToken(r.userId)

    const confirm = await createLinkToken(r.userId, 'confirm')
    expect((await resetPasswordWithToken(confirm, 'Brand-New-Pass-1!')).ok).toBe(false)

    const reset = await createLinkToken(r.userId, 'reset')
    expect((await resetPasswordWithToken(reset, 'Brand-New-Pass-1!')).ok).toBe(true)
    expect((await resetPasswordWithToken(reset, 'Another-Pass-22!')).ok).toBe(false)

    expect(await userForSessionToken(oldSession)).toBeNull()
    expect(await authenticate('reset@example.com', 'Brand-New-Pass-1!')).toMatchObject({ ok: true })
    expect(await authenticate('reset@example.com', base.password)).toMatchObject({ ok: false })
  })

  it('stops handing out links after 5 in an hour', async () => {
    const r = await registerAccount({ ...base, email: 'spam@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    for (let i = 0; i < 5; i++) expect(await createLinkToken(r.userId, 'reset')).toBeTruthy()
    expect(await createLinkToken(r.userId, 'reset')).toBeNull()
  })
})

describe('sessions', () => {
  it('only the hash of the session token is stored', async () => {
    const r = await registerAccount({ ...base, email: 'session@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    await signInAs(r.userId)
    const token = cookieJar.get('expunge_session')!
    const stored = await pg.query(`select 1 from sessions where token_hash = $1`, [token])
    expect(stored.rows.length).toBe(0)
    expect((await getSessionUser())?.id).toBe(r.userId)
  })

  it('an expired session is ignored', async () => {
    const r = await registerAccount({ ...base, email: 'expired@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const token = await createSessionToken(r.userId)
    await pg.query(`update sessions set expires_at = now() - interval '1 minute' where user_id = $1`, [r.userId])
    expect(await userForSessionToken(token)).toBeNull()
  })
})

describe('turned-off accounts', () => {
  it("can't sign in and lose their sessions", async () => {
    const r = await registerAccount({ ...base, email: 'off@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const token = await createSessionToken(r.userId)
    await pg.query(`update users set disabled_at = now() where id = $1`, [r.userId])
    expect(await userForSessionToken(token)).toBeNull()
    expect(await authenticate('off@example.com', base.password)).toEqual({ ok: false, error: ACCOUNT_DISABLED })
    // A wrong password still gets the generic answer.
    expect(await authenticate('off@example.com', 'Wrong-Pass-1!')).toEqual({ ok: false, error: BAD_LOGIN })
  })
})

describe('account settings', () => {
  it('changes the password only with the current one, and signs out other devices', async () => {
    const r = await registerAccount({ ...base, email: 'change@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const here = await createSessionToken(r.userId)
    const elsewhere = await createSessionToken(r.userId)
    expect(await changePassword(r.userId, 'Wrong-Pass-1!', 'Newer-Pass-2@', here)).toMatchObject({ ok: false })
    expect(await changePassword(r.userId, base.password, 'weak', here)).toMatchObject({ ok: false })
    expect(await changePassword(r.userId, base.password, 'Newer-Pass-2@', here)).toEqual({ ok: true })
    expect(await userForSessionToken(here)).not.toBeNull()
    expect(await userForSessionToken(elsewhere)).toBeNull()
    expect(await authenticate('change@example.com', 'Newer-Pass-2@')).toMatchObject({ ok: true })
  })

  it('changes the email only after the link to the new address is opened', async () => {
    const r = await registerAccount({ ...base, email: 'old@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    await registerAccount({ ...base, email: 'taken@example.com' }, { confirmed: true })
    expect(await requestEmailChange(r.userId, 'taken@example.com', base.password)).toMatchObject({ ok: false })
    expect(await requestEmailChange(r.userId, 'new@example.com', 'Wrong-Pass-1!')).toMatchObject({ ok: false })

    const req = await requestEmailChange(r.userId, 'New@Example.com', base.password)
    if (!req.ok || !req.token) throw new Error('expected a token')
    expect(await authenticate('old@example.com', base.password)).toMatchObject({ ok: true })
    expect(await confirmEmailChangeToken(req.token)).toBe(r.userId)
    expect(await confirmEmailChangeToken(req.token)).toBeNull()
    expect(await authenticate('new@example.com', base.password)).toMatchObject({ ok: true })
    const p = await pg.query<{ email: string }>(`select email from profiles where id = $1`, [r.userId])
    expect(p.rows[0].email).toBe('new@example.com')
  })

  it("a link sent to an earlier address can't confirm a later one", async () => {
    const r = await registerAccount({ ...base, email: 'twice@example.com' }, { confirmed: true })
    if (!r.ok || r.existing) throw new Error('expected a new account')
    const first = await requestEmailChange(r.userId, 'mine@example.com', base.password)
    const second = await requestEmailChange(r.userId, 'notmine@example.com', base.password)
    if (!first.ok || !first.token || !second.ok || !second.token) throw new Error('expected tokens')
    // Opening the link that went to the first address does nothing now.
    expect(await confirmEmailChangeToken(first.token)).toBeNull()
    expect(await authenticate('twice@example.com', base.password)).toMatchObject({ ok: true })
    expect(await confirmEmailChangeToken(second.token)).toBe(r.userId)
    expect(await authenticate('notmine@example.com', base.password)).toMatchObject({ ok: true })
  })
})
