import { redirect } from 'next/navigation'
import { createClient } from './server'

export async function requirePortalRole(allowed: ('STUDENT' | 'STAFF' | 'ADMIN')[]) {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await db.from('profiles').select('role').eq('user_id', user.id).maybeSingle()
  const role = profile?.role
  if (!role || !['STUDENT', 'STAFF', 'ADMIN'].includes(role)) redirect('/login?error=profile')
  if (!allowed.includes(role)) redirect('/' + role.toLowerCase() + '/dashboard')
  return { user, role }
}
