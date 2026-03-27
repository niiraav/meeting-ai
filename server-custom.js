require('dotenv').config({ path: '.env.local' })

const { createServer } = require('http')
const { parse } = require('url')
const next = require('next')
const WebSocket = require('ws')
const { GoogleGenAI } = require('@google/genai')

const dev = process.env.NODE_ENV !== 'production'
const PORT = parseInt(process.env.PORT || '3000', 10)
const app = next({ dev })
const handle = app.getRequestHandler()

// ─── Gemini config ────────────────────────────────────────────────────────────

const GEMINI_MODEL = 'gemini-3.1-flash-live-preview'

const SYSTEM_PROMPT = `You are a real-time meeting copilot for a senior UX/UI designer.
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

const TOOL_DECLARATIONS = [
  {
    name: 'flash_insight',
    description: 'Flag something worth noting immediately in the meeting',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', description: 'One of: DEFINE, ASSUMPTION, CONFLICT, DECISION, PROGRESS' },
        text: { type: 'STRING', description: 'Max 8 words describing the thing to flag' },
        explanation: { type: 'STRING', description: '2-3 sentences of context and why this matters' },
      },
      required: ['type', 'text', 'explanation'],
    },
  },
  {
    name: 'suggestions',
    description: 'Provide contextually relevant suggestions every 30-45 seconds',
    parameters: {
      type: 'OBJECT',
      properties: {
        followUp: { type: 'STRING', description: 'A specific question the designer could ask right now' },
        whatToSay: { type: 'STRING', description: 'A suggested contribution or reframe they could offer' },
        deeper: { type: 'STRING', description: 'A more strategic question that elevates the conversation' },
        reasoning: { type: 'STRING', description: 'One sentence on why these suggestions fit this moment' },
      },
      required: ['followUp', 'whatToSay', 'deeper'],
    },
  },
  {
    name: 'rolling_summary',
    description: 'Summarise what has been discussed so far, called every 2 minutes',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: '3 sentences summarising what has been discussed' },
      },
      required: ['text'],
    },
  },
]

// ─── WebSocket handler (same logic as server.js) ──────────────────────────────

async function handleWsConnection(ws) {
  console.log('[server] Browser connected')
  let geminiSession = null
  let closed = false

  const sendToClient = (type, payload) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }))
    }
  }

  const handleGeminiMessage = (message) => {
    try {
      if (message?.setupComplete != null) {
        sendToClient('status', { state: 'ready' })
        return
      }

      const inputTranscript = message?.serverContent?.inputTranscription?.text
      if (inputTranscript?.trim()) {
        sendToClient('transcript', { text: inputTranscript.trim() })
      }

      const functionCalls = message?.toolCall?.functionCalls || []
      for (const fc of functionCalls) {
        const name = fc.name
        const args = fc.args || {}
        console.log(`[server] Function call: ${name}`, JSON.stringify(args).slice(0, 150))

        if (name === 'flash_insight') {
          sendToClient('flash_insight', {
            id: `fi_${Date.now()}_${Math.random().toString(36).slice(2)}`,
            type: args.type,
            text: args.text,
            explanation: args.explanation,
            timestamp: Date.now(),
          })
        } else if (name === 'suggestions') {
          sendToClient('suggestions', {
            followUp: args.followUp,
            whatToSay: args.whatToSay,
            deeper: args.deeper,
            reasoning: args.reasoning || '',
          })
        } else if (name === 'rolling_summary') {
          sendToClient('rolling_summary', { text: args.text })
        }

        if (geminiSession && fc.id) {
          try {
            geminiSession.sendToolResponse({
              functionResponses: [{ id: fc.id, name, response: { output: 'ok' } }],
            })
          } catch (e) {
            console.error('[server] Error sending tool response:', e)
          }
        }
      }

      const parts = message?.serverContent?.modelTurn?.parts || []
      for (const part of parts) {
        if (part.text?.trim()) {
          sendToClient('transcript', { text: part.text.trim() })
        }
      }
    } catch (err) {
      console.error('[server] Error handling Gemini message:', err)
    }
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    geminiSession = await ai.live.connect({
      model: GEMINI_MODEL,
      config: {
        responseModalities: ['AUDIO'],
        systemInstruction: SYSTEM_PROMPT,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        inputAudioTranscription: {},
      },
      callbacks: {
        onopen: () => console.log('[server] Gemini Live WebSocket opened — waiting for setupComplete'),
        onmessage: handleGeminiMessage,
        onerror: (error) => {
          console.error('[server] Gemini error:', error)
          sendToClient('status', { state: 'error', message: String(error?.message || error) })
        },
        onclose: (event) => {
          const code = event?.code ?? event
          const reason = event?.reason ? String(event.reason) : ''
          console.log(`[server] Gemini session closed — code: ${code} reason: ${reason || '(none)'}`)
          if (!closed) {
            reason
              ? sendToClient('status', { state: 'error', message: reason })
              : sendToClient('status', { state: 'idle' })
          }
        },
      },
    })
  } catch (err) {
    console.error('[server] Failed to connect to Gemini:', err)
    sendToClient('status', { state: 'error', message: 'Failed to connect to Gemini. Check your API key.' })
    ws.close()
    return
  }

  ws.on('message', async (data, isBinary) => {
    if (isBinary) {
      if (!geminiSession) return
      try {
        const base64 = Buffer.from(data).toString('base64')
        await geminiSession.sendRealtimeInput({ audio: { data: base64, mimeType: 'audio/pcm;rate=16000' } })
      } catch (err) {
        console.error('[server] Error forwarding audio:', err)
      }
    } else {
      try {
        const msg = JSON.parse(data.toString())
        if (msg.type === 'stop') {
          closed = true
          try { geminiSession?.close?.() } catch {}
          ws.close()
        } else if (msg.type === 'ask' && msg.text) {
          try { await geminiSession?.send?.({ text: msg.text }) } catch {}
        }
      } catch {}
    }
  })

  ws.on('close', () => {
    console.log('[server] Browser disconnected')
    closed = true
    try { geminiSession?.close?.() } catch {}
  })

  ws.on('error', (err) => console.error('[server] WebSocket error:', err))
}

// ─── Start unified server ─────────────────────────────────────────────────────

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true)
    handle(req, res, parsedUrl)
  })

  // WebSocket upgrade on path /ws
  const wss = new WebSocket.Server({ noServer: true })
  wss.on('connection', handleWsConnection)

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = parse(req.url)
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    } else {
      socket.destroy()
    }
  })

  server.listen(PORT, () => {
    console.log(`[server] Ready on http://localhost:${PORT}`)
    console.log(`[server] WebSocket on ws://localhost:${PORT}/ws`)
  })
})
