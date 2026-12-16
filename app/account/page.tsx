import Link from 'next/link'
import { redirect } from 'next/navigation'
import ExpungeLogo from '@/components/ExpungeLogo'
import AnnouncementBar from '@/components/app/AnnouncementBar'
import SignOutButton from '@/components/app/SignOutButton'
import { getSessionUser } from '@/lib/auth'
import { q1 } from '@/lib/db'
import { phoneVerificationEnabled } from '@/lib/sms'
import { getSiteSettings } from '@/lib/site-settings'
import { formatPhone } from '@/lib/validation'
import { EmailForm, PasswordForm, ProfileForm, SignOutOthersButton } from './AccountForms'

export const metadata = { title: 'Account settings | Expunge', robots: { index: false, follow: false } }

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
      <h2 className="text-lg font-semibold mb-1">{title}</h2>
      {description && <p className="text-[#6B7280] text-sm mb-5">{description}</p>}
      {!description && <div className="mb-4" />}
      {children}
    </section>
  )
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await getSessionUser()
  if (!user) redirect('/login?redirect=/account')
  const sp = await searchParams

  const [account, settings] = await Promise.all([
    q1<{
      email: string
      pending_email: string | null
      first_name: string | null
      last_name: string | null
      full_name: string | null
      phone: string | null
      phone_verified_at: string | null
      role: string
      sessions: number
    }>(
      `select u.email, u.pending_email, p.first_name, p.last_name, p.full_name, p.phone, p.phone_verified_at,
              coalesce(p.role, 'consumer') as role,
              (select count(*)::int from sessions where user_id = u.id and expires_at > now()) as sessions
         from users u left join profiles p on p.id = u.id where u.id = $1`,
      [user.id]
    ),
    getSiteSettings(),
  ])
  if (!account) redirect('/login')

  const home = account.role === 'admin' ? '/admin' : account.role === 'partner' ? '/partner/dashboard' : '/dashboard'
  const homeLabel = account.role === 'admin' ? 'Admin panel' : 'Dashboard'
  const nameParts = (account.full_name ?? '').trim().split(/\s+/)

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#111827]">
      <AnnouncementBar text={settings.announcement} />
      <header className="bg-white border-b border-[#E5E7EB] px-4 sm:px-8 py-4 flex items-center justify-between">
        <Link href={home}><ExpungeLogo variant="primary" width={150} height={38} /></Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href={home} className="text-[#6B7280] hover:text-[#111827] transition">{homeLabel}</Link>
          <SignOutButton />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-10 space-y-6">
        <h1 className="text-2xl font-bold">Account settings</h1>
        {sp.email === 'changed' && (
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-4 py-3 text-sm text-[#15803D]">
            Your email address is updated. Use it next time you sign in.
          </div>
        )}

        <Section title="Your details">
          <ProfileForm
            texting={phoneVerificationEnabled()}
            initial={{
              firstName: account.first_name ?? nameParts[0] ?? '',
              lastName: account.last_name ?? nameParts.slice(1).join(' '),
              phone: formatPhone(account.phone),
            }}
          />
          {account.phone && (
            <p className="text-xs text-[#6B7280] mt-3">
              {account.phone_verified_at ? 'Your phone number is verified.' : 'Your phone number is not verified yet.'}
            </p>
          )}
        </Section>

        <Section title="Email" description="You sign in with this address. A change takes effect when you open the link we send to the new address.">
          <EmailForm email={account.email} pendingEmail={account.pending_email} />
        </Section>

        <Section title="Password" description="Changing it signs you out on your other devices.">
          <PasswordForm />
        </Section>

        <Section title="Devices">
          <SignOutOthersButton sessions={account.sessions} />
        </Section>

        {account.role === 'partner' && (
          <Section title="Your firm" description="Firm name, logo, client invite link and client roster are on your firm dashboard.">
            <div className="flex flex-wrap gap-3 text-sm">
              <Link href="/partner/dashboard" className="text-[#F97316] font-medium">Firm dashboard →</Link>
              <Link href="/billing" className="text-[#F97316] font-medium">Plan and billing →</Link>
            </div>
          </Section>
        )}
        {account.role === 'consumer' && (
          <Section title="Mailing details" description="The address, date of birth and SSN last 4 that go on your dispute letters.">
            <Link href="/profile/step2" className="text-sm text-[#F97316] font-medium">Edit mailing details →</Link>
          </Section>
        )}

        <p className="text-sm text-[#6B7280]">
          Need help? Email <a className="text-[#111827] underline" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a>
          {settings.supportPhone && <> or call {formatPhone(settings.supportPhone)}</>}.
        </p>
      </div>
    </div>
  )
}
