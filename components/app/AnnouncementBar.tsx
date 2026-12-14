import { getSiteSettings } from '@/lib/site-settings'

/** The admin's site announcement, shown at the top of signed-in pages. Renders nothing when empty. */
export default async function AnnouncementBar() {
  const { announcement } = await getSiteSettings()
  if (!announcement) return null
  return (
    <div role="status" className="bg-[#0D1B2E] text-white text-sm text-center px-4 py-2.5">
      {announcement}
    </div>
  )
}
