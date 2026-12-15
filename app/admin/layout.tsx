import Link from 'next/link'
import ExpungeLogo from '@/components/ExpungeLogo'
import SignOutButton from '@/components/app/SignOutButton'
import AnnouncementBar from '@/components/app/AnnouncementBar'
import { getSiteSettings } from '@/lib/site-settings'
import { requireAdminPage } from './guard'
import AdminNav from './AdminNav'

export const metadata = { title: 'Admin | Expunge', robots: { index: false, follow: false } }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage()
  const site = await getSiteSettings()
  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#111827]">
      <AnnouncementBar text={site.announcement} />
      <header className="bg-white border-b border-[#E5E7EB] px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/admin"><ExpungeLogo variant="primary" width={140} height={35} /></Link>
          <span className="text-xs bg-[#0D1B2E] text-white px-2 py-0.5 rounded-full">Admin</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden sm:inline text-[#6B7280]">{user.full_name || user.email}</span>
          <Link href="/account" className="text-[#6B7280] hover:text-[#111827] transition">My account</Link>
          <SignOutButton />
        </div>
      </header>
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 flex flex-col md:flex-row gap-8">
        <AdminNav />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  )
}
