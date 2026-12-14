import { defaultSiteSettings, getSiteSettings } from '@/lib/site-settings'
import { formatPhone } from '@/lib/validation'
import { phoneVerificationEnabled } from '@/lib/sms'
import { requireAdminPage } from '../guard'
import { Card, Pill } from '../ui'
import SiteSettingsForm from './SiteSettingsForm'

export default async function AdminSettingsPage() {
  await requireAdminPage()
  const settings = await getSiteSettings()
  const texting = phoneVerificationEnabled()
  const emailOn = !!process.env.RESEND_API_KEY
  const confirmOn = process.env.AUTH_EMAIL_CONFIRMATION !== 'off'
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Site settings</h1>
      <Card>
        <SiteSettingsForm initial={{ ...settings, supportPhone: formatPhone(settings.supportPhone) }} defaults={defaultSiteSettings()} />
      </Card>
      <Card title="Sign-up and email setup" description="These are set in Vercel's environment variables and need a redeploy to change.">
        <ul className="space-y-3 text-sm">
          <li className="flex items-center justify-between gap-4">
            <span>Texted phone code at sign-up</span>
            {texting ? <Pill tone="green">On</Pill> : <Pill tone="amber">Off: phones saved unverified</Pill>}
          </li>
          <li className="flex items-center justify-between gap-4">
            <span>Email sending (Resend)</span>
            {emailOn ? <Pill tone="green">On</Pill> : <Pill tone="red">Off</Pill>}
          </li>
          <li className="flex items-center justify-between gap-4">
            <span>Email confirmation required at sign-up</span>
            {confirmOn ? <Pill tone="green">On</Pill> : <Pill tone="amber">Off</Pill>}
          </li>
        </ul>
      </Card>
    </div>
  )
}
