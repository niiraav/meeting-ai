'use client'

import { useEffect, useRef } from 'react'
import { FlashInsight } from '@/types'
import FlashPill from './FlashPill'

interface Props {
  insights: FlashInsight[]
  onPillTap: (insight: FlashInsight) => void
}

export default function FlashStrip({ insights, onPillTap }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to the newest pill on the right
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ left: scrollRef.current.scrollWidth, behavior: 'smooth' })
    }
  }, [insights.length])

  return (
    <div
      ref={scrollRef}
      className="scrollbar-hide flex items-center gap-2 overflow-x-auto"
      style={{ height: 52, paddingLeft: 16, paddingRight: 16 }}
    >
      {insights.length === 0 ? (
        <span style={{ fontSize: 13, color: '#333', whiteSpace: 'nowrap' }}>
          Insights will appear here…
        </span>
      ) : (
        insights.map((insight) => (
          <FlashPill key={insight.id} insight={insight} onTap={() => onPillTap(insight)} />
        ))
      )}
    </div>
  )
}
