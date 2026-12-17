import { createAdminClient } from '@/lib/supabase/admin'

export interface CriticalHazardAlertPayload {
  ticketId: string
  ticketNumber: string
  title: string
  description?: string
  category: string
  building: string
  room?: string
  priority: string
  assignedStaffName?: string
  assignedStaffPhone?: string
  assignedStaffEmail?: string
  isSafetyOverride?: boolean
}

export async function sendCriticalHazardAlert(payload: CriticalHazardAlertPayload) {
  const url = process.env.CRITICAL_ALERT_WEBHOOK_URL
  let status = 'NOT_CONFIGURED'
  if (url) {
    try {
      const endpoint = new URL(url)
      if (endpoint.protocol !== 'https:') throw new Error('HTTPS required')
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': payload.ticketId,
          ...(process.env.CRITICAL_ALERT_WEBHOOK_TOKEN
            ? { Authorization: 'Bearer ' + process.env.CRITICAL_ALERT_WEBHOOK_TOKEN } : {}),
        },
        body: JSON.stringify({ event: 'CRITICAL_HAZARD_ALERT', ...payload }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      })
      status = response.ok ? 'ACCEPTED_BY_WEBHOOK' : 'WEBHOOK_FAILED_' + response.status
    } catch {
      status = 'WEBHOOK_FAILED'
    }
  }
  try {
    const db = createAdminClient()
    const { error } = await db.from('activity_logs').insert({
      request_id: payload.ticketId,
      action: 'Critical alert: ' + status,
    })
    if (error) console.error('Critical alert audit failed:', error.message)
  } catch {
    console.error('Critical alert audit unavailable')
  }
  return { success: status === 'ACCEPTED_BY_WEBHOOK', status }
}
