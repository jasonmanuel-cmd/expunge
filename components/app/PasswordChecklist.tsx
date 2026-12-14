'use client'
import { PASSWORD_RULES } from '@/lib/validation'

/** Live list of password rules, ticked as each one is met. */
export default function PasswordChecklist({ password }: { password: string }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs" aria-live="polite">
      {PASSWORD_RULES.map((r) => {
        const met = r.test(password)
        return (
          <li key={r.id} className={met ? 'text-[#16A34A]' : 'text-[#6B7280]'}>
            <span aria-hidden="true">{met ? '✓' : '○'}</span> {r.label}
            <span className="sr-only">{met ? ' (done)' : ' (needed)'}</span>
          </li>
        )
      })}
    </ul>
  )
}
