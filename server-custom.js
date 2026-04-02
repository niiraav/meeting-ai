require('dotenv').config({ path: '.env.local' })

const { createServer } = require('http')
const { parse } = require('url')
const next = require('next')
const WebSocket = require('ws')
const { GoogleGenAI } = require('@google/genai')

// Include the memory and project utilities with CommonJS require (copy functions manually here)
const fs = require('fs')
const path = require('path')

// Load projects utility functions (need to replicate inside this file)
const DATA_DIR = path.join(process.cwd(), 'data', 'projects')

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
}

function getProject(id) {
  ensureDir()
  const filePath = path.join(DATA_DIR, `${id}.json`)
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf-8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/**
 * Checks if two strings share more than 4 consecutive words
 */
function hasConsecutiveWordsOverlap(str1, str2, minOverlap = 4) {
  const words1 = str1.toLowerCase().split(/\s+/).filter(w => w.length >= 3); // Skip very short words
  const words2 = str2.toLowerCase().split(/\s+/).filter(w => w.length >= 3);

  for (let i = 0; i <= words1.length - minOverlap; i++) {
    const subseq = words1.slice(i, i + minOverlap);
    for (let j = 0; j <= words2.length - minOverlap; j++) {
      const subseq2 = words2.slice(j, j + minOverlap);
      if (subseq.every(word => subseq2.includes(word))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deduplicates items based on similarity
 */
function deduplicateBySimilarity(items) {
  const uniqueItems = [];
  for (const item of items) {
    if (!uniqueItems.some(unique => hasConsecutiveWordsOverlap(item, unique))) {
      uniqueItems.push(item);
    }
  }
  return uniqueItems;
}

/**
 * Builds a memory brief from project data with prioritized compression
 */
function buildMemoryBrief(project) {
  const meetings = project.meetings;
  const meetingCount = meetings.length;

  if (meetingCount === 0) {
    return {
      projectName: project.name,
      meetingCount: 0,
      lastMeetingDate: '',
      openQuestions: [],
      recentDecisions: [],
      unresolvedBlockers: [],
      unverifiedAssumptions: [],
      pendingActionItems: [],
      lastMeetingSummary: '',
      tokenEstimate: 0
    };
  }

  // Collect items from all meetings
  let allOpenQuestions = [];
  let allRecentDecisions = [];
  let allUnresolvedBlockers = [];
  let allUnverifiedAssumptions = [];
  let allPendingActionItems = [];

  // Process meetings in reverse chronological order (most recent first)
  const reversedMeetings = [...meetings].reverse();

  // Collect open questions from all meetings
  for (const meeting of meetings) {
    allOpenQuestions = allOpenQuestions.concat(meeting.openQuestions || []);
  }

  // Take decisions from only the last 2 meetings
  const recentMeetingCount = Math.min(2, reversedMeetings.length);
  for (let i = 0; i < recentMeetingCount; i++) {
    allRecentDecisions = allRecentDecisions.concat(reversedMeetings[i].decisions || []);
  }

  // Collect blockers from all meetings
  for (const meeting of meetings) {
    allUnresolvedBlockers = allUnresolvedBlockers.concat(meeting.blockers || []);
  }

  // Collect assumptions from all meetings
  for (const meeting of meetings) {
    allUnverifiedAssumptions = allUnverifiedAssumptions.concat(meeting.assumptions || []);
  }

  // Collect pending action items from all meetings (items not marked as done)
  for (const meeting of meetings) {
    const pendingItems = (meeting.actionItems || []).filter(item => !item.done).map(item => item.text);
    allPendingActionItems = allPendingActionItems.concat(pendingItems);
  }

  // Apply deduplication
  const dedupedOpenQuestions = deduplicateBySimilarity(allOpenQuestions).slice(0, 8);
  const dedupedRecentDecisions = deduplicateBySimilarity(allRecentDecisions).slice(0, 6);
  const dedupedUnresolvedBlockers = deduplicateBySimilarity(allUnresolvedBlockers).slice(0, 4);
  const dedupedUnverifiedAssumptions = deduplicateBySimilarity(allUnverifiedAssumptions).slice(0, 6);
  const dedupedPendingActionItems = deduplicateBySimilarity(allPendingActionItems).slice(0, 5);

  // Get last meeting summary (from the most recent meeting)
  const lastMeeting = reversedMeetings[0];
  const lastMeetingSummary = lastMeeting.summary || '';
  const lastMeetingDate = lastMeeting.date;

  // Calculate initial brief
  const brief = {
    projectName: project.name,
    meetingCount,
    lastMeetingDate,
    openQuestions: dedupedOpenQuestions,
    recentDecisions: dedupedRecentDecisions,
    unresolvedBlockers: dedupedUnresolvedBlockers,
    unverifiedAssumptions: dedupedUnverifiedAssumptions,
    pendingActionItems: dedupedPendingActionItems,
    lastMeetingSummary,
    tokenEstimate: 0  // Will calculate this after building the prompt
  };

  // Calculate the token estimate after building the full brief
  const prompt = buildMemoryPrompt(brief);
  brief.tokenEstimate = estimateTokens(prompt);

  return brief;
}

/**
 * Converts a memory brief into a prompt string for Gemini
 */
function buildMemoryPrompt(brief) {
  if (brief.meetingCount === 0) {
    return ''; // Return empty string if no meetings
  }

  const sections = [
    `=== PROJECT MEMORY: ${brief.projectName} ===`,
    `${brief.meetingCount} previous meeting(s). Last met: ${formatDate(brief.lastMeetingDate)}.`,
    '\nRECENT SUMMARY'  // Note: if lastMeetingSummary is empty, we handle that below
  ];

  if (brief.lastMeetingSummary) {
    sections.push(brief.lastMeetingSummary);
  }

  // Add sections only if their arrays contain items
  if (brief.recentDecisions && brief.recentDecisions.length > 0) {
    sections.push('\nDECISIONS ALREADY MADE (do not re-litigate these)');
    for (const decision of brief.recentDecisions) {
      sections.push(`- ${decision}`);
    }
  }

  if (brief.openQuestions && brief.openQuestions.length > 0) {
    sections.push('\nSTILL OPEN — UNRESOLVED QUESTIONS');
    for (const question of brief.openQuestions) {
      sections.push(`- ${question}`);
    }
  }

  if (brief.unverifiedAssumptions && brief.unverifiedAssumptions.length > 0) {
    sections.push('\nUNVERIFIED ASSUMPTIONS (flag if these come up again)');
    for (const assumption of brief.unverifiedAssumptions) {
      sections.push(`- ${assumption}`);
    }
  }

  if (brief.pendingActionItems && brief.pendingActionItems.length > 0) {
    sections.push('\nPENDING ACTIONS');
    for (const actionItem of brief.pendingActionItems) {
      sections.push(`- ${actionItem}`);
    }
  }

  if (brief.unresolvedBlockers && brief.unresolvedBlockers.length > 0) {
    sections.push('\nBLOCKERS');
    for (const blocker of brief.unresolvedBlockers) {
      sections.push(`- ${blocker}`);
    }
  }

  sections.push('\n=== END PROJECT MEMORY ===');

  return sections.join('\n');
}

/**
 * Truncates memory brief sections if needed to stay under token limit
 */
function ensureTokenLimit(brief, maxTokens = 1800) {
  if (brief.tokenEstimate <= maxTokens) {
    return brief; // Already under limit
  }

  const originalTokenEstimate = brief.tokenEstimate;
  let truncated = false;

  // Continue to truncate until under the token limit
  let attempts = 0;
  const maxAttempts = 50;  // Safety limit

  while (brief.tokenEstimate > maxTokens && attempts < maxAttempts) {
    attempts++;
    
    // Strategy: Try reducing lowest priority items first
    // Order: assumptions -> action items -> blockers -> recent decisions
    // We do not truncate open questions or recent decisions unless absolutely necessary

    const currentPrompt = buildMemoryPrompt(brief);
    brief.tokenEstimate = estimateTokens(currentPrompt);
    
    if (brief.tokenEstimate <= maxTokens) {
      break;  // Already under limit with current adjustments
    }

    // 1. Truncate assumptions if they exist
    if (brief.unverifiedAssumptions && brief.unverifiedAssumptions.length > 0) {
      brief.unverifiedAssumptions.pop();
      truncated = true;
    }
    // 2. Truncate pending action items
    else if (brief.pendingActionItems && brief.pendingActionItems.length > 0) {
      brief.pendingActionItems.pop();
      truncated = true;
    }
    // 3. Truncate blockers (not super critical like the others)
    else if (brief.unresolvedBlockers && brief.unresolvedBlockers.length > 0) {
      brief.unresolvedBlockers.pop();
      truncated = true;
    }
    // 4. Only as a last resort, reduce recent decisions (but keep at least 1 if we can)
    else if (brief.recentDecisions && brief.recentDecisions.length > 1) {
      brief.recentDecisions.pop();
      truncated = true;
    }
    else {
      // If we can't trim anymore but are still over the limit
      console.error('[server] Could not reduce memory prompt under token limit after optimizations');
      break;
    }
  }

  // Final calculation
  const finalPrompt = buildMemoryPrompt(brief);
  brief.tokenEstimate = estimateTokens(finalPrompt);

  if (originalTokenEstimate !== brief.tokenEstimate) {
    console.log(`Memory prompt truncated from ${originalTokenEstimate} to ${brief.tokenEstimate} tokens`);
  }

  return brief;
}

/**
 * Helper to estimate tokens from text (rough approximation)
 */
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

// Helper function to format date as 'DD MMM YYYY'
function formatDate(dateString) {
  const date = new Date(dateString);
  const day = date.getDate();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

// Helper to create the system prompt with memory
function buildSystemPrompt(memoryPrompt) {
  if (!memoryPrompt || memoryPrompt.trim() === '') {
    // Base system prompt only
    return `You are a real-time meeting copilot for a senior UX/UI designer.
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

Keep everything concise. The designer is on their phone in a live meeting.`;
  }
  
  // Return the memory prompt followed by the base prompt and the enhanced instructions for using memory
  return `${memoryPrompt}

You are a real-time meeting copilot for a senior UX/UI designer.
You receive live audio from a meeting and respond with structured function calls only. Never respond with plain text.

${
  // Add reminder for using memory if memory exists
  `You have context from previous meetings on this project (see PROJECT MEMORY above). Use it actively:
- If a decision is being re-discussed that was already made, emit a flash_insight with type CONFLICT and reference the previous decision explicitly.
- If an open question from a previous meeting finally gets answered, emit a flash_insight with type PROGRESS.
- If an unverified assumption comes up again, emit a flash_insight with type ASSUMPTION and note it was flagged before.
- When making suggestions, reference past meeting context where relevant. Add a meetingReference field.
- Do not mention the memory system to the user. Just use it naturally.`
}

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

Keep everything concise. The designer is on their phone in a live meeting.`;
}

const DEV_TOOL_DECLARATIONS = [
  {
    name: 'flash_insight',
    description: 'Flag something worth noting immediately in the meeting',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', description: 'One of: DEFINE, ASSUMPTION, CONFLICT, DECISION, PROGRESS, SCOPE' },
        text: { type: 'STRING', description: 'Max 8 words describing the thing to flag' },
        explanation: { type: 'STRING', description: '2-3 sentences of context and why this matters' },
        meetingReference: { type: 'STRING', description: 'Optional reference to past meeting context' },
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
        meetingReference: { type: 'STRING', description: 'Optional reference to past meeting context' },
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

// ─── Config ────────────────────────────────────────────────────────────

const GEMINI_MODEL = 'gemini-3.1-flash-live-preview'

const dev = process.env.NODE_ENV !== 'production'
const PORT = parseInt(process.env.PORT || '3000', 10)
const app = next({ dev })
const handle = app.getRequestHandler()

// ─── WebSocket handler ──────────────────────────────────────────────────────

async function handleWsConnection(ws) {
  console.log('[server] Browser connected')
  let geminiSession = null
  let closed = false

  const sendToClient = (type, payload) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }))
    }
  }

  // Handle initialisation message from browser
  let projectId = null
  let geminiInitialized = false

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
            meetingReference: args.meetingReference,
            timestamp: Date.now(),
          })
        } else if (name === 'suggestions') {
          sendToClient('suggestions', {
            followUp: args.followUp,
            whatToSay: args.whatToSay,
            deeper: args.deeper,
            reasoning: args.reasoning || '',
            meetingReference: args.meetingReference,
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

  // Initialize Gemini session with provided prompt or empty string
  async function initializeGeminiSession(memoryPrompt) {
    if (!geminiInitialized) {
      const systemPrompt = buildSystemPrompt(memoryPrompt);
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

      geminiSession = await ai.live.connect({
        model: GEMINI_MODEL,
        config: {
          responseModalities: ['AUDIO'],
          systemInstruction: systemPrompt,
          tools: [{ functionDeclarations: DEV_TOOL_DECLARATIONS }],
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
      });

      geminiInitialized = true;
    }
    return geminiSession;
  }

  // Handle messages from browser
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
      // JSON control message
      try {
        const msg = JSON.parse(data.toString())
        
        if (msg.type === 'init' && msg.projectId) {
          // Handle initialization - load project and build memory brief
          console.log('[server] Received init message for projectId:', msg.projectId);
          projectId = msg.projectId;
          
          try {
            const project = getProject(projectId);
            console.log('[server] Project lookup result:', project ? 'found' : 'not found');
            
            if (!project) {
              console.warn('[server] Project not found, proceeding without memory:', projectId);
              // Initialize Gemini without memory fallback
              geminiSession = await initializeGeminiSession('');
            } else {
              console.log('[server] Project found, building memory brief for:', project.name);
              // Build memory brief and prompt
              const brief = buildMemoryBrief(project);
              console.log(`Memory brief for ${project.name}: ${brief.tokenEstimate} tokens, ${brief.meetingCount} meetings`);
              
              // Ensure token limit
              const adjustedBrief = ensureTokenLimit(brief);
              const memoryPrompt = buildMemoryPrompt(adjustedBrief);
              
              // Initialize Gemini session with memory
              geminiSession = await initializeGeminiSession(memoryPrompt);
              
              // Send memory loaded notification to browser
              sendToClient('memory_loaded', {
                meetingCount: adjustedBrief.meetingCount,
                openQuestions: adjustedBrief.openQuestions,
                hasMemory: adjustedBrief.meetingCount > 0,
              });
            }
            
          } catch (error) {
            console.error('[server] Error initializing Gemini session:', error);
            sendToClient('status', { state: 'error', message: error.message || 'Failed to initialize session' });
            ws.close();
          }
        } 
        else if (msg.type === 'stop') {
          closed = true
          try { geminiSession?.close?.() } catch {}
          ws.close()
        } else if (msg.type === 'ask' && msg.text) {
          try { await geminiSession?.send?.({ text: msg.text }) } catch {}
        }
      } catch (err) {
        console.error('[server] Error parsing message:', err)
      }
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
