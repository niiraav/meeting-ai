'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { FlashInsight, MeetingState, Suggestion, TranscriptLine } from '@/types'
import { useAudioCapture } from '@/hooks/useAudioCapture'
import FlashStrip from '@/components/FlashStrip'
import SuggestionDeck from '@/components/SuggestionDeck'

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3000/ws'

export default function MeetingPage() {
  const [meetingState, setMeetingState] = useState<MeetingState>('idle')
  const [flashInsights, setFlashInsights] = useState<FlashInsight[]>([])
  const [currentSuggestions, setCurrentSuggestions] = useState<Suggestion | null>(null)
  const [transcript, setTranscript] = useState<TranscriptLine[]>([])
  const [summary, setSummary] = useState('')
  const [showTranscript, setShowTranscript] = useState(false)
  const [expandedPill, setExpandedPill] = useState<FlashInsight | null>(null)
  const [showSummary, setShowSummary] = useState(false)
  const [showAsk, setShowAsk] = useState(false)
  const [askText, setAskText] = useState('')
  const [askResponse, setAskResponse] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const wsRef = useRef<WebSocket | null>(null)
  const transcriptEndRef = useRef<HTMLDivElement>(null)

  // Audio capture — sends PCM chunks directly over the WebSocket
  const handleAudioData = useCallback((buffer: ArrayBuffer) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(buffer)
    }
  }, [])

  const { startCapture, stopCapture } = useAudioCapture(handleAudioData)

  // Auto-scroll transcript to bottom
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript.length])

  // ─── WebSocket management ───────────────────────────────────────────────────

  const connectAndStart = useCallback(async () => {
    setMeetingState('connecting')
    setErrorMsg('')

    const ws = new WebSocket(WS_URL)
    wsRef.current = ws
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      // Wait for server to signal ready before capturing audio
    }

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data as string)
        const { type, payload } = msg

        if (type === 'status') {
          if (payload.state === 'ready') {
            try {
              await startCapture()
              setMeetingState('recording')
            } catch (err) {
              setErrorMsg('Microphone access denied. Please allow mic access and try again.')
              setMeetingState('idle')
              ws.close()
            }
          } else if (payload.state === 'error') {
            setErrorMsg(payload.message || 'Connection error. Check the server and your API key.')
            setMeetingState('idle')
          } else if (payload.state === 'idle') {
            setMeetingState('idle')
          }
        } else if (type === 'flash_insight') {
          setFlashInsights((prev) => [...prev, payload as FlashInsight])
        } else if (type === 'suggestions') {
          setCurrentSuggestions(payload as Suggestion)
        } else if (type === 'rolling_summary') {
          setSummary(payload.text)
        } else if (type === 'transcript') {
          setTranscript((prev) => [
            ...prev,
            { id: `t_${Date.now()}`, text: payload.text, timestamp: Date.now() },
          ])
        }
      } catch {
        // Non-JSON message — ignore
      }
    }

    ws.onerror = () => {
      setErrorMsg('Could not connect to ws://localhost:8080. Is the server running?')
      setMeetingState('idle')
    }

    ws.onclose = () => {
      stopCapture()
      setMeetingState('idle')
    }
  }, [startCapture, stopCapture])

  const stopMeeting = useCallback(() => {
    setMeetingState('stopping')
    stopCapture()
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }))
    } else {
      wsRef.current?.close()
      setMeetingState('idle')
    }
  }, [stopCapture])

  const sendAsk = useCallback(() => {
    if (!askText.trim() || !wsRef.current) return
    wsRef.current.send(JSON.stringify({ type: 'ask', text: askText.trim() }))
    setAskText('')
    setAskResponse('Thinking…')
  }, [askText])

  // ─── UI helpers ─────────────────────────────────────────────────────────────

  const isRecording = meetingState === 'recording'
  const isConnecting = meetingState === 'connecting'
  const isStopping = meetingState === 'stopping'
  const isIdle = meetingState === 'idle'

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="flex flex-col"
      style={{ height: '100dvh', background: '#0a0a0a', overflow: 'hidden', position: 'relative' }}
    >
      {/* ── TOP BAR ─────────────────────────────────────────────────────────── */}
      <div
        className="flex items-center justify-between flex-shrink-0"
        style={{
          height: 56,
          paddingLeft: 16,
          paddingRight: 16,
          background: '#0a0a0a',
          borderBottom: '1px solid #1a1a1a',
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <span style={{ fontSize: 17, fontWeight: 500, color: '#fff' }}>Meeting AI</span>

        {/* Centre status */}
        <div className="flex items-center gap-2">
          {isRecording && (
            <>
              <div
                className="pulse-dot"
                style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }}
              />
              <span style={{ fontSize: 13, color: '#ef4444', fontWeight: 500 }}>Recording</span>
            </>
          )}
          {isConnecting && (
            <span style={{ fontSize: 13, color: '#888' }}>Connecting…</span>
          )}
          {isStopping && (
            <span style={{ fontSize: 13, color: '#888' }}>Stopping…</span>
          )}
        </div>

        {/* Right action */}
        {isRecording ? (
          <button
            onClick={stopMeeting}
            style={{
              width: 40,
              height: 40,
              background: '#ef4444',
              border: 0,
              borderRadius: 8,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div style={{ width: 14, height: 14, background: '#fff', borderRadius: 2 }} />
          </button>
        ) : (
          <div style={{ width: 40 }} />
        )}
      </div>

      {/* ── FLASH STRIP ─────────────────────────────────────────────────────── */}
      <div style={{ background: '#0d0d0d', borderBottom: '1px solid #111', flexShrink: 0 }}>
        <FlashStrip insights={flashInsights} onPillTap={setExpandedPill} />
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div
          style={{
            background: '#1f1010',
            color: '#f87171',
            fontSize: 13,
            padding: '10px 16px',
            borderBottom: '1px solid #2a1010',
          }}
        >
          {errorMsg}
          <button
            onClick={() => setErrorMsg('')}
            style={{ marginLeft: 12, color: '#f87171', background: 'none', border: 0, cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ── SUGGESTION DECK ─────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-hidden" style={{ padding: 16 }}>
        <SuggestionDeck
          suggestions={currentSuggestions}
          isRecording={isRecording || isConnecting}
          onStartMeeting={connectAndStart}
        />
      </div>

      {/* ── TRANSCRIPT PANEL ────────────────────────────────────────────────── */}
      {showTranscript && (
        <div
          style={{
            maxHeight: '40vh',
            overflowY: 'auto',
            background: 'rgba(10,10,10,0.95)',
            borderTop: '1px solid #1a1a1a',
            padding: '12px 16px',
          }}
          className="scrollbar-hide"
        >
          {transcript.length === 0 ? (
            <p style={{ color: '#444', fontSize: 13, margin: 0 }}>Transcript will appear here…</p>
          ) : (
            transcript.map((line) => (
              <p key={line.id} style={{ color: '#666', fontSize: 13, margin: '4px 0', lineHeight: 1.5 }}>
                {line.text}
              </p>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>
      )}

      {/* ── BOTTOM BAR ──────────────────────────────────────────────────────── */}
      <div
        className="flex items-center justify-between flex-shrink-0"
        style={{
          height: 64,
          paddingLeft: 16,
          paddingRight: 16,
          paddingBottom: 'env(safe-area-inset-bottom)',
          background: '#0d0d0d',
          borderTop: '1px solid #1a1a1a',
        }}
      >
        {/* Left: Transcript toggle */}
        <button
          onClick={() => setShowTranscript((v) => !v)}
          style={{
            height: 32,
            padding: '0 12px',
            background: showTranscript ? '#1a1f3a' : '#1a1a1a',
            color: showTranscript ? '#818cf8' : '#666',
            border: 0,
            borderRadius: 16,
            fontSize: 13,
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Transcript
        </button>

        {/* Centre: Start / Ask */}
        {isIdle ? (
          <button
            onClick={connectAndStart}
            style={{
              height: 44,
              padding: '0 24px',
              background: '#6366f1',
              color: '#fff',
              border: 0,
              borderRadius: 10,
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Start meeting
          </button>
        ) : isRecording ? (
          <button
            onClick={() => setShowAsk(true)}
            style={{
              height: 44,
              padding: '0 24px',
              background: '#1a1a1a',
              color: '#fff',
              border: '1px solid #333',
              borderRadius: 10,
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Ask
          </button>
        ) : (
          <div style={{ width: 80 }} />
        )}

        {/* Right: Summary */}
        <button
          onClick={() => summary && setShowSummary(true)}
          style={{
            height: 32,
            padding: '0 12px',
            background: summary ? '#0f1e15' : '#1a1a1a',
            color: summary ? '#4ade80' : '#666',
            border: 0,
            borderRadius: 16,
            fontSize: 13,
            fontWeight: 500,
            cursor: summary ? 'pointer' : 'default',
            opacity: summary ? 1 : 0.5,
          }}
        >
          Summary
        </button>
      </div>

      {/* ── PILL EXPAND BOTTOM SHEET ─────────────────────────────────────────── */}
      {expandedPill && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setExpandedPill(null)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50"
            style={{
              background: '#141414',
              borderRadius: '20px 20px 0 0',
              padding: '12px 20px',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)',
            }}
          >
            <div
              className="mx-auto mb-4"
              style={{ width: 40, height: 4, background: '#333', borderRadius: 2 }}
            />
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#818cf8',
                background: '#1a1f3a',
                padding: '4px 10px',
                borderRadius: 4,
              }}
            >
              {expandedPill.type}
            </span>
            <p style={{ fontSize: 17, color: '#fff', fontWeight: 600, marginTop: 12, marginBottom: 8 }}>
              {expandedPill.text}
            </p>
            <p style={{ fontSize: 14, color: '#aaa', lineHeight: 1.6, margin: 0 }}>
              {expandedPill.explanation}
            </p>
          </div>
        </>
      )}

      {/* ── SUMMARY BOTTOM SHEET ─────────────────────────────────────────────── */}
      {showSummary && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setShowSummary(false)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50"
            style={{
              background: '#141414',
              borderRadius: '20px 20px 0 0',
              padding: '12px 20px',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)',
            }}
          >
            <div
              className="mx-auto mb-4"
              style={{ width: 40, height: 4, background: '#333', borderRadius: 2 }}
            />
            <p style={{ fontSize: 13, color: '#555', margin: '0 0 8px', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
              Summary
            </p>
            <p style={{ fontSize: 15, color: '#ccc', lineHeight: 1.6, margin: 0 }}>
              {summary}
            </p>
          </div>
        </>
      )}

      {/* ── ASK BOTTOM SHEET ─────────────────────────────────────────────────── */}
      {showAsk && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setShowAsk(false)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50"
            style={{
              background: '#141414',
              borderRadius: '20px 20px 0 0',
              padding: '12px 20px',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)',
            }}
          >
            <div
              className="mx-auto mb-4"
              style={{ width: 40, height: 4, background: '#333', borderRadius: 2 }}
            />
            <p style={{ fontSize: 13, color: '#555', margin: '0 0 12px', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
              Ask a question
            </p>

            {askResponse && (
              <div
                style={{
                  background: '#1a1a1a',
                  borderRadius: 12,
                  padding: '12px 14px',
                  marginBottom: 12,
                  fontSize: 14,
                  color: '#ccc',
                  lineHeight: 1.5,
                }}
              >
                {askResponse}
              </div>
            )}

            <div className="flex gap-2">
              <input
                autoFocus
                type="text"
                value={askText}
                onChange={(e) => setAskText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendAsk()}
                placeholder="Type your question…"
                style={{
                  flex: 1,
                  height: 44,
                  background: '#1a1a1a',
                  border: '1px solid #333',
                  borderRadius: 10,
                  padding: '0 14px',
                  fontSize: 15,
                  color: '#fff',
                  outline: 'none',
                }}
              />
              <button
                onClick={sendAsk}
                style={{
                  height: 44,
                  padding: '0 16px',
                  background: '#6366f1',
                  color: '#fff',
                  border: 0,
                  borderRadius: 10,
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Send
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
