'use client'

import { useRef, useState, useCallback } from 'react'

export function useAudioCapture(onData: (buffer: ArrayBuffer) => void) {
  const [isCapturing, setIsCapturing] = useState(false)
  const audioContextRef = useRef<AudioContext | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)

  const startCapture = useCallback(async () => {
    // Must be called from a user gesture for iOS Safari
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    })
    streamRef.current = stream

    // iOS Safari may not support 16000 sample rate — AudioContext will resample
    const audioContext = new AudioContext({ sampleRate: 16000 })
    audioContextRef.current = audioContext

    // Resume is required on iOS after user gesture
    if (audioContext.state === 'suspended') {
      await audioContext.resume()
    }

    const source = audioContext.createMediaStreamSource(stream)
    sourceRef.current = source

    // ScriptProcessor is deprecated but has the best iOS Safari support
    const processor = audioContext.createScriptProcessor(4096, 1, 1)
    processorRef.current = processor

    processor.onaudioprocess = (e) => {
      const float32 = e.inputBuffer.getChannelData(0)
      const int16 = new Int16Array(float32.length)
      for (let i = 0; i < float32.length; i++) {
        const clamped = Math.max(-1, Math.min(1, float32[i]))
        int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
      }
      onData(int16.buffer)
    }

    source.connect(processor)
    // Connect to destination to keep processor alive (iOS requirement)
    processor.connect(audioContext.destination)

    setIsCapturing(true)
  }, [onData])

  const stopCapture = useCallback(() => {
    try {
      processorRef.current?.disconnect()
      sourceRef.current?.disconnect()
      streamRef.current?.getTracks().forEach((t) => t.stop())
      audioContextRef.current?.close()
    } catch {
      // Ignore cleanup errors
    }
    processorRef.current = null
    sourceRef.current = null
    streamRef.current = null
    audioContextRef.current = null
    setIsCapturing(false)
  }, [])

  return { startCapture, stopCapture, isCapturing }
}
