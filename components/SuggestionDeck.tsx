'use client'

import { useState } from 'react'
import { Suggestion } from '@/types'
import SuggestionCard from './SuggestionCard'

interface Props {
  suggestions: Suggestion | null
  isRecording: boolean
  onStartMeeting: () => void
}

interface ExpandedCard {
  label: string
  content: string
  reasoning?: string
}

export default function SuggestionDeck({ suggestions, isRecording, onStartMeeting }: Props) {
  const [expandedCard, setExpandedCard] = useState<ExpandedCard | null>(null)

  if (!isRecording && !suggestions) {
    // Idle state — show start prompt
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 px-6">
        {/* Mic icon */}
        <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
          <circle cx="40" cy="40" r="39" stroke="#222" strokeWidth="2" />
          <rect x="32" y="20" width="16" height="28" rx="8" fill="#444" />
          <path
            d="M24 42c0 8.837 7.163 16 16 16s16-7.163 16-16"
            stroke="#444"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <line x1="40" y1="58" x2="40" y2="64" stroke="#444" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="32" y1="64" x2="48" y2="64" stroke="#444" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <p style={{ color: '#555', fontSize: 15, margin: 0, textAlign: 'center' }}>
          Tap start to begin
        </p>
        <button
          onClick={onStartMeeting}
          style={{
            width: '100%',
            height: 52,
            background: '#6366f1',
            color: '#fff',
            border: 0,
            borderRadius: 12,
            fontSize: 16,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Start meeting
        </button>
      </div>
    )
  }

  if (isRecording && !suggestions) {
    // Skeleton state
    return (
      <div className="flex flex-col gap-3 h-full overflow-y-auto scrollbar-hide" style={{ padding: '0 0 8px' }}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="skeleton rounded-2xl"
            style={{ height: 110, border: '1px solid #1a1a1a', borderRadius: 16 }}
          />
        ))}
      </div>
    )
  }

  if (!suggestions) return null

  const cards = [
    { label: 'FOLLOW-UP', content: suggestions.followUp, reference: suggestions.meetingReference },
    { label: 'WHAT TO SAY', content: suggestions.whatToSay, reference: suggestions.meetingReference },
    { label: 'DEEPER', content: suggestions.deeper, reference: suggestions.meetingReference },
  ]

  return (
    <>
      <div
        key={suggestions.followUp}
        className="flex flex-col gap-3 h-full overflow-y-auto scrollbar-hide"
        style={{ padding: '0 0 8px' }}
      >
        {cards.map((card) => (
          <SuggestionCard
            key={card.label}
            label={card.label}
            content={card.content}
            meetingReference={card.reference}
            onTap={() =>
              setExpandedCard({
                label: card.label,
                content: card.content,
                reasoning: suggestions.reasoning,
              })
            }
          />
        ))}
      </div>

      {/* Expanded card bottom sheet */}
      {expandedCard && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setExpandedCard(null)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl"
            style={{ background: '#141414', padding: '12px 20px 40px' }}
          >
            <div
              className="mx-auto mb-4"
              style={{ width: 40, height: 4, background: '#333', borderRadius: 2 }}
            />
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#818cf8',
                background: '#1a1f3a',
                padding: '3px 8px',
                borderRadius: 4,
              }}
            >
              {expandedCard.label}
            </span>
            <p style={{ fontSize: 16, color: '#fff', lineHeight: 1.6, marginTop: 12 }}>
              {expandedCard.content}
            </p>
            {expandedCard.reasoning && (
              <p style={{ fontSize: 13, color: '#666', lineHeight: 1.5, marginTop: 8, borderTop: '1px solid #222', paddingTop: 12 }}>
                {expandedCard.reasoning}
              </p>
            )}
          </div>
        </>
      )}
    </>
  )
}
