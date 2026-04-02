'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Meeting, ActionItem, AskResponse } from '@/types'

function formatDate(dateStr: string): string {
  const d = new Date(dateStr)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <h3 style={{ fontSize: 11, fontWeight: 600, color: '#555', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '20px 0 8px' }}>
      {children}
    </h3>
  )
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <p style={{ fontSize: 13, color: '#444', margin: 0, lineHeight: 1.5 }}>{children}</p>
}

// ── Loading animation ────────────────────────────────────────────────────────
function LoadingState() {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#0a0a0a',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20,
    }}>
      {/* Pulsing circle */}
      <div style={{
        width: 64, height: 64, borderRadius: '50%', border: '3px solid #222',
        borderTopColor: '#6366f1',
        animation: 'spin 1s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p style={{ color: '#fff', fontSize: 16, fontWeight: 500, margin: 0 }}>Analysing your meeting…</p>
      <p style={{ color: '#555', fontSize: 13, margin: 0 }}>This takes about 10 seconds</p>
    </div>
  )
}

// ── Warning icon SVG ─────────────────────────────────────────────────────────
function WarningIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
      <path d="M8 2L15 14H1L8 2Z" fill="#f59e0b" opacity="0.2" stroke="#f59e0b" strokeWidth="1.5"
        strokeLinejoin="round" />
      <line x1="8" y1="6.5" x2="8" y2="9.5" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="12" r="0.8" fill="#f59e0b" />
    </svg>
  )
}

