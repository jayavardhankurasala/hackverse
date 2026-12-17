export type TicketStatus = 'SUBMITTED' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'
export function canStaffTransition(role: string, assigned: string | null, userId: string, from: string, to: string) {
  if (role !== 'ADMIN' && (role !== 'STAFF' || assigned !== userId)) return false
  return (from === 'ASSIGNED' && (to === 'IN_PROGRESS' || to === 'RESOLVED')) ||
    (from === 'IN_PROGRESS' && to === 'RESOLVED')
}
export function retryDelaySeconds(attempt: number) {
  return Math.min(3600, 30 * 2 ** Math.max(0, Math.min(attempt, 8)))
}
