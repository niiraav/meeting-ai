'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { FlashInsight, MeetingState, Suggestion, TranscriptLine, MemoryBrief, AskResponse } from '@/types'
import { useAudioCapture } from '@/hooks/useAudioCapture'
import FlashStrip from '@/components/FlashStrip'
import SuggestionDeck from '@/components/SuggestionDeck'

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3000/ws'

export default function MeetingPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params.projectId as string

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
  // Sprint 2 additions - Project memory
  const [memoryLoaded, setMemoryLoaded] = useState(false)
  const [openQuestionsFromMemory, setOpenQuestionsFromMemory] = useState<string[]>([])
  const [meetingCountFromMemory, setMeetingCountFromMemory] = useState(0)
  const [isMemoryBannerExpanded, setIsMemoryBannerExpanded] = useState(false)
  // Sprint 3 additions - Ask function
  const [askHistory, setAskHistory] = useState<AskResponse[]>([])
  const [askLoading, setAskLoading] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const transcriptEndRef = useRef<HTMLDivElement>(null)
  const meetingStartRef = useRef<number>(0)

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
    // Reset memory state for new session
    setMemoryLoaded(false)
    setOpenQuestionsFromMemory([])
    setMeetingCountFromMemory(0)

    // Track if we got both signals before starting audio
    let readyReceived = false;
    let memoryLoadedReceived = false;
    
    const ws = new WebSocket(WS_URL)
    wsRef.current = ws
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      // On WebSocket open, send init message with projectId immediately
      console.log('[client] WebSocket opened, sending init message for projectId:', projectId);
      const initMessage = JSON.stringify({ type: 'init', projectId });
      console.log('[client] Sending message:', initMessage);
      ws.send(initMessage);
    }

    // Local function to safely start audio when both required signals have arrived
    const safelyStartAudio = async () => {
      if (readyReceived && (memoryLoadedReceived || meetingCountFromMemory === 0)) {
        try {
          meetingStartRef.current = Date.now()
          await startCapture()
          setMeetingState('recording')
        } catch (err) {
          setErrorMsg('Microphone access denied. Please allow mic access and try again.')
          setMeetingState('idle')
          ws.close()
        }
      }
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data as string)
        const { type, payload } = msg
        
        if (type === 'memory_loaded') {
          // Memory has been loaded from previous meetings
          setMeetingCountFromMemory(payload.meetingCount)
          setOpenQuestionsFromMemory(payload.openQuestions)
          
          // Check if memory exists
          if (payload.hasMemory) {
            console.log(`Memory loaded: ${payload.meetingCount} meetings, ${payload.openQuestions.length} open questions`)
          }
          
          setMemoryLoaded(true)
          memoryLoadedReceived = true;
          safelyStartAudio(); // Check if both signals now received
        } 
        else if (type === 'status') {
          if (payload.state === 'ready') {
            readyReceived = true;
            safelyStartAudio(); // Check if both signals now received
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
        // NOTE: We removed ask_response handling since asks now go through REST API, not WebSocket
      } catch {
        // Non-JSON message — ignore
      }
    }

    ws.onerror = () => {
      setErrorMsg(`Could not connect to ${WS_URL}. Is the server running?`)
      setMeetingState('idle')
    }

    ws.onclose = () => {
      stopCapture()
      setMeetingState('idle')
      setMemoryLoaded(false) // Reset memory state on disconnect
    }
  }, [startCapture, stopCapture, projectId, meetingCountFromMemory])

  const stopMeeting = useCallback(() => {
    // Update UI state immediately
    setMeetingState('stopping');
    
    const durationMs = Date.now() - (meetingStartRef.current || Date.now());
    const durationMinutes = Math.round(durationMs / 60000);

    // Stop audio capture
    stopCapture();

    // Capture the final transcript immediately to avoid any changes on state after stopping
    const finalTranscript = [...transcript].map((l) => l.text).join('\n');
    
    // Check if we have any meaningful transcript data
    if (!finalTranscript.trim() || transcript.length === 0) {
      console.warn("No transcript data captured when stopping meeting");
      
      // Show user-friendly message and don't proceed to debrief
      setErrorMsg("🎙️ No audio was recorded. The meeting needs to run for at least a few seconds to capture conversation.");
      setMeetingState('idle');
      
      // Clear the message after 6 seconds
      setTimeout(() => {
        setErrorMsg('');
      }, 6000);
      
      // Close WebSocket connection
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
      
      return; // Don't proceed with debrief navigation
    }

    // Store debrief data for next screen IMMEDIATELY before any cleanup
    sessionStorage.setItem('pendingDebrief', JSON.stringify({
      projectId,
      transcript: finalTranscript,
      durationMinutes,
      askHistory: [...askHistory]  // Include ask history in pending data
    }));

    // Give time for any in-flight audio data to be processed by the WebSocket
    // and for the corresponding responses to update the transcript state
    setTimeout(() => {
      // Close WebSocket connection properly
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }

      // Navigate to debrief screen
      router.push(`/debrief/${projectId}`);
    }, 300); // Shorter timeout to minimize delay without losing data
    
  }, [stopCapture, transcript, projectId, router, askHistory])

  const sendAsk = useCallback(async () => {
    if (!askText.trim()) return
    
    const questionText = askText.trim();
    const questionId = `ask_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Add to history immediately
    const newQuestionEntry: AskResponse = {
      id: questionId,
      question: questionText,
      answer: '', // We'll fill this in after getting the response
      timestamp: Date.now()
    };
    
    setAskHistory(prev => [...prev, newQuestionEntry]);
    setAskText('');
    setAskLoading(true);
    
    try {
      const transcriptText = transcript.map(t => t.text).join(' ');
      const recentContext = transcriptText.length > 500
        ? transcriptText.substring(transcriptText.length - 500)
        : transcriptText;
        
      const response = await fetch('/api/meeting/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: questionText,
          transcript: transcriptText,
          projectId: projectId,
          recentContext: recentContext
        })
      });
      
      const data = await response.json();
      if (response.ok) {
        // Update the question entry with the answer
        setAskHistory(prev =>
          prev.map(item => 
            item.id === questionId 
              ? { ...item, answer: data.answer }
              : item
          )
        );
      } else {
        // Update with error message if API fails
        setAskHistory(prev =>
          prev.map(item => 
            item.id === questionId 
              ? { ...item, answer: 'Could not get a response. Try again.' }
              : item
          )
        );
      }
    } catch (error) {
      console.error('Error in ask API call:', error);
      // Update with error message if exception occurs
      setAskHistory(prev =>
        prev.map(item => 
          item.id === questionId 
            ? { ...item, answer: 'Could not get a response. Try again.' }
            : item
        )
      );
    } finally {
      setAskLoading(false);
    }
  }, [askText, transcript, projectId])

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
      
      {/* ── MEMORY BANNER ─────────────────────────────────────────────────────── */}
      {(meetingCountFromMemory > 0 && memoryLoaded) && (
        <div 
          onClick={() => setIsMemoryBannerExpanded(!isMemoryBannerExpanded)}
          style={{
            height: 36,
            background: '#0f1a10',
            border: '1px solid #1a2e1a',
            borderRadius: 16,
            padding: '0 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 6, height: 6, background: '#4ade80', borderRadius: '50%' }} />
            <span style={{ color: '#4ade80', fontSize: 13 }}>
              {meetingCountFromMemory} meeting{meetingCountFromMemory !== 1 ? 's' : ''} loaded · {openQuestionsFromMemory.length} open question{openQuestionsFromMemory.length !== 1 ? 's' : ''}
            </span>
          </div>
          <svg 
            width="16" 
            height="16" 
            viewBox="0 0 16 16" 
            style={{ transform: isMemoryBannerExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.3s' }}
          >
            <path d="M4 6 L8 10 L12 6" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      
      {/* Expanded memory details */}
      {(isMemoryBannerExpanded && openQuestionsFromMemory.length > 0) && (
        <div 
          style={{
            maxHeight: 200,
            overflowY: 'auto',
            background: '#0f1a10',
            border: '1px solid #1a2e1a',
            borderTop: 'none',
            padding: '16px',
          }}
        >
          <p style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 12px' }}>
            Still open from previous meetings
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {openQuestionsFromMemory.map((question, index) => (
              <div key={index} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span style={{ color: '#4ade80', fontSize: 12, flexShrink: 0 }}>?</span>
                <span style={{ color: '#aaa', fontSize: 12 }}>{question}</span>
              </div>
            ))}
          </div>
        </div>
      )}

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
        <div
          className="fixed inset-0 z-50"
          style={{ background: '#141414' }}
        >
          <div
            style={{
              background: '#141414',
              borderTop: '1px solid #222',
              height: '60vh',
              display: 'flex',
              flexDirection: 'column',
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              overflow: 'hidden',
            }}
          >
            {/* HEADER ROW */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              padding: '12px 20px',
              paddingBottom: 8,
              borderBottom: '1px solid #222',
              position: 'relative'
            }}>
              <span style={{ 
                fontSize: 15, 
                fontWeight: 500, 
                color: '#fff',
                margin: '0 auto'  /* Center using auto margins */
              }}>
                Ask about this meeting
              </span>
              <button
                onClick={() => setShowAsk(false)}
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  color: '#fff', 
                  fontSize: 16, 
                  fontWeight: 600, 
                  cursor: 'pointer',
                  padding: 12,
                  position: 'absolute',
                  right: 16
                }}
              >
                ✕
              </button>
            </div>
            
            {/* HISTORY AREA (scrollable) */}
            <div 
              style={{ 
                flex: 1, 
                overflowY: 'auto', 
                padding: '12px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}
              ref={transcriptEndRef}
            >
              {askHistory.length === 0 && !askText && (
                <div style={{ 
                  display: 'flex', 
                  flexDirection: 'column', 
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '80%',
                  color: '#444',
                  fontSize: 13
                }}>
                  <span>Ask anything about what's been said so far.</span>
                  
                  {/* QUICK PROMPTS */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16, width: '100%' }}>
                    <button
                      onClick={() => {
                        setAskText("What's the key decision here?");
                        setTimeout(() => {
                          sendAsk();
                        }, 0) // Delay for state update
                      }}
                      style={{
                        backgroundColor: '#1a1a1a',
                        color: '#666',
                        border: '1px solid #333',
                        borderRadius: 20,
                        padding: '8px 16px',
                        fontSize: 12,
                        textAlign: 'center',
                        margin: '4px 0'
                      }}
                    >
                      What's the key decision here?
                    </button>
                    <button
                      onClick={() => {
                        setAskText("What am I missing?");
                        setTimeout(() => {
                          sendAsk();
                        }, 0)
                      }}
                      style={{
                        backgroundColor: '#1a1a1a',
                        color: '#666',
                        border: '1px solid #333',
                        borderRadius: 20,
                        padding: '8px 16px',
                        fontSize: 12,
                        textAlign: 'center',
                        margin: '4px 0'
                      }}
                    >
                      What am I missing?
                    </button>
                    <button
                      onClick={() => {
                        setAskText("What should I ask next?");
                        setTimeout(() => {
                          sendAsk();
                        }, 0)
                      }}
                      style={{
                        backgroundColor: '#1a1a1a',
                        color: '#666',
                        border: '1px solid #333',
                        borderRadius: 20,
                        padding: '8px 16px',
                        fontSize: 12,
                        textAlign: 'center',
                        margin: '4px 0'
                      }}
                    >
                      What should I ask next?
                    </button>
                  </div>
                </div>
              )}
              
              {/* Display ask history */}
              {askHistory.map((entry, index) => (
                <div key={entry.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {/* Question - right aligned bubble */}
                  <div style={{ 
                    alignSelf: 'flex-end',
                    padding: '10px 14px',
                    backgroundColor: '#1e1e2e',
                    color: '#818cf8',
                    fontSize: 13,
                    borderRadius: '20px 20px 4px 20px',
                    maxWidth: '85%',
                    wordWrap: 'break-word',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                  }}>
                    {entry.question}
                  </div>
                  
                  {/* Answer - left aligned, no bubble */}
                  <div style={{ 
                    alignSelf: 'flex-start',
                    color: '#ccc',
                    fontSize: 13,
                    lineHeight: 1.6,
                    width: '95%'
                  }}>
                    {entry.answer ? entry.answer : '...'}
                  </div>
                </div>
              ))}
              
              {/* LOADING STATE */}
              {askLoading && (
                <div style={{ 
                  alignSelf: 'flex-start', 
                  color: '#ccc', 
                  fontSize: 13, 
                  lineHeight: 1.6,
                  marginLeft: '4px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div style={{ 
                      width: 8, 
                      height: 8, 
                      background: '#6366f1',
                      borderRadius: '50%',
                      marginRight: 4,
                      animation: 'bounce 1.5s infinite both'
                    }} />
                    <div style={{ 
                      width: 8, 
                      height: 8, 
                      background: '#6366f1',
                      borderRadius: '50%',
                      marginRight: 4,
                      animation: 'bounce 1.5s infinite both',
                      animationDelay: '0.2s'
                    }} />
                    <div style={{ 
                      width: 8, 
                      height: 8, 
                      background: '#6366f1',
                      borderRadius: '50%',
                      animation: 'bounce 1.5s infinite both',
                      animationDelay: '0.4s'
                    }} />
                  </div>
                </div>
              )}
            </div>
            
            {/* INPUT AREA (fixed at bottom) */}
            <div style={{
              padding: '12px 20px',
              backgroundColor: '#141414',
              borderTop: '1px solid #222',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              position: 'sticky',
              bottom: 0
            }}>
              <input
                type="text"
                value={askText}
                onChange={(e) => setAskText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendAsk()}
                placeholder="What did they mean by...?"
                style={{
                  flex: 1,
                  height: 44,
                  background: '#1e1e2e',
                  border: '1px solid #333',
                  borderRadius: 20,
                  padding: '0 16px',
                  fontSize: 16, // Important: 16px prevents iOS auto-zoom
                  color: '#fff',
                  outline: 'none',
                }}
              />
              <button
                onClick={sendAsk}
                disabled={askLoading}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: askLoading ? '#4f46e5' : '#6366f1', // Indigo
                  color: '#fff',
                  cursor: askLoading ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M2 21L23 12L2 3V10L17 12L2 14V21Z" fill={askLoading ? "#93c5fd" : "#fff"} />
                </svg>
              </button>
            </div>
          </div>
          <style>{`
            @keyframes bounce {
              0%, 80%, 100% { transform: translateY(0) scale(1); }
              40% { transform: translateY(-8px) scale(1.2); }
            }
          `}</style>
        </div>
      )}
    </div>
  )
}