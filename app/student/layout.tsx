import { StudentPortalShell } from '@/components/student/StudentPortalShell'
import { requirePortalRole } from '@/lib/supabase/require-role'
export const metadata = { title: 'Student Portal | Campus Service Platform' }
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await requirePortalRole(['STUDENT', 'ADMIN'])
  return <StudentPortalShell>{children}</StudentPortalShell>
}
