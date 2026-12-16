'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/firms', label: 'Firms' },
  { href: '/admin/plans', label: 'Plans' },
  { href: '/admin/settings', label: 'Site settings' },
  { href: '/admin/activity', label: 'Activity log' },
]

export default function AdminNav() {
  const pathname = usePathname()
  return (
    <nav className="md:w-48 shrink-0 flex md:flex-col gap-1 overflow-x-auto">
      {LINKS.map((l) => {
        const active = l.href === '/admin' ? pathname === '/admin' : pathname.startsWith(l.href)
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`px-3 py-2 rounded-lg text-sm whitespace-nowrap transition ${
              active ? 'bg-white border border-[#E5E7EB] font-semibold text-[#111827]' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
