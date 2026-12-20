import React, { useCallback, useEffect, useRef } from 'react'
import { audioEngine, type DeckId, type WaveformData } from '../audio/AudioEngine'

interface WaveformProps {
  deck: DeckId
  isPlaying: boolean
  playhead: number
  duration: number
  onSeek: (time: number) => void
  loop: boolean
  compact?: boolean
  className?: string
}

const BAR_MIN_HEIGHT = 0.15
const BAR_MAX_HEIGHT = 0.95
const NORMALIZATION_FACTOR = 2.5
const WAVEFORM_COLOR_A = '#00f0ff'
const WAVEFORM_COLOR_B = '#ff6600'
const PLAYHEAD_COLOR = '#ffffff'
const PLAYED_COLOR = 'rgba(255, 255, 255, 0.5)'

function formatTime(time: number): string {
  if (!Number.isFinite(time) || time <= 0) return '0:00'
  const mins = Math.floor(time / 60)
  const secs = Math.floor(time % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export const Waveform: React.FC<WaveformProps> = ({
  deck,
  isPlaying,
  playhead,
  duration,
  onSeek,
  loop,
  compact = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const currentTimeRef = useRef(0)
  const waveformDataRef = useRef<WaveformData | null>(null)
  currentTimeRef.current = playhead

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const width = rect.width
    const height = rect.height
    if (width <= 0 || height <= 0) return

    const dpr = window.devicePixelRatio || 1
    const pixelWidth = Math.round(width * dpr)
    const pixelHeight = Math.round(height * dpr)
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const data = waveformDataRef.current
    if (!data || duration <= 0) {
      ctx.beginPath()
      ctx.strokeStyle = PLAYHEAD_COLOR
      ctx.lineWidth = 2
      ctx.moveTo(width / 2, 0)
      ctx.lineTo(width / 2, height)
      ctx.stroke()
      return
    }

    const currentTime = currentTimeRef.current
    const channel = deck === 'A' ? data.channelA : data.channelB
    const samples = channel.length
    const centerY = height / 2
    const centerX = width / 2
    const timeToX = (time: number) => (time / duration) * width
    const playheadFullX = timeToX(currentTime)
    const offsetX = centerX - playheadFullX

    let peakAmplitude = 0
    const sampleCount = Math.min(samples, width * 2)
    for (let i = 0; i < sampleCount; i++) {
      peakAmplitude = Math.max(peakAmplitude, Math.abs(channel[i]))
    }

    const minBarHeight = height * BAR_MIN_HEIGHT
    const heightRange = height * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT)
    const amplitudeFactor = Math.min(peakAmplitude * NORMALIZATION_FACTOR, 1)
    const effectiveMaxHeight = minBarHeight + heightRange * amplitudeFactor

    for (let x = 0; x < width; x++) {
      const fullX = x - offsetX
      if (fullX < 0 || fullX >= width) continue

      const time = (fullX / width) * duration
      const sampleIndex = Math.floor((time / duration) * samples)
      if (sampleIndex < 0 || sampleIndex >= samples) continue

      const halfStep = Math.max(1, Math.floor(samples / width / 4))
      const start = Math.max(0, sampleIndex - halfStep)
      const end = Math.min(samples - 1, sampleIndex + halfStep)
      let maxAmplitude = 0
      for (let sample = start; sample <= end; sample++) {
        maxAmplitude = Math.max(maxAmplitude, Math.abs(channel[sample]))
      }

      const amplitudeRatio = Math.min(maxAmplitude * NORMALIZATION_FACTOR, 1)
      const barHeight = minBarHeight + (effectiveMaxHeight - minBarHeight) * amplitudeRatio
      ctx.beginPath()
      ctx.lineWidth = 1
      ctx.strokeStyle = time <= currentTime
        ? PLAYED_COLOR
        : deck === 'A' ? WAVEFORM_COLOR_A : WAVEFORM_COLOR_B
      ctx.globalAlpha = time <= currentTime ? 0.7 : 0.9
      ctx.moveTo(x, centerY - barHeight / 2)
      ctx.lineTo(x, centerY + barHeight / 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1

    if (loop) {
      const loopStartX = centerX - playheadFullX
      const loopEndX = centerX + width - playheadFullX
      const visibleStart = Math.max(0, loopStartX)
      const visibleEnd = Math.min(width, loopEndX)
      if (visibleEnd > visibleStart) {
        ctx.fillStyle = deck === 'A' ? 'rgba(0, 212, 255, 0.12)' : 'rgba(255, 102, 0, 0.12)'
        ctx.fillRect(visibleStart, 0, visibleEnd - visibleStart, height)
      }
    }

    ctx.beginPath()
    ctx.strokeStyle = PLAYHEAD_COLOR
    ctx.lineWidth = 3
    ctx.setLineDash([4, 4])
    ctx.moveTo(centerX, 0)
    ctx.lineTo(centerX, height)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.beginPath()
    ctx.fillStyle = PLAYHEAD_COLOR
    ctx.moveTo(centerX - 5, height)
    ctx.lineTo(centerX + 5, height)
    ctx.lineTo(centerX, height - 12)
    ctx.fill()

  }, [deck, duration, loop])

  useEffect(() => {
    let frame = 0
    let lastDraw = 0
    const tick = (now: number) => {
      currentTimeRef.current = audioEngine.getPlayheadTime(deck)
      if (now - lastDraw >= 50) {
        drawWaveform()
        lastDraw = now
      }
      frame = window.requestAnimationFrame(tick)
    }

    currentTimeRef.current = audioEngine.getPlayheadTime(deck)
    drawWaveform()
    if (!isPlaying) return
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [deck, drawWaveform, isPlaying])

  useEffect(() => {
    waveformDataRef.current = audioEngine.getWaveformData(deck)
    drawWaveform()
  }, [deck, drawWaveform])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(drawWaveform)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawWaveform])

  const seekToPointer = (clientX: number) => {
    const canvas = canvasRef.current
    if (!canvas || duration <= 0) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0) return
    const x = clientX - rect.left
    const currentTime = currentTimeRef.current
    const fullX = x - (rect.width / 2 - (currentTime / duration) * rect.width)
    onSeek(Math.max(0, Math.min(duration, (fullX / rect.width) * duration)))
  }

  return (
    <div className={`relative w-full ${compact ? 'h-12' : 'h-44'} bg-black/40 border border-white/10 rounded-lg overflow-hidden touch-none ${className}`}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        onMouseDown={(event) => seekToPointer(event.clientX)}
        onTouchStart={(event) => {
          if (event.touches.length > 0) seekToPointer(event.touches[0].clientX)
        }}
        onPointerDown={(event) => event.preventDefault()}
      />
      <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-black/80 to-transparent pointer-events-none" />
      <div className="absolute top-0 right-2 bottom-2 left-2 flex justify-between text-[10px] text-white/50 font-mono pointer-events-none">
        <span>{formatTime(playhead)}</span>
        <span>{duration > 0 ? formatTime(duration) : '0:00'}</span>
      </div>
    </div>
  )
}
