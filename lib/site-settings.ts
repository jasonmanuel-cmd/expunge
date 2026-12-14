import { q, q1 } from '@/lib/db'
import { BRAND } from '@/lib/brand'

/**
 * Site settings an admin can change without a deploy (Admin > Site settings).
 * Each one falls back to its default from lib/brand.ts when nothing is saved,
 * and when the database can't be read, so a settings problem never takes a
 * page down.
 */

export interface SiteSettings {
  /** Shown at the top of every signed-in page when not empty. */
  announcement: string
  supportEmail: string
  /** Optional; shown beside the support email when set. */
  supportPhone: string
  /** Where "Book a demo" requests go. */
  salesEmail: string
  /** When false, new firms can't sign up. Clients with an invite link still can. */
  firmSignupsOpen: boolean
}

export const SETTING_KEYS = ['announcement', 'support_email', 'support_phone', 'sales_email', 'firm_signups_open'] as const
export type SettingKey = (typeof SETTING_KEYS)[number]

export function defaultSiteSettings(): SiteSettings {
  return {
    announcement: '',
    supportEmail: BRAND.supportEmail,
    supportPhone: '',
    salesEmail: BRAND.salesEmail,
    firmSignupsOpen: true,
  }
}

export function settingsFromRows(rows: Array<{ key: string; value: string }>): SiteSettings {
  const s = defaultSiteSettings()
  for (const { key, value } of rows) {
    if (key === 'announcement') s.announcement = value
    else if (key === 'support_email' && value) s.supportEmail = value
    else if (key === 'support_phone') s.supportPhone = value
    else if (key === 'sales_email' && value) s.salesEmail = value
    else if (key === 'firm_signups_open') s.firmSignupsOpen = value !== 'false'
  }
  return s
}

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const rows = await q<{ key: string; value: string }>(`select key, value from site_settings`)
    return settingsFromRows(rows)
  } catch (err) {
    console.error('[site-settings] could not read settings, using defaults:', err)
    return defaultSiteSettings()
  }
}

export async function saveSiteSetting(key: SettingKey, value: string, adminId: string): Promise<void> {
  await q(
    `insert into site_settings (key, value, updated_at, updated_by) values ($1, $2, now(), $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [key, value, adminId]
  )
}
