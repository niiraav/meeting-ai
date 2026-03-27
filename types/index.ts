export type FlashType = 'DEFINE' | 'ASSUMPTION' | 'CONFLICT' | 'DECISION' | 'PROGRESS'

export type FlashInsight = {
  id: string
  type: FlashType
  text: string        // max 8 words — shown in the pill
  explanation: string // 2-3 sentences — shown when pill is tapped
  timestamp: number
}

export type Suggestion = {
  followUp: string    // question to ask right now
  whatToSay: string   // suggested contribution
  deeper: string      // connects to broader project thinking
  reasoning?: string  // why these were suggested
}

export type TranscriptLine = {
  id: string
  text: string
  timestamp: number
}

export type MeetingState = 'idle' | 'connecting' | 'recording' | 'stopping'
