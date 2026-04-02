import { NextResponse } from 'next/server'
import { addMeetingToProject } from '@/lib/projects'
import { Meeting } from '@/types'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { projectId, meeting } = body

    if (!projectId || !meeting) {
      return NextResponse.json(
        { error: 'projectId and meeting are required' },
        { status: 400 }
      )
    }

    // Ensure the meeting has required fields
    const validatedMeeting: Meeting = {
      id: meeting.id || `mtg_${Date.now()}`,
      date: meeting.date || new Date().toISOString(),
      durationMinutes: meeting.durationMinutes || 0,
      decisions: Array.isArray(meeting.decisions) ? meeting.decisions : [],
      openQuestions: Array.isArray(meeting.openQuestions)
        ? meeting.openQuestions.filter(
            (q: string) => q && !q.includes('undefined')
          )
        : [],
      assumptions: Array.isArray(meeting.assumptions)
        ? meeting.assumptions.filter((a: string) => a && !a.includes('undefined'))
        : [],
      actionItems: Array.isArray(meeting.actionItems)
        ? meeting.actionItems.map((item: any) => ({
            id: item.id || `ai_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            text: item.text || '',
            done: item.done === true,
          }))
        : [],
      keyPeople: Array.isArray(meeting.keyPeople) ? meeting.keyPeople : [],
      blockers: Array.isArray(meeting.blockers) ? meeting.blockers.filter((b: string) => b && !b.includes('undefined')) : [],
      watchOut: meeting.watchOut || '',
      summary: meeting.summary || '',
      transcript: meeting.transcript || '',
    }

    // Remove any empty string action items (from the AI response)
    validatedMeeting.actionItems = validatedMeeting.actionItems.filter(
      (item) => item.text.trim() !== ''
    )

    // Add the meeting to the project
    addMeetingToProject(projectId, validatedMeeting)

    return NextResponse.json({ success: true, meetingId: validatedMeeting.id })
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err)
    console.error('[debrief/save] Error:', message)
    return NextResponse.json(
      { error: 'Failed to save meeting', detail: message },
      { status: 500 }
    )
  }
}
