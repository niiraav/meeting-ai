'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Project, Meeting, ActionItem } from '@/types'

function formatDate(dateStr: string): string {
  const d = new Date(dateStr)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]}`
}

function formatDateFull(dateStr: string): string {
  const d = new Date(dateStr)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}

// Intelligence data type
type IntelligenceData = {
  recurringThemes: string[];
  stuckQuestions: string[];
  assumptionCount: number;
  allAssumptions: string[];
  momentumStatus: 'active' | 'slowing' | 'stalled';
  daysSinceLastMeeting: number;
  totalDecisions: number;
  totalOpenQuestions: number;
  resolvedQuestions: number;
};

export default function ProjectDetailPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params.projectId as string
  
  const [project, setProject] = useState<Project | null>(null)
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null)
  const [loading, setLoading] = useState(true)
  const [intelligenceLoading, setIntelligenceLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedMeeting, setExpandedMeeting] = useState<string | null>(null)
  const [showAllAssumptions, setShowAllAssumptions] = useState(false)
  // Pre-compute resolved questions for the entire project
  const resolvedQuestionMap = useRef<Map<string, boolean>>(new Map())

  useEffect(() => {
    if (!project || project.meetings.length < 2) return

    const map = new Map<string, boolean>()
    const meetings = [...project.meetings].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    )

    for (let i = 0; i < meetings.length; i++) {
      for (const openQuestion of meetings[i].openQuestions) {
        const key = `${meetings[i].id}::${openQuestion}`
        if (map.has(key)) continue

        // Check if any later meeting's decisions resolve this question
        for (let j = i + 1; j < meetings.length; j++) {
          const laterMeeting = meetings[j]
          const questionWords = openQuestion
            .toLowerCase()
            .split(/\W+/)
            .filter((w) => w.length > 2)

          const foundInLater = laterMeeting.decisions.some((dec) => {
            const decisionWords = dec
              .toLowerCase()
              .split(/\W+/)
              .filter((w) => w.length > 2)
            const commonWords = questionWords.filter((word) =>
              decisionWords.includes(word)
            )
            return commonWords.length >= 4
          })

          if (foundInLater) {
            map.set(key, true)
            break
          }
        }
      }
    }

    resolvedQuestionMap.current = map
  }, [project])

  const [expandedSections, setExpandedSections] = useState<Record<string, Record<string, boolean>>>({
    decisions: {},
    openQuestions: {},
    assumptions: {},
    actionItems: {}
  })

  const scrollAnchorRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const fetchProject = async () => {
      try {
        const res = await fetch(`/api/projects`)
        if (!res.ok) throw new Error('Failed to load project')
        const projects: Project[] = await res.json()
        const foundProject = projects.find(p => p.id === projectId)
        if (!foundProject) {
          throw new Error('Project not found')
        }
        setProject(foundProject)
        
        // Now fetch intelligence if project has 2 or more meetings
        if (foundProject.meetings.length >= 2) {
          fetchIntelligence()
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load project')
      } finally {
        setLoading(false)
      }
    }

    const fetchIntelligence = async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}/intelligence`)
        if (!res.ok) throw new Error('Failed to load intelligence')
        const data: IntelligenceData = await res.json()
        setIntelligence(data)
      } catch (err) {
        console.error('Error loading intelligence:', err)
      } finally {
        setIntelligenceLoading(false)
      }
    }

    fetchProject()
  }, [projectId])

  // Handle auto-scroll to anchor when sections expand
  useEffect(() => {
    if (scrollAnchorRef.current) {
      scrollAnchorRef.current.scrollIntoView({ behavior: 'smooth' })

      // Remove anchor after scroll
      const timer = setTimeout(() => {
        scrollAnchorRef.current = null
      }, 300)

      return () => clearTimeout(timer)
    }
  }, [expandedSections])

  if (loading || (project?.meetings.length! >= 2 && intelligenceLoading)) {
    return (
      <div 
        style={{ 
          minHeight: '100dvh', 
          background: '#0a0a0a',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 20,
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <div style={{
          width: 64, height: 64, borderRadius: '50%', border: '3px solid #222',
          borderTopColor: '#6366f1',
          animation: 'spin 1s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <p style={{ color: '#fff', fontSize: 16, fontWeight: 500, margin: 0 }}>
          {intelligenceLoading ? 'Loading project intelligence...' : 'Loading project...'}
        </p>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div 
        style={{ 
          minHeight: '100dvh', 
          background: '#0a0a0a',
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          justifyContent: 'center', 
          gap: 16,
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <p style={{ color: '#f87171', fontSize: 15, margin: 0, textAlign: 'center' }}>{error || 'Project not found'}</p>
        <button
          onClick={() => router.push('/projects')}
          style={{ height: 44, padding: '0 24px', background: '#6366f1', color: '#fff', border: 0, borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer', marginTop: 8 }}
        >
          Back to projects
        </button>
      </div>
    )
  }

  // Calculate basic project metrics
  const totalOpenQuestions = project.meetings.reduce(
    (sum, meeting) => sum + meeting.openQuestions.length, 
    0
  )
  const totalAssumptions = project.meetings.reduce(
    (sum, meeting) => sum + meeting.assumptions.length, 
    0
  )
  const totalPendingActions = project.meetings.reduce(
    (sum, meeting) => sum + meeting.actionItems.filter(ai => !ai.done).length, 
    0
  )
  const lastMeetingDate = project.meetings.length > 0 
    ? formatDateFull(project.meetings[project.meetings.length - 1].date) 
    : null

  // Get momentum status text and color
  const getStatusInfo = () => {
    if (!intelligence) {
      // Fallback to basic calculation
      if (project.meetings.length === 0) return { text: 'No meetings', color: '#888' }
      
      const lastMeetingDate = new Date(project.meetings[project.meetings.length - 1].date)
      const today = new Date()
      const diffTime = Math.abs(today.getTime() - lastMeetingDate.getTime())
      const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
      
      if (days <= 14) return { text: 'Active — meeting regularly', color: '#4ade80' }
      if (days <= 30) return { text: 'Slowing — no meeting in 2 weeks', color: '#fbbf24' }
      return { text: 'Stalled — no meeting in a month', color: '#f87171' }
    }
    
    // Use intelligence-provided status
    if (intelligence.momentumStatus === 'active') {
      return { text: 'Active — meeting regularly', color: '#4ade80' }
    } else if (intelligence.momentumStatus === 'slowing') {
      return { text: 'Slowing — no meeting in 2 weeks', color: '#fbbf24' }
    } else {
      return { text: 'Stalled — no meeting in a month', color: '#f87171' }
    }
  }

  const statusInfo = getStatusInfo()

  return (
    <div 
      style={{ 
        minHeight: '100dvh', 
        background: '#0a0a0a',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)',
        paddingLeft: 16,
        paddingRight: 16,
        overflowX: 'hidden',
      }}
    >
      {/* Header */}
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: 12, 
        paddingBottom: 16,
        position: 'sticky',
        top: 0,
        background: '#0a0a0a',
        zIndex: 10,
        paddingTop: 8
      }}>
        <button
          onClick={() => router.push('/projects')}
          style={{ 
            background: 'none', 
            border: 'none', 
            cursor: 'pointer', 
            padding: 4,
            flexShrink: 0,
            height: 40,
            width: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M15 18L9 12L15 6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div style={{ flex: 1, minWidth: 0 /* Allow text truncation */ }}>
          <h1 
            style={{ 
              fontSize: 17, 
              fontWeight: 600, 
              color: '#fff', 
              margin: '0 0 2px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {project.name}
          </h1>
          <p style={{ fontSize: 13, color: '#555', margin: 0, whiteSpace: 'nowrap' }}>
            {project.meetings.length} {project.meetings.length === 1 ? 'meeting' : 'meetings'}
          </p>
        </div>
        <button
          onClick={() => router.push(`/meeting/${projectId}`)}
          style={{
            height: 32,
            padding: '0 14px',
            background: '#6366f1',
            color: '#fff',
            border: 'none',
            borderRadius: 16,
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          Start meeting
        </button>
      </div>

      {/* Project Intelligence Panel - Only show if project has 2+ meetings */}
      {project.meetings.length >= 2 && intelligence && (
        <div 
          style={{ 
            background: '#0d1f0f', 
            border: '1px solid #1a3a1a', 
            borderRadius: 20, 
            padding: 20, 
            marginBottom: 24,
          }}
        >
          <p style={{ 
            fontSize: 12, 
            color: '#4ade80', 
            margin: '0 0 16px', 
            textTransform: 'uppercase', 
            letterSpacing: '0.08em', 
            fontWeight: 600 
          }}>
            Recurring themes
          </p>
          
          {/* Render each intelligence item as a row, but only if it has content */}
          {/* Recurring themes */}
          {intelligence.recurringThemes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 8, height: 8, background: '#4ade80', borderRadius: '50%' }} />
                <span style={{ fontSize: 12, color: '#4ade80', fontWeight: 500 }}>Recurring themes</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {intelligence.recurringThemes.slice(0, 3).map((theme, idx) => (
                  <span 
                    key={idx}
                    style={{ 
                      fontSize: 12, 
                      color: '#86efac', 
                      background: '#1a2e1a',
                      borderRadius: 20, 
                      padding: '4px 12px',
                    }}
                  >
                    {theme.split(' ').slice(0, 4).join(' ')}
                  </span>
                ))}
              </div>
            </div>
          )}
          
          {/* Stuck questions */}
          {intelligence.stuckQuestions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 8, height: 8, background: '#fbbf24', borderRadius: '50%' }} />
                <span style={{ fontSize: 12, color: '#fbbf24', fontWeight: 500 }}>Keep coming up</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {intelligence.stuckQuestions.slice(0, 3).map((q, idx) => (
                  <span key={idx} style={{ fontSize: 12, color: '#aaa' }}>
                    {q.length > 60 ? q.substring(0, 60) + '...' : q}
                  </span>
                ))}
                {intelligence.stuckQuestions.length > 3 && (
                  <span style={{ fontSize: 12, color: '#666' }}>
                    + {intelligence.stuckQuestions.length - 3} more
                  </span>
                )}
              </div>
            </div>
          )}
          
          {/* Assumption debt */}
          {intelligence.assumptionCount > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 8, height: 8, background: '#f87171', borderRadius: '50%' }} />
                <span style={{ fontSize: 12, color: '#f87171', fontWeight: 500 }}>Never verified</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#aaa' }}>
                  {intelligence.assumptionCount} assumptions
                </span>
              </div>
              
              {/* Toggle for all assumptions */}
              <button 
                onClick={() => setShowAllAssumptions(!showAllAssumptions)}
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  color: '#818cf8', 
                  fontSize: 12, 
                  cursor: 'pointer', 
                  marginTop: 4,
                  textAlign: 'left' 
                }}>
                {showAllAssumptions ? 'Hide' : 'Show all assumptions'}
              </button>
              
              {/* List of assumptions when expanded */}
              {showAllAssumptions && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  {intelligence.allAssumptions.map((assumption, idx) => (
                    <span key={idx} style={{ fontSize: 12, color: '#ccc', lineHeight: 1.4 }}>
                      {assumption}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          
          {/* Momentum */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 8, height: 8, background: '#818cf8', borderRadius: '50%' }} />
              <span style={{ fontSize: 12, color: '#818cf8', fontWeight: 500 }}>Momentum</span>
            </div>
            <span style={{ fontSize: 12, color: statusInfo.color }}>
              {statusInfo.text}
            </span>
          </div>
        </div>
      )}

      {/* Meetings Timeline */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ 
          fontSize: 11, 
          color: '#555', 
          margin: 0, 
          textTransform: 'uppercase', 
          letterSpacing: '0.08em', 
          fontWeight: 600 
        }}>
          Meetings
        </h2>
        <span style={{ fontSize: 11, color: '#666' }}>
          {project.meetings.length}
        </span>
      </div>

      {project.meetings.length === 0 ? (
        <div style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          justifyContent: 'center', 
          paddingTop: 40,
          paddingBottom: 40,
          gap: 8,
        }}>
          <p style={{ color: '#444', margin: 0 }}>No meetings yet</p>
          <p style={{ color: '#555', fontSize: 12, margin: 0, textAlign: 'center' }}>
            Start your first meeting to begin building project intelligence
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {project.meetings.slice().reverse().map((meeting) => (
            <div 
              key={meeting.id} 
              style={{
                background: '#141414',
                border: '1px solid #1e1e1e',
                borderRadius: 16,
                padding: 16,
                position: 'relative'
              }}
            >
              {/* Vertical timeline connector */}
              <div 
                style={{ 
                  position: 'absolute', 
                  left: -8, 
                  top: 0, 
                  height: '100%', 
                  width: 2,
                  background: meeting.id === (project.meetings[project.meetings.length - 1]?.id) ? '#000' : '#222',
                }} 
              />
              <div 
                style={{ cursor: 'pointer', marginLeft: 8 }}
                onClick={() => setExpandedMeeting(expandedMeeting === meeting.id ? null : meeting.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ fontSize: 14, fontWeight: 500, color: '#fff', margin: 0 }}>
                    {formatDate(meeting.date)}
                  </h3>
                  <span style={{ 
                    fontSize: 12, 
                    color: '#555',
                    background: '#1e1e1e',
                    padding: '2px 8px',
                    borderRadius: 12
                  }}>
                    {meeting.durationMinutes} min
                  </span>
                </div>
                
                {meeting.summary && (
                  <p 
                    style={{ 
                      fontSize: 12, 
                      color: '#666', 
                      margin: '8px 0 0',
                      display: '-webkit-box',
                      WebkitLineClamp: expandedMeeting === meeting.id ? 'unset' : 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {meeting.summary}
                  </p>
                )}
                
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <span style={{ 
                    fontSize: 11, 
                    fontWeight: 600, 
                    color: '#9ca3af', 
                    background: '#1f2a3a', 
                    padding: '3px 7px', 
                    borderRadius: 12 
                  }}>
                    {meeting.decisions.length} decisions
                  </span>
                  <span style={{ 
                    fontSize: 11, 
                    fontWeight: 600, 
                    color: '#fbbf24', 
                    background: '#2a231f', 
                    padding: '3px 7px', 
                    borderRadius: 12 
                  }}>
                    {meeting.openQuestions.length} open Qs
                  </span>
                  <span style={{ 
                    fontSize: 11, 
                    fontWeight: 600, 
                    color: '#818cf8', 
                    background: '#22243a', 
                    padding: '3px 7px', 
                    borderRadius: 12 
                  }}>
                    {meeting.actionItems.filter(a => !a.done).length} actions
                  </span>
                </div>
              </div>
              
              {/* Expanded content */}
              {expandedMeeting === meeting.id && (
                <div 
                  style={{ 
                    marginTop: 16,
                    paddingTop: 16,
                    borderTop: expandedMeeting === meeting.id ? '1px solid #222' : 'none',
                    maxHeight: expandedMeeting === meeting.id ? '1000px' : '0',
                    overflow: 'hidden',
                    transition: expandedMeeting === meeting.id ? 'max-height 0.3s ease-out' : 'max-height 0.3s ease-in',
                  }}
                >
                  {/* Separate sections with headers */}
                  {/* DECISIONS Section */}                
                  <div 
                    style={{ 
                      marginBottom: 16, 
                      cursor: expandedMeeting === meeting.id ? 'pointer' : 'default',
                      borderTop: '1px solid #222',
                      paddingTop: 8
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedSections(prev => ({
                        ...prev,
                        decisions: {
                          ...prev.decisions,
                          [meeting.id]: !prev.decisions[meeting.id]
                        }
                      }))
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          fontWeight: 600,
                          color: '#4ade80',
                          padding: '2px 6px'
                        }}
                      >
                        DECISIONS
                      </span>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          color: '#4ade80',
                          background: '#1a1f3a', 
                          padding: '2px 6px', 
                          borderRadius: 12,
                          textTransform: 'uppercase'
                        }}
                      >
                        {meeting.decisions.length}
                      </span>
                    </div>
                    
                    {expandedSections.decisions[meeting.id] && (
                      <div ref={scrollAnchorRef}>
                        {meeting.decisions.length > 0 ? 
                              meeting.decisions.map((decision, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                                  <span style={{ color: '#4ade80', fontSize: 13, flexShrink: 0 }}>✓</span>
                                  <span style={{ fontSize: 13, color: '#ccc', lineHeight: 1.5 }}>{decision}</span>
                                </div>
                              ))
                          : (
                        <span style={{ fontSize: 13, color: '#444', lineHeight: 1.5 }}>No decisions recorded</span>
                          )
                        }
                      </div>
                    )}
                  </div>
                  
                  {/* OPEN QUESTIONS Section */}
                  <div 
                    style={{ 
                      marginBottom: 16, 
                      cursor: expandedMeeting === meeting.id ? 'pointer' : 'default',
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedSections(prev => ({
                        ...prev,
                        openQuestions: {
                          ...prev.openQuestions,
                          [meeting.id]: !prev.openQuestions[meeting.id]
                        }
                      }))
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          fontWeight: 600,
                          color: '#fbbf24',
                          padding: '2px 6px'
                        }}
                      >
                        OPEN QUESTIONS
                      </span>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          color: '#fbbf24',
                          background: '#2a231f', 
                          padding: '2px 6px', 
                          borderRadius: 12,
                          textTransform: 'uppercase'
                        }}
                      >
                        {meeting.openQuestions.length}
                      </span>
                    </div>
                    
                    {expandedSections.openQuestions[meeting.id] && (
                      <div ref={scrollAnchorRef}>
                        {!meeting.openQuestions.length ? (
                          <span style={{ fontSize: 13, color: '#444', lineHeight: 1.5 }}>No open questions</span>
                        ) : (
                          meeting.openQuestions.map((question, i) => {
                            const isResolved = resolvedQuestionMap.current.get(
                              `${meeting.id}::${question}`
                            )
                            return (
                              <div
                                key={i}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 8,
                                  marginBottom: 8,
                                }}
                              >
                                <span
                                  style={{
                                    color: '#fbbf24',
                                    fontSize: 13,
                                    flexShrink: 0,
                                  }}
                                >
                                  ?
                                </span>
                                <span
                                  style={{
                                    fontSize: 13,
                                    color: isResolved ? '#6b7280' : '#ccc',
                                    lineHeight: 1.5,
                                    flex: 1,
                                  }}
                                >
                                  {question}
                                </span>
                                {isResolved && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      color: '#4ade80',
                                      background: '#0f1e15',
                                      border: '1px solid #1a3a1a',
                                      borderRadius: 4,
                                      padding: '2px 6px',
                                      flexShrink: 0,
                                    }}
                                  >
                                    Resolved
                                  </span>
                                )}
                              </div>
                            )
                          })
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* ASSUMPTIONS Section */}
                  <div 
                    style={{ 
                      marginBottom: 16, 
                      cursor: expandedMeeting === meeting.id ? 'pointer' : 'default',
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedSections(prev => ({
                        ...prev,
                        assumptions: {
                          ...prev.assumptions,
                          [meeting.id]: !prev.assumptions[meeting.id]
                        }
                      }))
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          fontWeight: 600,
                          color: '#f87171',
                          padding: '2px 6px'
                        }}
                      >
                        ASSUMPTIONS
                      </span>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          color: '#f87171',
                          background: '#3a231f', 
                          padding: '2px 6px', 
                          borderRadius: 12,
                          textTransform: 'uppercase'
                        }}
                      >
                        {meeting.assumptions.length}
                      </span>
                    </div>
                    
                    {expandedSections.assumptions[meeting.id] && (
                      <div ref={scrollAnchorRef}>
                        <span style={{ fontSize: 11, color: '#444'}}>Stated as fact, not verified</span>
                        {!meeting.assumptions.length ? (
                          <span style={{ fontSize: 13, color: '#444', lineHeight: 1.5, display: 'block', marginTop: 4 }}>No assumptions</span>
                        ) : (
                          meeting.assumptions.map((assumption, i) => (
                            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                              <span style={{ color: '#f87171', fontSize: 13, flexShrink: 0 }}>!</span>
                              <span style={{ fontSize: 13, color: '#ccc', lineHeight: 1.5 }}>{assumption}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* ACTION ITEMS Section */}
                  <div 
                    style={{ 
                      marginBottom: 16, 
                      cursor: expandedMeeting === meeting.id ? 'pointer' : 'default',
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedSections(prev => ({
                        ...prev,
                        actionItems: {
                          ...prev.actionItems,
                          [meeting.id]: !prev.actionItems[meeting.id]
                        }
                      }))
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          fontWeight: 600,
                          color: '#818cf8',
                          padding: '2px 6px'
                        }}
                      >
                        ACTION ITEMS
                      </span>
                      <span 
                        style={{ 
                          fontSize: 11, 
                          color: '#818cf8',
                          background: '#2a243a', 
                          padding: '2px 6px', 
                          borderRadius: 12,
                          textTransform: 'uppercase'
                        }}
                      >
                        {meeting.actionItems.length}
                      </span>
                    </div>
                    
                    {expandedSections.actionItems[meeting.id] && (
                      <div>
                        {!meeting.actionItems.length ? (
                          <span style={{ fontSize: 13, color: '#444', lineHeight: 1.5 }}>No action items</span>
                        ) : (
                          meeting.actionItems.map((item: ActionItem) => (
                            <div key={item.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                              <span style={{ 
                                fontSize: 13, 
                                color: item.done ? '#6b7280' : '#818cf8', 
                                textDecoration: item.done ? 'line-through' : 'none'
                              }}>
                                {item.done ? '☑' : '☐'}
                              </span>
                              <span style={{ 
                                fontSize: 13, 
                                color: item.done ? '#666' : '#ccc', 
                                textDecoration: item.done ? 'line-through' : 'none',
                                lineHeight: 1.5
                              }}>
                                {item.text}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}