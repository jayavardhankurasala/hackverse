'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

export async function createServiceRequest(formData: FormData) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'Authentication required. Please sign in to submit a service request.' }
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('user_id', user.id).maybeSingle()
  if (profile?.role !== 'STUDENT') return { error: 'Only students can submit requests.' }
  const schema = z.object({
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(10).max(5000),
    category: z.enum(['IT Support', 'Electrical', 'Plumbing', 'Maintenance', 'Hostel', 'Transport', 'Cleaning', 'Administration']),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    location: z.string().trim().min(1).max(200),
    building: z.string().trim().min(1).max(100),
    roomNumber: z.string().trim().max(50),
  })
  const parsed = schema.safeParse(Object.fromEntries(
    ['title','description','category','priority','location','building','roomNumber'].map(k => [k, formData.get(k) || ''])
  ))
  if (!parsed.success) return { error: 'Please check the request fields and try again.' }
  const { title, description, category, location, building, roomNumber } = parsed.data
  let priority = parsed.data.priority

  // File upload
  const file = formData.get('image') as File | null
  let fileUrl = null
  let fileName = null
  let fileType = null

  if (file && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) {
      return { error: 'Attachment size exceeds maximum limit of 5MB' }
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { error: 'Only JPEG, PNG and WebP images are supported.' }
    // Escalate possible hazards for human review; never downgrade the reported priority.
    const { inspectRequestImage } = await import('@/lib/ai/image-inspection')
    const inspection = await inspectRequestImage(file)
    if (inspection?.possibleHazard) priority = 'CRITICAL'
    const fileExt = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
    fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${fileExt}`
    fileType = file.type

    try {
      const { error: uploadError } = await supabase.storage
        .from('request-attachments')
        .upload(`public/${fileName}`, file, {
          cacheControl: '3600',
          upsert: false,
        })

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('request-attachments')
          .getPublicUrl(`public/${fileName}`)
        fileUrl = publicUrl
      } else {
        return { error: 'Attachment upload failed. Please try again.' }
      }
    } catch (storageErr: any) {
      return { error: 'Attachment upload failed. Please try again.' }
    }
  }

  // Generate date-based sequential ticket number: DDMMYYYY-N
  const now = new Date()
  const day = String(now.getDate()).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const year = String(now.getFullYear())
  const datePrefix = `${day}${month}${year}` // e.g. "03102026"

  let ticketNumber: string
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const { data, error } = await createAdminClient().rpc('get_next_ticket_number', { p_date_prefix: datePrefix })
    if (error || !data) return { error: 'Unable to allocate a ticket number. Please try again.' }
    ticketNumber = data
  } catch {
    return { error: 'Ticket numbering is unavailable. Please try again.' }
  }

  // Exact 1-to-1 department linkage
  let departmentId: string | null = null
  try {
    const { data: dept } = await supabase
      .from('departments')
      .select('id')
      .ilike('name', category.trim())
      .maybeSingle()
    if (dept) {
      departmentId = dept.id
    }
  } catch {}

  const aiCategory = String(formData.get('aiCategory') || '').slice(0, 100) || null
  const rawAiPriority = formData.get('aiPriority')
  const aiPriority = typeof rawAiPriority === 'string' && ['LOW','MEDIUM','HIGH','CRITICAL'].includes(rawAiPriority) ? rawAiPriority : null
  const aiSummary = String(formData.get('aiSummary') || '').slice(0, 500) || null

  const { data: request, error } = await supabase
    .from('service_requests')
    .insert([
      {
        ticket_number: ticketNumber,
        title,
        description,
        category,
        department_id: departmentId,
        priority,
        location,
        building,
        room_number: roomNumber,
        created_by: user.id,
        status: 'SUBMITTED',
        ai_category: aiCategory,
        ai_priority: aiPriority,
        ai_summary: aiSummary,
      },
    ])
    .select()
    .single()

  if (error) {
    return { error: error.message }
  }

  // Concurrently log activity and save attachment (if present)
  const postTasks: PromiseLike<any>[] = [
    supabase.from('activity_logs').insert([
      {
        request_id: request.id,
        user_id: user.id,
        action: 'Request created',
      },
    ]),
  ]

  if (fileUrl && file) {
    postTasks.push(
      supabase.from('request_attachments').insert([
        {
          request_id: request.id,
          file_url: fileUrl,
          file_name: file.name,
          file_type: fileType,
          uploaded_by: user.id,
        },
      ])
    )
  }

  await Promise.all(postTasks)

  // AI Smart Staff Auto-Assignment Engine & Critical Hazard Alerts
  try {
    const { autoAssignTicket } = await import('@/lib/ai/auto-assign')
    const assignResult = await autoAssignTicket({
      id: request.id,
      category,
      priority,
      title,
      description,
    })

    // Real-Time Critical Hazard Alert (SMS / WhatsApp Webhook Simulation)
    if (priority === 'CRITICAL' || aiPriority === 'CRITICAL') {
      try {
        const { sendCriticalHazardAlert } = await import('@/lib/notifications/alert')
        await sendCriticalHazardAlert({
          ticketId: request.id,
          ticketNumber,
          title,
          description,
          category,
          building,
          room: roomNumber,
          priority: 'CRITICAL',
          assignedStaffName: assignResult?.staffName,
          assignedStaffEmail: assignResult?.staffEmail,
        })
      } catch (alertErr) {
        console.warn('Critical hazard alert dispatch notice:', alertErr)
      }
    }
  } catch (assignErr) {
    console.warn('Auto-assignment notice:', assignErr)
  }

  revalidatePath('/student/dashboard')
  revalidatePath('/student/requests')
  revalidatePath('/staff/dashboard')
  revalidatePath('/staff/requests')
  revalidatePath('/admin/dashboard')
  
  redirect(`/student/requests/${request.id}`)
}
