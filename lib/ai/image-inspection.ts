import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'

const resultSchema = z.object({
  possibleHazard: z.boolean(),
  observations: z.array(z.string().max(200)).max(8),
  uncertain: z.boolean(),
})

// Advisory only. Image observations cannot establish that a location is safe.
export async function inspectRequestImage(file: File) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  if (!key) return null
  try {
    const ai = new GoogleGenAI({ apiKey: key })
    const data = Buffer.from(await file.arrayBuffer()).toString('base64')
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash-lite',
      contents: [{ role: 'user', parts: [
        { text: 'Inspect this campus maintenance photo for visible possible hazards. Return JSON with possibleHazard (boolean), observations (short strings), uncertain (boolean). Describe only visible evidence. Do not declare a scene safe.' },
        { inlineData: { mimeType: file.type, data } },
      ] }],
      config: { responseMimeType: 'application/json', abortSignal: AbortSignal.timeout(10000) },
    })
    const parsed = resultSchema.safeParse(JSON.parse(response.text || '{}'))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
