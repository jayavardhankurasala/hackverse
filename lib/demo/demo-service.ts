import { createClient } from '@/lib/supabase/client'
import { assignRequestStaff, updateRequestByAdmin } from '@/actions/admin'
import { startWorkOnRequest, resolveRequest } from '@/actions/staff'
import { addComment } from '@/actions/comments'
import { submitRequestRating } from '@/actions/ratings'
import type { DemoUser, DemoRequest, DemoComment, DemoActivityLog, ServiceCategory, RequestPriority } from './types'

const anonymous: DemoUser = { id: '', name: 'Signed out', email: '', role: 'STUDENT' }
let current: DemoUser = anonymous
let users: DemoUser[] = []
let requests: DemoRequest[] = []
let comments: DemoComment[] = []
let logs: DemoActivityLog[] = []
let pending: Promise<void> | null = null
let started = false
function notify() { if (typeof window !== 'undefined') window.dispatchEvent(new Event('demo-data-changed')) }
function start() {
  if (typeof window !== 'undefined' && !started) { started = true; void syncRequestsFromSupabase() }
}
export async function syncRequestsFromSupabase(): Promise<void> {
  if (typeof window === 'undefined') return
  if (pending) return pending
  pending = (async () => {
    const db = createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) { current = anonymous; users = []; requests = []; comments = []; logs = []; return }
    const [profiles, tickets, commentRows, logRows] = await Promise.all([
      db.from('profiles').select('*, departments(name)'),
      db.from('service_requests').select('*').order('created_at', { ascending: false }),
      db.from('request_comments').select('*').order('created_at'),
      db.from('activity_logs').select('*').order('created_at'),
    ])
    if (profiles.error || tickets.error) throw new Error(profiles.error?.message || tickets.error?.message)
    users = (profiles.data || []).map((p: any) => ({
      id: p.user_id, name: p.full_name, email: p.email, role: p.role,
      studentId: p.roll_number || p.student_id, employeeId: p.student_id,
      department: p.departments?.name, year: p.year, avatarUrl: p.avatar_url,
    }))
    current = users.find(u => u.id === user.id) || anonymous
    const byId = new Map(users.map(u => [u.id, u]))
    requests = (tickets.data || []).map((r: any) => ({
      id: r.id, ticketNumber: r.ticket_number, title: r.title, description: r.description,
      category: r.category as ServiceCategory, priority: r.priority as RequestPriority, status: r.status,
      location: r.location || '', building: r.building || '', room: r.room_number || '',
      studentId: r.created_by, studentName: byId.get(r.created_by)?.name || 'Student',
      assignedStaffId: r.assigned_to || undefined, assignedStaffName: byId.get(r.assigned_to)?.name,
      department: r.category, createdAt: r.created_at, updatedAt: r.updated_at,
      assignedAt: r.assigned_at, resolvedAt: r.resolved_at, closedAt: r.closed_at,
      resolutionNote: r.resolution_note, resolutionImageUrl: r.resolution_attachment_url,
    }))
    comments = (commentRows.data || []).map((r: any) => ({
      id: r.id, requestId: r.request_id, userId: r.user_id, authorName: byId.get(r.user_id)?.name || 'User',
      authorRole: byId.get(r.user_id)?.role || 'STUDENT', content: r.comment, createdAt: r.created_at,
    }))
    logs = (logRows.data || []).map((r: any) => ({
      id: r.id, requestId: r.request_id, action: r.action,
      userName: byId.get(r.user_id)?.name || 'System', timestamp: r.created_at,
    }))
  })().catch(err => { console.error('Failed to load campus data', err); requests = []; comments = []; logs = [] })
    .finally(() => { pending = null; notify() })
  return pending
}
export function getCurrentDemoUser() { start(); return current }
export function getAllDemoUsers() { start(); return users }
export function getDemoRequests() { start(); return requests }
export function getDemoRequestById(id: string) { return getDemoRequests().find(r => r.id === id || r.ticketNumber === id) || null }
export function getStudentRequests(id: string) { return getDemoRequests().filter(r => r.studentId === id) }
export function getStaffAssignedRequests(id: string) { return getDemoRequests().filter(r => r.assignedStaffId === id) }
export function getDepartmentRequests(name: string) { return getDemoRequests().filter(r => r.category === name) }
export function getDemoStaffDomain(_id?: string) { return current.department || 'IT Support' }
export function setDemoStaffDomain(_id?: string, _domain?: string) { notify() }
export function getPriorityQueue() {
  const weights = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 }
  return [...getDemoRequests()].sort((a,b) => weights[b.priority] - weights[a.priority] || Date.parse(b.createdAt) - Date.parse(a.createdAt))
}
export function getDemoComments(id: string) { return comments.filter(c => c.requestId === id) }
export function getDemoLogs(id: string) { return logs.filter(c => c.requestId === id) }
async function mutate(action: () => Promise<{ error?: string } | void>) {
  try {
    const result = await action()
    if (result?.error) throw new Error(result.error)
    if (pending) await pending
    await syncRequestsFromSupabase()
    return true
  } catch (err) {
    window.alert(err instanceof Error ? err.message : 'The operation failed. Please try again.')
    return false
  }
}
export function assignDemoRequest(id: string, staffId: string) { const person = users.find(u => u.role === 'STAFF' && (u.id === staffId || u.name === staffId)); if (!person) return Promise.resolve(false); return mutate(() => assignRequestStaff(id, person.id)) }
export function startWorkDemoRequest(id: string, _name: string) { return mutate(() => startWorkOnRequest(id)) }
export function resolveDemoRequest(id: string, note: string, _name: string) {
  const form = new FormData(); form.set('requestId', id); form.set('resolutionNote', note)
  return mutate(() => resolveRequest(form))
}
export function closeDemoRequest(id: string, _name: string) { return mutate(() => updateRequestByAdmin({ requestId: id, status: 'CLOSED' })) }
export function addDemoComment(id: string, text: string, _name: string, _role?: string) {
  const form = new FormData(); form.set('requestId', id); form.set('comment', text)
  return mutate(() => addComment(form))
}
export function rateDemoRequest(id: string, rating: number, feedback?: string, _userId?: string) {
  return mutate(() => submitRequestRating({ requestId: id, rating, feedback }))
}
// Public landing page may link to portals, but cannot switch authenticated identities.
export function setCurrentDemoUser(_id: string) { return current }
export function isLocalDemoMode() { return false }
export function createDemoRequest(_data: unknown): never { throw new Error('Please sign in to submit a request.') }
