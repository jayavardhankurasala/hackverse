'use server'

import { createClient } from '@/lib/supabase/server'
import { analyzeRequestText, AIRecommendation } from '@/lib/ai/groq'

export async function requestAIAnalysis(params: {
  title: string
  description: string
  location?: string
  currentCategory?: string
  currentPriority?: string
  attachmentName?: string
  attachmentType?: string
}): Promise<{ success: boolean; data?: AIRecommendation; error?: string }> {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { success: false, error: 'Please sign in to analyze a request.' }

  if (!params.title || params.title.trim().length < 3 || params.title.length > 160) {
    return { success: false, error: 'Please enter a title of at least 3 characters before analyzing with AI.' }
  }

  if (!params.description || params.description.trim().length < 5 || params.description.length > 5000) {
    return { success: false, error: 'Please provide more details in description before analyzing with AI.' }
  }

  return await analyzeRequestText(params)
}
