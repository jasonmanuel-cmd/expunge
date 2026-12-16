import { redirect } from 'next/navigation'
import { getSessionUser, type SessionUser } from '@/lib/auth'
import { isAdmin } from '@/lib/admin'

/**
 * Every admin page calls this. The layout checks too, but a layout isn't
 * re-run on every navigation, so the page check is the one that counts.
 */
export async function requireAdminPage(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) redirect('/login?redirect=/admin')
  if (!(await isAdmin(user.id))) redirect('/dashboard')
  return user
}
