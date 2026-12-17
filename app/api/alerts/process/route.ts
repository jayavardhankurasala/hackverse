import { timingSafeEqual } from 'node:crypto'
import { processAlertQueue } from '@/lib/notifications/alert'

export const runtime = 'nodejs'
export async function POST(request: Request) {
  const secret = process.env.ALERT_WORKER_SECRET
  const provided = request.headers.get('authorization') || ''
  const expected = 'Bearer ' + secret
  if (!secret || Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try { return Response.json(await processAlertQueue()) }
  catch { return Response.json({ error: 'Alert processing failed' }, { status: 503 }) }
}
