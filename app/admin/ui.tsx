import Link from 'next/link'

export function fmtDate(v: string | null | undefined, withTime = false): string {
  if (!v) return '—'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  })
}

const ROLE_STYLES: Record<string, string> = {
  admin: 'bg-[#0D1B2E] text-white',
  partner: 'bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA]',
  consumer: 'bg-[#F3F4F6] text-[#374151]',
}
const ROLE_LABELS: Record<string, string> = { admin: 'Admin', partner: 'Firm', consumer: 'Client' }

export function RoleBadge({ role }: { role: string }) {
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ROLE_STYLES[role] ?? ROLE_STYLES.consumer}`}>
      {ROLE_LABELS[role] ?? role}
    </span>
  )
}

export function Pill({ tone, children }: { tone: 'green' | 'red' | 'amber' | 'gray'; children: React.ReactNode }) {
  const tones = {
    green: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    red: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    amber: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    gray: 'bg-[#F9FAFB] text-[#4B5563] border-[#E5E7EB]',
  }
  return <span className={`text-xs font-medium border px-2 py-0.5 rounded-full ${tones[tone]}`}>{children}</span>
}

export function Card({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
      {title && <h2 className="text-lg font-semibold mb-1">{title}</h2>}
      {description && <p className="text-[#6B7280] text-sm mb-5">{description}</p>}
      {children}
    </section>
  )
}

/** Previous / next links that keep the other query values. */
export function Pager({
  base,
  page,
  pages,
  params,
}: {
  base: string
  page: number
  pages: number
  params: Record<string, string | undefined>
}) {
  if (pages <= 1) return null
  const href = (p: number) => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
    sp.set('page', String(p))
    return `${base}?${sp.toString()}`
  }
  return (
    <div className="flex items-center justify-between mt-4 text-sm">
      {page > 1 ? <Link href={href(page - 1)} className="text-[#F97316] font-medium">← Previous</Link> : <span />}
      <span className="text-[#6B7280]">Page {page} of {pages}</span>
      {page < pages ? <Link href={href(page + 1)} className="text-[#F97316] font-medium">Next →</Link> : <span />}
    </div>
  )
}

export const inputClass =
  'w-full bg-white border border-[#D1D5DB] rounded-lg px-3 py-2.5 text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] transition'

export const buttonClass =
  'bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 transition px-4 py-2.5 rounded-lg text-sm font-bold text-white'

export const secondaryButtonClass =
  'border border-[#D1D5DB] hover:border-[#F97316] disabled:opacity-50 transition px-4 py-2.5 rounded-lg text-sm font-medium text-[#111827] bg-white'

export const dangerButtonClass =
  'border border-[#FCA5A5] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 transition px-4 py-2.5 rounded-lg text-sm font-medium bg-white'

/** "first-param" from Next's searchParams value. */
export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}