export default function DebriefPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params.projectId as string

  const [loading, setLoading] = useState(true)
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionItems, setActionItems] = useState<ActionItem[]>([])
  const [resolvedQuestions, setResolvedQuestions] = useState<string[]>([])
  // Add state for ask history
  const [askHistory, setAskHistory] = useState<AskResponse[]>([])

  // Load pending debrief from sessionStorage on mount
  useEffect(() => {
    const raw = sessionStorage.getItem('pendingDebrief')
    console.log("Debrief page mounted. sessionStorage data:", raw ? "exists" : "null");
    
    if (!raw) {
      console.error("No pendingDebrief data found in sessionStorage");
      setError("No meeting data found. Please start a new meeting.");
      setLoading(false);
      return;
    }
    
    let data: { 
      projectId: string; 
      transcript: string; 
      durationMinutes: number;
      askHistory?: AskResponse[]; // Added askHistory support
    }
    try {
      data = JSON.parse(raw)
    } catch (e) {
      console.error("Error parsing pendingDebrief data:", e);
      setError("Invalid meeting data. Please start a new meeting.");
      setLoading(false);
      return
    }
    
    if (!data.projectId || !data.transcript) {
      console.error("Invalid pendingDebrief data: missing projectId or transcript", data);
      setError("Invalid meeting data. Please start a new meeting.");
      setLoading(false);
      return
    }

    // Log the data for debugging
    console.log("Found pendingDebrief data, length:", data.transcript.length);
    console.log("ProjectId:", data.projectId, "Duration:", data.durationMinutes);
    
    // Set askHistory if available
    if (data.askHistory && data.askHistory.length > 0) {
      setAskHistory(data.askHistory);
      console.log("Loaded askHistory with", data.askHistory.length, "entries");
    }
    
    // Check if already being processed to prevent multiple API calls
    const processingFlag = sessionStorage.getItem('processingDebrief')
    if (processingFlag) {
      console.log("Debrief already being processed, skipping duplicate mount");
      // If already processing, don't process again
      return;
    }
    
    // Set processing flag before starting the process
    sessionStorage.setItem('processingDebrief', 'true')
    
    // Generate debrief API call
    generateDebrief(data.projectId, data.transcript, data.durationMinutes)
  }, [])

  const generateDebrief = useCallback(async (projId: string, transcript: string, duration: number) => {
    setLoading(true)
    // Reset error state when starting new fetch
    setError(null)
    try {
      const res = await fetch('/api/debrief/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: projId, transcript, durationMinutes: duration }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }))
        throw new Error(err.error || 'Failed to generate debrief')
      }
      const data = await res.json()
      setMeeting(data)
      setActionItems(data.actionItems || [])
      // Successfully loaded, so remove the pendingDebrief from sessionStorage
      sessionStorage.removeItem('pendingDebrief')
    } catch (err: unknown) {
      // Capture error but make sure we don't get into an invalid state with no meeting
      const errorMessage = err instanceof Error ? err.message : 'Something went wrong generating debrief'
      console.error("Generate debrief error:", errorMessage)
      setError(errorMessage)
    } finally {
      setLoading(false)
      // Clear processing flag when done
      sessionStorage.removeItem('processingDebrief')
    }
  }, [])

  const toggleDone = (id: string) => {
    setActionItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item)) as ActionItem[]
    )
  }

  const markResolved = (qIdx: number) => {
    if (!meeting) return
    const q = meeting.openQuestions[qIdx]
    setResolvedQuestions((prev) => [...prev, q])
    setMeeting((m) => m ? {
      ...m,
      openQuestions: m.openQuestions.filter((_, i) => i !== qIdx),
    } : null)
  }

  const handleSave = async () => {
    if (!meeting) return
    setSaving(true)
    try {
      // Update action items in case user toggled any
      const updatedMeeting = { ...meeting, actionItems }
      await fetch('/api/debrief/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, meeting: updatedMeeting }),
      })
      router.push('/projects')
    } catch {
      setError('Failed to save meeting')
    } finally {
      setSaving(false)
    }
  }

  const handleShare = async () => {
    if (!meeting) return
    const text = `MEETING DEBRIEF — ${formatDate(meeting.date)} (approx. ${meeting.durationMinutes} min)

SUMMARY
${meeting.summary}

DECISIONS
${meeting.decisions.length ? meeting.decisions.map((d) => `• ${d}`).join('\n') : 'None'
}

OPEN QUESTIONS
${meeting.openQuestions.length ? meeting.openQuestions.map((q) => `• ${q}`).join('\n') : 'None'
}${resolvedQuestions.length ? `\nRESOLVED\n${resolvedQuestions.map((q) => `• ${q}`).join('\n')}` : ''}

ASSUMPTIONS
${meeting.assumptions.length ? meeting.assumptions.map((a) => `• ${a}`).join('\n') : 'None'
}

ACTION ITEMS
${actionItems.length ? actionItems.map((a) => `${a.done ? '☑' : '☐'} ${a.text}`).join('\n') : 'None'
}

KEY PEOPLE
${meeting.keyPeople.length ? meeting.keyPeople.join(', ') : 'None'
}

BLOCKERS
${meeting.blockers.length ? meeting.blockers.join('\n• ') : 'None'
}

WATCH OUT
${meeting.watchOut || 'None'
}`

    // Try Web Share API first
    if (navigator.share) {
      try {
        await navigator.share({ text })
        return
      } catch {
        // User cancelled or share not supported — fall through
      }
    }
    // Fallback: copy to clipboard
    try {
      await navigator.clipboard.writeText(text)
      setError('Copied to clipboard')
      setTimeout(() => setError(null), 2000)
    } catch {
      setError('Could not share or copy')
    }
  }

  // ── RENDER ─────────────────────────────────────────────────────────────────

  if (loading) {
    return <LoadingState />
  }

  if (error && !meeting) {
    return (
      <div style={{
        minHeight: '100dvh', background: '#0a0a0a',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
        padding: 'env(safe-area-inset-top) 16px 16px',
      }}>
        <p style={{ color: '#f87171', fontSize: 15, margin: 0, textAlign: 'center' }}>{error}</p>
        <div style={{ display: 'flex', gap: 8, flexDirection: 'column', alignItems: 'center' }}>
          <button
            onClick={() => router.push('/projects')}
            style={{ height: 44, padding: '0 24px', background: '#6366f1', color: '#fff', border: 0, borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
          >
            Back to projects
          </button>
          <button
            onClick={() => window.location.reload()}
            style={{ height: 44, padding: '0 24px', background: 'transparent', color: '#888', border: '1px solid #333', borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  // Handle the case where loading has ended but no meeting data exists
  if (!loading && !meeting) {
    console.error("No meeting data after loading completed - this shouldn't happen");
    // Show an informative error since we're in an unexpected state
    return (
      <div style={{
        minHeight: '100dvh', background: '#0a0a0a',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
        padding: 'env(safe-area-inset-top) 16px 16px',
      }}>
        <p style={{ color: '#f87171', fontSize: 15, margin: 0, textAlign: 'center' }}>
          Unexpected error: Meeting data not loaded properly
        </p>
        <button
          onClick={() => router.push('/projects')}
          style={{ height: 44, padding: '0 24px', background: '#6366f1', color: '#fff', border: 0, borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer', marginTop: 8 }}
        >
          Return to projects
        </button>
      </div>
    );
  }

  // Sort action items: undone first, done last
  const sortedItems = [...actionItems].sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1))

  if (!meeting) {
    return null // This should never happen due to the guards above
  }

  return (
    <div style={{
      minHeight: '100dvh',
      background: '#0a0a0a',
      paddingTop: 'env(safe-area-inset-top)',
      paddingBottom: 'calc(env(safe-area-inset-bottom) + 140px)',
      paddingLeft: 16,
      paddingRight: 16,
      overflowY: 'auto',
      overflowX: 'hidden',
    }}>
      {/* TOP BAR */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingBottom: 8 }}>
        {/* Back */}
        <button
          onClick={() => router.push('/projects')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M15 18L9 12L15 6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span style={{ fontSize: 17, fontWeight: 600, color: '#fff' }}>Meeting debrief</span>
        <span style={{ fontSize: 13, color: '#555' }}>{formatDate(meeting.date)}</span>
      </div>

      {/* ERROR BANNER */}
      {error && (
        <div style={{ background: '#1f1010', color: '#f87171', fontSize: 13, padding: '8px 12px', borderRadius: 8, marginBottom: 8 }}>
          {error}
          <button onClick={() => setError(null)} style={{ marginLeft: 8, color: '#f87171', background: 'none', border: 0, cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Duration pill */}
      <div style={{ fontSize: 12, color: '#666', marginTop: 4, marginBottom: 4 }}>
        {meeting.durationMinutes} min meeting
      </div>

      {/* SUMMARY */}
      {meeting.summary && (
        <>
          <SectionHeader>Summary</SectionHeader>
          <p style={{ fontSize: 15, color: '#fff', lineHeight: 1.6, margin: 0 }}>{meeting.summary}</p>
        </>
      )}

      {/* DECISIONS */}
      <SectionHeader>Decisions</SectionHeader>
      {meeting.decisions.length === 0
        ? <EmptyState>No clear decisions recorded</EmptyState>
        : meeting.decisions.map((d, i) => (
          <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid #161616' }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#4ade80', marginTop: 7, flexShrink: 0 }} />
            <p style={{ fontSize: 14, color: '#ccc', margin: 0, lineHeight: 1.5 }}>{d}</p>
          </div>
        ))}

      {/* OPEN QUESTIONS */}
      <SectionHeader>Open questions</SectionHeader>
      {meeting.openQuestions.length === 0
        ? <EmptyState>No open questions</EmptyState>
        : meeting.openQuestions.map((q, i) => (
          <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #161616' }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', border: '1.5px solid #f59e0b', marginTop: 4, flexShrink: 0 }} />
            <p style={{ fontSize: 14, color: '#ccc', margin: '0 8px 0 0', lineHeight: 1.5, flex: 1 }}>{q}</p>
            <button
              onClick={() => markResolved(i)}
              style={{ fontSize: 11, color: '#4ade80', background: '#0f1e15', border: 0, borderRadius: 4, padding: '3px 8px', cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}
            >
              Resolved
            </button>
          </div>
        ))}

      {/* RESOLVED */}
      {resolvedQuestions.length > 0 && (
        <>
          <SectionHeader>Resolved</SectionHeader>
          {resolvedQuestions.map((q, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0' }}>
              <div style={{ width: 14, height: 14, borderRadius: 8, background: '#0f1e15', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 2, flexShrink: 0 }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5L4.5 7.5L8 2.5" stroke="#4ade80" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
              <p style={{ fontSize: 13, color: '#666', margin: 0, lineHeight: 1.5, textDecoration: 'line-through' }}>{q}</p>
            </div>
          ))}
        </>
      )}

      {/* ASSUMPTIONS */}
      <SectionHeader>Assumptions</SectionHeader>
      <p style={{ fontSize: 12, color: '#666', margin: '0 0 8px' }}>These were stated as facts but not verified</p>
      {meeting.assumptions.length === 0
        ? <EmptyState>None detected</EmptyState>
        : meeting.assumptions.map((a, i) => (
          <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid #161616' }}>
            <WarningIcon />
            <p style={{ fontSize: 14, color: '#ccc', margin: 0, lineHeight: 1.5 }}>{a}</p>
          </div>
        ))}

      {/* ACTION ITEMS */}
      <SectionHeader>Action items</SectionHeader>
      {actionItems.length === 0
        ? <EmptyState>No action items identified</EmptyState>
        : sortedItems.map((item) => (
          <div
            key={item.id}
            style={{
              display: 'flex', gap: 10, alignItems: 'center',
              padding: '10px 0',
              borderBottom: '1px solid #161616',
              opacity: item.done ? 0.6 : 1,
            }}
          >
            <button
              onClick={() => toggleDone(item.id)}
              style={{
                width: 22, height: 22, borderRadius: 6, flexShrink: 0, cursor: 'pointer',
                border: item.done ? 'none' : '2px solid #444',
                background: item.done ? '#4ade80' : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: 0,
              }}
            >
              {item.done && (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M3 7L6 10L11 4" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </button>
            <p style={{
              fontSize: 14, color: '#ccc', margin: 0, lineHeight: 1.5, flex: 1,
              textDecoration: item.done ? 'line-through' : 'none',
            }}>
              {item.text}
            </p>
          </div>
        ))}

      {/* KEY PEOPLE */}
      {meeting.keyPeople.length > 0 && (
        <>
          <SectionHeader>Key people</SectionHeader>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {meeting.keyPeople.map((person, i) => (
              <span
                key={i}
                style={{
                  fontSize: 13, color: '#fff', background: '#1e1e1e',
                  borderRadius: 20, padding: '4px 12px',
                }}
              >
                {person}
              </span>
            ))}
          </div>
        </>
      )}

      {/* BLOCKERS */}
      {meeting.blockers.length > 0 && (
        <>
          <SectionHeader>Blockers</SectionHeader>
          {meeting.blockers.map((b, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0' }}>
              <div style={{ width: 6, height: 6, borderRadius: 1, background: '#f87171', marginTop: 7, flexShrink: 0 }} />
              <p style={{ fontSize: 14, color: '#ccc', margin: 0, lineHeight: 1.5 }}>{b}</p>
            </div>
          ))}
        </>
      )}

       {/* Watch out */}
       {meeting.watchOut && (
         <>
           <SectionHeader>Watch out</SectionHeader>
           <div style={{
             background: '#1a1500', borderLeft: '3px solid #f59e0b', borderRadius: 12, padding: '12px 16px',
           }}>
             <p style={{ fontSize: 14, color: '#fcd34d', lineHeight: 1.6, margin: 0 }}>{meeting.watchOut}</p>
           </div>
         </>
       )}

       {/* QUESTIONS ASKED */}
       {askHistory && askHistory.length > 0 && (
         <>
           <SectionHeader>Questions asked</SectionHeader>
           <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
             {askHistory.map((askItem, index) => (
               <div key={askItem.id || index} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                 <p style={{ fontSize: 13, color: '#818cf8', lineHeight: 1.5, margin: '0 0 4px' }}>
                   {askItem.question}
                 </p>
                 <p style={{ fontSize: 12, color: '#aaa', lineHeight: 1.5, margin: 0 }}>
                   {askItem.answer}
                 </p>
               </div>
             ))}
           </div>
         </>
       )}

       {/* BOTTOM ACTIONS (fixed) */}
      <div style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        background: '#0a0a0a',
        borderTop: '1px solid #161616',
        paddingTop: 12, paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)',
        paddingLeft: 16, paddingRight: 16,
        display: 'flex', flexDirection: 'column', gap: 8,
      }}>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            width: '100%', height: 52, background: '#6366f1', color: '#fff',
            border: 0, borderRadius: 12, fontSize: 15, fontWeight: 600,
            cursor: saving ? 'wait' : 'pointer',
          }}
        >
          {saving ? 'Saving…' : 'Save to project'}
        </button>
        <button
          onClick={handleShare}
          style={{
            width: '100%', height: 44, background: 'transparent', color: '#888',
            border: '1px solid #333', borderRadius: 12, fontSize: 14, fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Share as text
        </button>
      </div>
    </div>
  )
}
