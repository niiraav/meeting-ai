export type FlashType = 'DEFINE' | 'ASSUMPTION' | 'CONFLICT' | 'DECISION' | 'PROGRESS' | 'SCOPE'

export type FlashInsight = {
  id: string
  type: FlashType
  text: string        // max 8 words — shown in the pill
  explanation: string // 2-3 sentences — shown when pill is tapped
  timestamp: number
  meetingReference?: string  // optional reference to past meeting context
}

export type Suggestion = {
  followUp: string    // question to ask right now
  whatToSay: string   // suggested contribution
  deeper: string      // connects to broader project thinking
  reasoning?: string  // why these were suggested
  meetingReference?: string  // optional reference to past meeting context
}

export type TranscriptLine = {
  id: string
  text: string
  timestamp: number
}

export type MeetingState = 'idle' | 'connecting' | 'recording' | 'stopping'

export type ActionItem = {
  id: string
  text: string
  done: boolean
}

export type Meeting = {
  id: string                    // e.g. "mtg_" + Date.now()
  date: string                  // ISO date string
  durationMinutes: number
  decisions: string[]
  openQuestions: string[]
  assumptions: string[]
  actionItems: ActionItem[]
  keyPeople: string[]
  blockers: string[]
  watchOut: string              // one AI-generated insight
  summary: string               // 2-3 sentence summary
  transcript: string            // full plain text transcript joined
}

export type Project = {
  id: string                    // e.g. "proj_" + Date.now()
  name: string
  createdAt: string             // ISO date string
  meetings: Meeting[]
}

export type MemoryBrief = {
  projectName: string
  meetingCount: number
  lastMeetingDate: string
  openQuestions: string[]        // unresolved across all meetings
  recentDecisions: string[]      // from last 2 meetings only
  unresolvedBlockers: string[]
  unverifiedAssumptions: string[]
  pendingActionItems: string[]   // done: false only
  lastMeetingSummary: string
  tokenEstimate: number          // rough estimate for debugging
}

export type AskResponse = {
  id: string
  question: string
  answer: string            // max 3 sentences
  timestamp: number
  meetingReference?: string // optional reference to meeting context
}