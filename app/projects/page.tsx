'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'

interface Project {
  id: string
  name: string
  createdAt: string
  meetings: {
    id: string
    date: string
    durationMinutes: number
    summary: string
    decisions: string[]
    openQuestions: string[]
    assumptions: string[]
    actionItems: { id: string; text: string; done: boolean }[]
    keyPeople: string[]
    blockers: string[]
    watchOut: string
    transcript: string
  }[]
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]}`
}

function SkeletonCard() {
  return (
    <div
      className="skeleton rounded-2xl"
      style={{ height: 120, borderRadius: 16, marginBottom: 10 }}
    />
  )
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreateSheet, setShowCreateSheet] = useState(false)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/projects')
      if (!res.ok) throw new Error('Failed to load projects')
      const data = await res.json()
      setProjects(data)
    } catch {
      setError('Could not load projects. Please refresh.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchProjects()
  }, [fetchProjects])

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name || name.length > 60) return
    setCreating(true)
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!res.ok) throw new Error('Failed to create project')
      const project = await res.json()
      setProjects((prev) => [project, ...prev])
      setNewName('')
      setShowCreateSheet(false)
    } catch {
      setError('Failed to create project')
    } finally {
      setCreating(false)
    }
  }

  // Focus input when sheet opens
  useEffect(() => {
    if (showCreateSheet && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 100)
    }
  }, [showCreateSheet])

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: '#0a0a0a',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'calc(env(safe-area-inset-bottom) + 80px)',
        paddingLeft: 16,
        paddingRight: 16,
        overflowY: 'auto',
        overflowX: 'hidden',
      }}
    >
      {/* HEADER */}
      <div style={{ paddingTop: 20, paddingBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 500, color: '#fff', margin: 0 }}>Meeting AI</h1>
        <p style={{ fontSize: 13, color: '#555', margin: '4px 0 0' }}>Your project intelligence</p>
      </div>

      {/* ERROR */}
      {error && (
        <div style={{ background: '#1f1010', color: '#f87171', fontSize: 13, padding: '10px 16px', borderRadius: 12, marginBottom: 12 }}>
          {error}
          <button onClick={() => setError(null)} style={{ marginLeft: 12, color: '#f87171', background: 'none', border: 0, cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* LOADING */}
      {loading && (
        <div>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {/* EMPTY STATE */}
      {!loading && !error && projects.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 60, gap: 12 }}>
          <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
            <circle cx="40" cy="40" r="39" stroke="#222" strokeWidth="2" />
            <rect x="32" y="20" width="16" height="28" rx="8" fill="#444" />
            <path d="M24 42c0 8.837 7.163 16 16 16s16-7.163 16-16" stroke="#444" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="40" y1="58" x2="40" y2="64" stroke="#444" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="32" y1="64" x2="48" y2="64" stroke="#444" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <p style={{ color: '#fff', fontSize: 15, margin: 0, textAlign: 'center' }}>No projects yet</p>
          <p style={{ color: '#555', fontSize: 13, margin: 0, textAlign: 'center' }}>Create your first project to get started</p>
        </div>
      )}

      {/* PROJECT LIST */}
      {!loading && projects.map((project) => {
        const lastMeeting = project.meetings.length > 0 ? project.meetings[project.meetings.length - 1] : null
        return (
          <div
            key={project.id}
            style={{
              background: '#141414',
              border: '1px solid #1e1e1e',
              borderRadius: 16,
              padding: 16,
              marginBottom: 10,
            }}
          >
            {/* Card header - clickable to go to project details */}
            <div 
              onClick={() => router.push(`/projects/${project.id}`)}
              style={{ cursor: 'pointer' }}
            >
              {/* Top row */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 16, fontWeight: 500, color: '#fff' }}>{project.name}</span>
                <span style={{ fontSize: 11, color: '#666', background: '#1a1a1a', padding: '3px 10px', borderRadius: 12 }}>
                  {project.meetings.length} {project.meetings.length === 1 ? 'meeting' : 'meetings'}
                </span>
              </div>

              {/* Second row */}
              <div style={{ fontSize: 13, color: '#555', marginTop: 6 }}>
                {lastMeeting ? `Last met ${formatDate(lastMeeting.date)}` : 'No meetings yet'}
              </div>

              {/* Third row: summary */}
              {lastMeeting && lastMeeting.summary && (
                <p style={{ fontSize: 12, color: '#444', marginTop: 6, marginBottom: 0, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {lastMeeting.summary}
                </p>
              )}
            </div>

            <button
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/meeting/${project.id}`);
              }}
              style={{
                width: '100%',
                height: 44,
                background: '#6366f1',
                color: '#fff',
                border: 0,
                borderRadius: 12,
                fontSize: 15,
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: 12,
              }}
            >
              Start meeting
            </button>
          </div>
        )
      })}

      {/* CREATE NEW PROJECT FLOATING BUTTON */}
      {!showCreateSheet && (
        <button
          onClick={() => setShowCreateSheet(true)}
          className="card-in"
          style={{
            position: 'fixed',
            bottom: 'calc(env(safe-area-inset-bottom) + 20px)',
            left: '50%',
            transform: 'translateX(-50%)',
            height: 48,
            padding: '0 28px',
            background: '#6366f1',
            color: '#fff',
            border: 0,
            borderRadius: 24,
            fontSize: 15,
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            zIndex: 30,
          }}
        >
          + New project
        </button>
      )}

      {/* CREATE BOTTOM SHEET */}
      {showCreateSheet && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => !creating && setShowCreateSheet(false)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50"
            style={{
              background: '#141414',
              borderRadius: '20px 20px 0 0',
              padding: '16px 20px',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)',
            }}
          >
            <div className="mx-auto mb-4" style={{ width: 40, height: 4, background: '#333', borderRadius: 2 }} />
            <p style={{ fontSize: 17, fontWeight: 600, color: '#fff', margin: '0 0 16px' }}>New project</p>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                placeholder="Project name"
                maxLength={60}
                style={{
                  flex: 1,
                  height: 48,
                  background: '#1a1a1a',
                  border: '1px solid #333',
                  borderRadius: 10,
                  padding: '0 14px',
                  fontSize: 15,
                  color: '#fff',
                  outline: 'none',
                }}
              />
            </div>
            <button
              onClick={handleCreate}
              disabled={!newName.trim() || creating}
              style={{
                width: '100%',
                height: 48,
                background: newName.trim() ? '#6366f1' : '#222',
                color: newName.trim() ? '#fff' : '#555',
                border: 0,
                borderRadius: 10,
                fontSize: 15,
                fontWeight: 600,
                cursor: newName.trim() ? 'pointer' : 'default',
                marginTop: 12,
                opacity: creating ? 0.7 : 1,
              }}
            >
              {creating ? 'Creating…' : 'Create'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
