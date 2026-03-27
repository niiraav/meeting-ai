import { NextResponse } from 'next/server'

// WebSocket connections are handled by server.js (ws://localhost:8080).
// Next.js App Router does not natively support WebSocket upgrades,
// so this endpoint is a health check / discovery helper.

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    wsUrl: 'ws://localhost:8080',
    note: 'Connect to wsUrl for the Gemini Live WebSocket proxy',
  })
}
