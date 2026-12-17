import { StaffPortalShell } from '@/components/staff/StaffPortalShell'
import { requirePortalRole } from '@/lib/supabase/require-role'
export const metadata = { title: 'Staff Portal | Campus Service Platform' }
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  await requirePortalRole(['STAFF', 'ADMIN'])
  return <StaffPortalShell>{children}</StaffPortalShell>
}
