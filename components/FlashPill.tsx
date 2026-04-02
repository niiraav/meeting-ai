'use client'

import { FlashInsight, FlashType } from '@/types'

const TYPE_STYLES: Record<FlashType, { bg: string; color: string }> = {
  DEFINE:     { bg: '#1a1f3a', color: '#818cf8' },
  ASSUMPTION: { bg: '#1c1810', color: '#fbbf24' },
  CONFLICT:   { bg: '#1f1010', color: '#f87171' },
  DECISION:   { bg: '#0f1e15', color: '#4ade80' },
  PROGRESS:   { bg: '#0e1a1e', color: '#22d3ee' },
  SCOPE:      { bg: '#1e1020', color: '#c084fc' },
}

interface Props {
  insight: FlashInsight
  onTap: () => void
}

export default function FlashPill({ insight, onTap }: Props) {
  const styles = TYPE_STYLES[insight.type]

  return (
    <button
      onClick={onTap}
      className="pill-in flex-shrink-0 flex items-center gap-2 rounded-full px-3 cursor-pointer border-0 outline-none"
      style={{
        height: 32,
        background: styles.bg,
        color: styles.color,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontSize: 10,
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: styles.color,
          whiteSpace: 'nowrap',
        }}
      >
        {insight.type}
      </span>
      <span
        style={{
          fontSize: 12,
          color: '#fff',
          whiteSpace: 'nowrap',
          maxWidth: 160,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {insight.text}
      </span>
    </button>
  )
}
