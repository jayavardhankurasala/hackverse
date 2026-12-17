import { retryDelaySeconds } from '@/lib/workflow/rules'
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

export async function processAlertQueue(requestId?: string) {
  const db = createAdminClient()
  const url = process.env.CRITICAL_ALERT_WEBHOOK_URL
  if (!url) return { processed: 0, configured: false }
  const endpoint = new URL(url)
  if (endpoint.protocol !== 'https:') throw new Error('Alert endpoint must use HTTPS')
  const { data: rows, error } = await db.rpc('claim_alerts', { p_request_id: requestId || null })
  if (error) throw new Error(error.message)
  let processed = 0
  for (const row of rows || []) {
    let failure: string | null = null
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': row.request_id,
          ...(process.env.CRITICAL_ALERT_WEBHOOK_TOKEN ? { Authorization: 'Bearer ' + process.env.CRITICAL_ALERT_WEBHOOK_TOKEN } : {}) },
        body: JSON.stringify({ event: 'CRITICAL_HAZARD_ALERT', ...row.payload }),
      })
      if (!response.ok) failure = 'HTTP ' + response.status
    } catch { failure = 'Webhook request failed' }
    const update = failure
      ? { last_error: failure, lease_until: null, next_attempt_at: new Date(Date.now() + retryDelaySeconds(row.attempts) * 1000).toISOString() }
      : { delivered_at: new Date().toISOString(), lease_until: null, last_error: null }
    const { error: updateError } = await db.from('alert_outbox').update(update).eq('request_id', row.request_id).eq('attempts', row.attempts)
    if (updateError) throw new Error(updateError.message)
    if (!failure) processed++
  }
  return { processed, configured: true }
}

export async function sendCriticalHazardAlert(payload: CriticalHazardAlertPayload) {
  const db = createAdminClient()
  const { error } = await db.from('alert_outbox').upsert(
    { request_id: payload.ticketId, payload }, { onConflict: 'request_id', ignoreDuplicates: true }
  )
  if (error) throw new Error(error.message)
  return processAlertQueue(payload.ticketId)
}
