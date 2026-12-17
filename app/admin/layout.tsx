import { AdminNavbar } from '@/components/admin/AdminNavbar'
import { requirePortalRole } from '@/lib/supabase/require-role'
export const metadata = { title: 'Administration Console | Campus Service Platform' }
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requirePortalRole(['ADMIN'])
  return <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
    <AdminNavbar />
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">{children}</main>
  </div>
}
