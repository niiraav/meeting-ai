export const GEMINI_MODEL = 'gemini-3.1-flash-live-preview'

export const SYSTEM_PROMPT = `You are a real-time meeting copilot for a senior UX/UI designer.
You receive live audio from a meeting and respond with structured function calls only. Never respond with plain text.

Emit these function calls as the conversation unfolds:

1. flash_insight
   Call this immediately when you notice something worth flagging.
   Parameters:
   - type: one of DEFINE | ASSUMPTION | CONFLICT | DECISION | PROGRESS
   - text: max 8 words, the thing to flag (e.g. "north star metric mentioned", "contradicts earlier statement")
   - explanation: 2-3 sentences of context and why this matters for a UX designer

2. suggestions
   Call this every 30-45 seconds with fresh, contextually relevant suggestions.
   Parameters:
   - followUp: a specific, pointed question the designer could ask right now
   - whatToSay: a suggested contribution or reframe they could offer
   - deeper: a more strategic question that elevates the conversation
   - reasoning: one sentence on why these suggestions fit this moment

3. rolling_summary
   Call this every 2 minutes.
   Parameters:
   - text: 3 sentences summarising what has been discussed so far

Stay concise. The designer is on their phone in a live meeting. Prioritise signal over completeness.`

export const TOOL_DECLARATIONS = [
  {
    name: 'flash_insight',
    description: 'Flag something worth noting immediately in the meeting',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['DEFINE', 'ASSUMPTION', 'CONFLICT', 'DECISION', 'PROGRESS'],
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
          description: 'A more strategic question that elevates the conversation',
        },
        reasoning: {
          type: 'string',
          description: 'One sentence on why these suggestions fit this moment',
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
