import { NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { addMeetingToProject } from '@/lib/projects'
import { Meeting } from '@/types'

const SYSTEM_PROMPT = `You are analysing a meeting transcript for a UX/UI designer.
Extract the following and respond ONLY with valid JSON matching this exact structure:
{
  "decisions": [],
  "openQuestions": [],
  "assumptions": [],
  "actionItems": [],
  "keyPeople": [],
  "blockers": [],
  "watchOut": "",
  "summary": ""
}

Rules:
- decisions: concrete decisions made, each a clear statement
- openQuestions: questions raised but not clearly answered
- assumptions: unverified assumptions stated as facts
- actionItems: specific tasks with owner if mentioned, e.g. "Sarah: share wireframes"
- keyPeople: names mentioned
- blockers: things blocking progress
- watchOut: single most important thing to watch — one sentence
- summary: 2-3 sentence plain summary of what happened
- Keep each item concise. Maximum 10 items per array. If nothing found, return empty array.
- Respond ONLY with valid JSON, no markdown, no code fences, no extra text.`

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { projectId, transcript, durationMinutes } = body

    if (!projectId || !transcript) {
      return NextResponse.json({ error: 'projectId and transcript are required' }, { status: 400 })
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY not configured' }, { status: 500 })
    }

    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' })

    const prompt = `${SYSTEM_PROMPT}

Transcript:
${transcript}`

    const result = await model.generateContent(prompt)
    const response = await result.response
    let text = response.text()

    // Strip markdown code fences if present
    text = text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')

    const extracted = JSON.parse(text)

    const actionItemsRaw = Array.isArray(extracted.actionItems) ? extracted.actionItems : []
    const actionItems = actionItemsRaw.slice(0, 10).map((item: string, idx: number) => ({
      id: `ai_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${idx}`,
      text: item,
      done: false,
    }))

    const meeting: Meeting = {
      id: `mtg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      date: new Date().toISOString(),
      durationMinutes: durationMinutes || 0,
      decisions: Array.isArray(extracted.decisions) ? extracted.decisions.slice(0, 10) : [],
      openQuestions: Array.isArray(extracted.openQuestions) ? extracted.openQuestions.slice(0, 10) : [],
      assumptions: Array.isArray(extracted.assumptions) ? extracted.assumptions.slice(0, 10) : [],
      actionItems,
      keyPeople: Array.isArray(extracted.keyPeople) ? extracted.keyPeople : [],
      blockers: Array.isArray(extracted.blockers) ? extracted.blockers : [],
      watchOut: extracted.watchOut || '',
      summary: extracted.summary || '',
      transcript,
    }

    addMeetingToProject(projectId, meeting)

    return NextResponse.json(meeting)
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err)
    console.error('[debrief/generate] Error:', message)
    return NextResponse.json(
      { error: 'Failed to generate debrief', detail: message },
      { status: 500 }
    )
  }
}
