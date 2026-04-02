'use client'

interface Props {
  label: string
  content: string
  tag?: string
  meetingReference?: string
  onTap: () => void
}

export default function SuggestionCard({ label, content, tag, meetingReference, onTap }: Props) {
  return (
    <button
      onClick={onTap}
      className="card-in w-full text-left border-0 cursor-pointer rounded-2xl"
      style={{
        background: '#141414',
        border: '1px solid #222',
        padding: 16,
        borderRadius: 16,
      }}
    >
        <div className="flex items-center justify-between mb-2">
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
            {label}
          </span>
          {tag && (
            <span
              style={{
                fontSize: 10,
                color: '#555',
                background: '#1a1a1a',
                padding: '3px 8px',
                borderRadius: 4,
              }}
            >
              {tag}
            </span>
          )}
        </div>
        
        {meetingReference && (
          <div
            style={{
              fontSize: 10,
              color: '#818cf8',
              background: '#1a1a2e',
              padding: '2px 6px',
              borderRadius: 12,
              marginBottom: 8,
              display: 'inline-block',
              alignSelf: 'flex-start'
            }}
          >
            ↩ {meetingReference}
          </div>
        )}
      <p
        style={{
          fontSize: 15,
          color: '#fff',
          lineHeight: 1.5,
          margin: 0,
          marginBottom: 12,
        }}
      >
        {content}
      </p>
      <span style={{ fontSize: 11, color: '#444' }}>Tap to expand</span>
    </button>
  )
}
