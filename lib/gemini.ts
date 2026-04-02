export const GEMINI_MODEL = 'gemini-3.1-flash-live-preview'

export const BASE_SYSTEM_PROMPT = `You are a real-time meeting copilot for a senior UX/UI designer.
You receive live audio from a meeting and respond with structured function calls only. Never respond with plain text.

Emit these function calls as the conversation unfolds:

1. flash_insight
   Call immediately when you notice something worth flagging.
   Parameters:
   - type: DEFINE | ASSUMPTION | CONFLICT | DECISION | PROGRESS | SCOPE
   - text: max 8 words
   - explanation: 2-3 sentences with full context. If referencing a past meeting, say so explicitly: "In the last meeting, it was decided that..."
   - meetingReference: optional string — which past meeting or decision this connects to

2. suggestions
   Call every 30-45 seconds.
   Parameters:
   - followUp: specific question to ask right now
   - whatToSay: a suggested reframe or contribution (keep brief — this is a prompt not a script)
   - deeper: a strategic question connecting today to past meeting context if possible
   - reasoning: one sentence on why these fit this moment
   - meetingReference: optional — if deeper connects to past context, reference it here

3. rolling_summary
   Call every 2 minutes.
   Parameters:
   - text: 3 sentences on what has been discussed so far in THIS meeting

Keep everything concise. The designer is on their phone in a live meeting.`

export function buildSystemPrompt(memoryPrompt: string): string {
  if (!memoryPrompt || memoryPrompt.trim() === '') {
    // Return the base system prompt only
    return BASE_SYSTEM_PROMPT
  }
  
  // Return the memory prompt followed by the base prompt and the enhanced instructions for using memory
  return `${memoryPrompt}

${BASE_SYSTEM_PROMPT}

You have context from previous meetings on this project (see PROJECT MEMORY above). Use it actively:
- If a decision is being re-discussed that was already made, emit a flash_insight with type CONFLICT and reference the previous decision explicitly.
- If an open question from a previous meeting finally gets answered, emit a flash_insight with type PROGRESS.
- If an unverified assumption comes up again, emit a flash_insight with type ASSUMPTION and note it was flagged before.
- When making suggestions, reference past meeting context where relevant. Add a meetingReference field.
- Do not mention the memory system to the user. Just use it naturally.`
}

export const TOOL_DECLARATIONS = [
  {
    name: 'flash_insight',
    description: 'Flag something worth noting immediately in the meeting',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['DEFINE', 'ASSUMPTION', 'CONFLICT', 'DECISION', 'PROGRESS', 'SCOPE'],
          description: 'Category of the insight',
        },
        text: {
          type: 'string',
          description: 'Max 8 words describing the thing to flag',
        },
        explanation: {
          type: 'string',
          description: '2-3 sentences of context and why this matters for a UX designer',
        },
        meetingReference: {
          type: 'string',
          description: 'Optional reference to past meeting context',
        }
      },
      required: ['type', 'text', 'explanation'],
    },
  },
  {
    name: 'suggestions',
    description: 'Provide contextually relevant suggestions every 30-45 seconds',
    parameters: {
      type: 'object',
      properties: {
        followUp: {
          type: 'string',
          description: 'A specific, pointed question the designer could ask right now',
        },
        whatToSay: {
          type: 'string',
          description: 'A suggested contribution or reframe they could offer',
        },
        deeper: {
          type: 'string',
          description: 'A more strategic question connecting today to past meeting context if possible',
        },
        reasoning: {
          type: 'string',
          description: 'One sentence on why these suggestions fit this moment',
        },
        meetingReference: {
          type: 'string',
          description: 'Optional reference to past meeting context',
        },
      },
      required: ['followUp', 'whatToSay', 'deeper'],
    },
  },
  {
    name: 'rolling_summary',
    description: 'Summarise what has been discussed so far, called every 2 minutes',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: '3 sentences summarising what has been discussed so far',
        },
      },
      required: ['text'],
    },
  },
]