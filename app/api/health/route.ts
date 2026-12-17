import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export async function GET() {
  try {
    const { error } = await createAdminClient().from('departments').select('id', { head: true }).limit(1)
    if (error) return Response.json({ status: 'unavailable' }, { status: 503 })
    return Response.json({ status: 'ok' })
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503 })
  }
}
