import { createAdminClient } from '@/lib/supabase/admin'
export interface AutoAssignmentResult {
  assignedTo: string
  staffName: string
  staffEmail: string
  departmentName: string
  activeWorkload: number
  resolvedCount: number
  reason: string
}
export async function autoAssignTicket(ticket: { id: string; category: string; priority?: string; title?: string; description?: string }): Promise<AutoAssignmentResult> {
  const db = createAdminClient()
  const { data: dept, error: deptError } = await db.from('departments').select('id,name').eq('name', ticket.category).maybeSingle()
  if (deptError || !dept) throw new Error('Department unavailable; request remains submitted.')
  const { data: staff, error } = await db.from('profiles').select('user_id,full_name,email')
    .eq('role', 'STAFF').eq('department_id', dept.id).order('user_id')
  if (error || !staff?.length) throw new Error('No staff available for this department.')
  const candidates = await Promise.all(staff.map(async person => {
    const { count, error: countError } = await db.from('service_requests')
      .select('id', { count: 'exact', head: true }).eq('assigned_to', person.user_id).in('status', ['ASSIGNED','IN_PROGRESS'])
    if (countError) throw new Error(countError.message)
    return { ...person, workload: count || 0 }
  }))
  candidates.sort((a,b) => a.workload - b.workload)
  const selected = candidates[0]
  const { data: updated, error: updateError } = await db.from('service_requests').update({
    assigned_to: selected.user_id, assigned_at: new Date().toISOString(), status: 'ASSIGNED',
    department_id: dept.id, ai_department: dept.id
  }).eq('id', ticket.id).eq('status', 'SUBMITTED').select('id').maybeSingle()
  if (updateError || !updated) throw new Error(updateError?.message || 'Request already assigned.')
  await db.from('activity_logs').insert({ request_id: ticket.id, action: 'Automatic assignment to ' + selected.full_name })
  return { assignedTo: selected.user_id, staffName: selected.full_name, staffEmail: selected.email,
    departmentName: dept.name, activeWorkload: selected.workload, resolvedCount: 0,
    reason: 'Assigned to the available department staff member with the fewest active tickets.' }
}
