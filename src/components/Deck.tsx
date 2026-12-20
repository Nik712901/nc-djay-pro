import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Headphones,
  Music2,
  Pause,
  Play,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react'
import { audioEngine, type DeckId, type EngineState, type TrackInfo } from '../audio/AudioEngine'

export interface DeckHandle {
  openFilePicker: () => void
  loadFile: (file: File) => Promise<TrackInfo>
}

interface DeckProps {
  deck: DeckId
  className?: string
  variant?: 'classic' | 'starter'
  compact?: boolean
  isSmartphone?: boolean
  fourDeck?: boolean
  trackInfo?: TrackInfo | null
  playhead: number
  platterProtection: boolean
  deckStyle?: 'vinile' | 'moderno'
  onTrackLoaded?: (deck: DeckId, track: TrackInfo) => void
  onTrackAnalyzed?: (deck: DeckId, track: TrackInfo) => void
  onTrackLoadError?: (deck: DeckId, error: unknown) => void
}

type DeckSnapshot = Pick<EngineState['deckA'], 'isPlaying' | 'pitch' | 'bpm' | 'originalBpm' | 'loop' | 'sync' | 'eq' | 'volume' | 'keyLock' | 'slip' | 'hotCues'>
type DeckPanel = 'N' | 'FX' | 'EQ' | 'CUE' | null
const LOOP_VALUES = [0.5, 1, 2, 4, 8]

function VerticalControl({
  label,
  value,
  min,
  max,
  onChange,
  accent,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  accent: string
}) {
  return (
    <label className="flex min-w-0 flex-col items-center gap-2 text-[9px] font-semibold tracking-wider text-zinc-400">
      <span>{label}</span>
      <span className="relative flex h-28 w-8 items-center justify-center">
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step="any"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="absolute h-1.5 w-28 -rotate-90 appearance-none rounded-full bg-zinc-700"
          style={{ accentColor: accent }}
        />
      </span>
      <span className="font-mono text-zinc-500">{value.toFixed(1)}</span>
    </label>
  )
}

export const Deck = memo(forwardRef<DeckHandle, DeckProps>(function Deck({
  deck,
  className = '',
  variant = 'classic',
  compact = false,
  isSmartphone,
  fourDeck,
  trackInfo,
  playhead,
  platterProtection,
  deckStyle = 'vinile',
  onTrackLoaded,
  onTrackAnalyzed,
  onTrackLoadError,
}, ref) {
  const accent = `var(--deck-${deck.toLowerCase()}-accent)`
  const inputRef = useRef<HTMLInputElement>(null)
  const platterRef = useRef<HTMLDivElement>(null)
  const rotationRef = useRef(0)
  const wasPlayingRef = useRef(false)
  const previousPlayheadRef = useRef(playhead)
  const playbackRateRef = useRef(1)
  const scratchPointer = useRef<{
    pointerId: number
    centerX: number
    centerY: number
    angle: number
    x: number
    y: number
    timestamp: number
    velocity: number
    protectedStart: { x: number; y: number } | null
  } | null>(null)
  const scratchIdleTimer = useRef<number | null>(null)
  const wheelScratchTimer = useRef<number | null>(null)
  const wheelScratchActive = useRef(false)
  const loadedFileRef = useRef<File | null>(null)
  const [track, setTrack] = useState<TrackInfo | null>(null)
  const [snapshot, setSnapshot] = useState<DeckSnapshot>({
    isPlaying: false,
    pitch: 1,
    bpm: 120,
    originalBpm: 120,
    loop: false,
    sync: false,
    eq: { low: 0, mid: 0, high: 0 },
    volume: 1,
    keyLock: false,
    slip: false,
    hotCues: Array.from({ length: 8 }, () => null),
  })
  const [loopBeats, setLoopBeats] = useState(4)
  const [loopIndex, setLoopIndex] = useState(3)
  const [pitchRange, setPitchRange] = useState(16)
  const [panel, setPanel] = useState<DeckPanel>(null)
  const [bpmMenu, setBpmMenu] = useState(false)

  useEffect(() => audioEngine.subscribe((state) => {
    setSnapshot(state[`deck${deck}` as 'deckA' | 'deckB' | 'deckC' | 'deckD'])
  }), [deck])

  useEffect(() => {
    if (trackInfo === undefined) return
    loadedFileRef.current = trackInfo?.file ?? null
    setTrack(trackInfo)
  }, [trackInfo])

  useEffect(() => () => {
    if (scratchIdleTimer.current !== null) window.clearTimeout(scratchIdleTimer.current)
    if (wheelScratchTimer.current !== null) window.clearTimeout(wheelScratchTimer.current)
    void audioEngine.endScratch(deck).catch((error: unknown) => {
      console.error(`Unable to clean up scratch on Deck ${deck}`, error)
    })
    audioEngine.endSlipInteraction(deck)
  }, [deck])

  useEffect(() => {
    const platter = platterRef.current
    if (!platter || !snapshot.isPlaying) return

    let frame = 0
    let previousTimestamp: number | null = null
    wasPlayingRef.current = true
    const rotate = (timestamp: number) => {
      if (previousTimestamp !== null) {
        const deltaSeconds = (timestamp - previousTimestamp) / 1000
        rotationRef.current += deltaSeconds * 33.333 / 60 * 360 * playbackRateRef.current
      }
      previousTimestamp = timestamp
      platter.style.transform = `rotate3d(0, 0, 1, ${rotationRef.current % 360}deg)`
      frame = window.requestAnimationFrame(rotate)
    }

    frame = window.requestAnimationFrame(rotate)
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [snapshot.isPlaying])

  useEffect(() => {
    playbackRateRef.current = snapshot.pitch * snapshot.bpm / snapshot.originalBpm
  }, [snapshot.pitch, snapshot.bpm, snapshot.originalBpm])

  useEffect(() => {
    if (snapshot.isPlaying || !platterRef.current) {
      previousPlayheadRef.current = playhead
      return
    }
    if (wasPlayingRef.current) {
      wasPlayingRef.current = false
    } else if (playhead !== previousPlayheadRef.current) {
      rotationRef.current = playhead * 200
      platterRef.current.style.transform = `rotate3d(0, 0, 1, ${rotationRef.current % 360}deg)`
    }
    previousPlayheadRef.current = playhead
  }, [playhead, snapshot.isPlaying])

  const loadFile = async (file: File): Promise<TrackInfo> => {
    try {
      const loadedTrack = await audioEngine.loadTrack(deck, file)
      loadedFileRef.current = file
      setTrack(loadedTrack)
      onTrackLoaded?.(deck, loadedTrack)
      void audioEngine.analyzeTrack(file).then((analysis) => {
        if (loadedFileRef.current !== file) return
        if (analysis.bpm !== null) audioEngine.applyTrackAnalysis(deck, analysis.bpm)
        const analyzedTrack = {
          ...loadedTrack,
          bpm: analysis.bpm ?? loadedTrack.bpm,
          key: analysis.key ?? loadedTrack.key,
        }
        setTrack(analyzedTrack)
        onTrackAnalyzed?.(deck, analyzedTrack)
      }).catch((analysisError: unknown) => {
        console.warn(`Unable to analyze ${file.name}`, analysisError)
      })
      return loadedTrack
    } catch (error) {
      console.error(`Unable to load Deck ${deck}`, error)
      onTrackLoadError?.(deck, error)
      throw error
    }
  }

  useImperativeHandle(ref, () => ({
    openFilePicker: () => inputRef.current?.click(),
    loadFile: async (file) => loadFile(file),
  }), [loadFile])

  const togglePlay = async () => {
    try {
      await audioEngine.togglePlay(deck)
    } catch (error) {
      console.error(`Unable to play Deck ${deck}`, error)
    }
  }

  const setLoopLength = (index: number) => {
    const nextIndex = Math.max(0, Math.min(LOOP_VALUES.length - 1, index))
    const beats = LOOP_VALUES[nextIndex]
    setLoopIndex(nextIndex)
    setLoopBeats(beats)
    audioEngine.setLoop(deck, true, beats)
  }

  const beginScratch = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    if (wheelScratchTimer.current !== null) {
      window.clearTimeout(wheelScratchTimer.current)
      wheelScratchTimer.current = null
    }
    wheelScratchActive.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    const bounds = event.currentTarget.getBoundingClientRect()
    const centerX = bounds.left + bounds.width / 2
    const centerY = bounds.top + bounds.height / 2
    const timestamp = performance.now()
    scratchPointer.current = {
      pointerId: event.pointerId,
      centerX,
      centerY,
      angle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
      x: event.clientX,
      y: event.clientY,
      timestamp,
      velocity: 0,
      protectedStart: platterProtection ? { x: event.clientX, y: event.clientY } : null,
    }
    audioEngine.beginSlipInteraction(deck)
    if (!platterProtection) {
      void audioEngine.startScratch(deck).catch((error: unknown) => {
        console.error(`Unable to start scratch on Deck ${deck}`, error)
        audioEngine.endSlipInteraction(deck)
      })
    }
  }

  const scratch = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = scratchPointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    if (pointer.protectedStart) {
      const distance = Math.hypot(event.clientX - pointer.protectedStart.x, event.clientY - pointer.protectedStart.y)
      if (distance < 5) return
      pointer.protectedStart = null
      pointer.x = event.clientX
      pointer.y = event.clientY
      pointer.angle = Math.atan2(event.clientY - pointer.centerY, event.clientX - pointer.centerX)
      pointer.timestamp = performance.now()
      void audioEngine.startScratch(deck).catch((error: unknown) => {
        console.error(`Unable to start scratch on Deck ${deck}`, error)
        audioEngine.endSlipInteraction(deck)
      })
      return
    }

    const timestamp = performance.now()
    const angle = Math.atan2(event.clientY - pointer.centerY, event.clientX - pointer.centerX)
    let angularDelta = angle - pointer.angle
    if (angularDelta > Math.PI) angularDelta -= Math.PI * 2
    else if (angularDelta < -Math.PI) angularDelta += Math.PI * 2
    const verticalDelta = event.clientY - pointer.y
    const elapsed = Math.max(0.001, (timestamp - pointer.timestamp) / 1000)
    const mediaDelta = angularDelta / (Math.PI * 2) * 1.82 + verticalDelta * 0.006
    const velocity = mediaDelta / elapsed

    pointer.angle = angle
    pointer.x = event.clientX
    pointer.y = event.clientY
    pointer.timestamp = timestamp
    pointer.velocity = velocity
    rotationRef.current += angularDelta * 180 / Math.PI + verticalDelta * 2
    if (platterRef.current) {
      platterRef.current.style.transform = `rotate3d(0, 0, 1, ${rotationRef.current % 360}deg)`
    }
    audioEngine.updateScratch(deck, velocity)

    if (scratchIdleTimer.current !== null) window.clearTimeout(scratchIdleTimer.current)
    scratchIdleTimer.current = window.setTimeout(() => {
      if (scratchPointer.current === pointer && pointer.velocity !== 0) {
        pointer.velocity = 0
        audioEngine.updateScratch(deck, 0)
      }
      scratchIdleTimer.current = null
    }, 70)
  }

  const scratchWheel = (event: WheelEvent) => {
    event.preventDefault()
    if (!snapshot.isPlaying) return
    const platter = platterRef.current
    if (!platter) return
    const bounds = platter.getBoundingClientRect()
    const wheelDelta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1)
    const velocity = Math.max(-3.5, Math.min(3.5, -wheelDelta * 0.012))
    if (velocity === 0) return

    rotationRef.current -= wheelDelta * 0.65
    platter.style.transform = `rotate3d(0, 0, 1, ${rotationRef.current % 360}deg)`
    if (!scratchPointer.current && !wheelScratchActive.current) {
      wheelScratchActive.current = true
      audioEngine.beginSlipInteraction(deck)
      void audioEngine.startScratch(deck).catch((error: unknown) => {
        console.error(`Unable to start wheel scratch on Deck ${deck}`, error)
        wheelScratchActive.current = false
        audioEngine.endSlipInteraction(deck)
      })
    }
    audioEngine.updateScratch(deck, velocity)

    if (!scratchPointer.current) {
      if (wheelScratchTimer.current !== null) window.clearTimeout(wheelScratchTimer.current)
      wheelScratchTimer.current = window.setTimeout(() => {
        wheelScratchActive.current = false
        wheelScratchTimer.current = null
        audioEngine.updateScratch(deck, 0)
        void audioEngine.endScratch(deck).catch((error: unknown) => {
          console.error(`Unable to stop wheel scratch on Deck ${deck}`, error)
        })
      }, 120)
    }
  }

  useEffect(() => {
    const platter = platterRef.current
    if (!platter) return
    platter.addEventListener('wheel', scratchWheel, { passive: false })
    return () => platter.removeEventListener('wheel', scratchWheel)
  }, [deck, snapshot.isPlaying])

  const endScratch = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = scratchPointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    scratchPointer.current = null
    wheelScratchActive.current = false
    if (wheelScratchTimer.current !== null) {
      window.clearTimeout(wheelScratchTimer.current)
      wheelScratchTimer.current = null
    }
    if (scratchIdleTimer.current !== null) {
      window.clearTimeout(scratchIdleTimer.current)
      scratchIdleTimer.current = null
    }
    if (!pointer.protectedStart) {
      audioEngine.updateScratch(deck, 0)
      void audioEngine.endScratch(deck).catch((error: unknown) => {
        console.error(`Unable to stop scratch on Deck ${deck}`, error)
      })
    } else {
      audioEngine.endSlipInteraction(deck)
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const setNeuralBand = (band: 'low' | 'mid' | 'high', value: number) => {
    audioEngine.setEQ(deck, band, (value - 1) * 12)
  }

  const setEQBand = (band: 'low' | 'mid' | 'high', value: number) => {
    audioEngine.setEQ(deck, band, value)
  }

  const setFXPad = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    const lpFreq = x <= 0.5 ? 22000 : 22000 * Math.pow(20 / 22000, (x - 0.5) * 2)
    const hpFreq = y >= 0.5 ? 20 : 20 * Math.pow(22000 / 20, (0.5 - y) * 2)
    audioEngine.setFilter(deck, 'lpf', lpFreq)
    audioEngine.setFilter(deck, 'hpf', hpFreq)
  }

  const elapsed = Math.max(0, playhead)
  const remaining = Math.max(0, (track?.duration ?? 0) - elapsed)
  const pitchMin = 1 - pitchRange / 100
  const pitchMax = 1 + pitchRange / 100
  const isStarter = variant === 'starter'

  // A riposo il braccetto resta verticale, esterno al vinile. In Play si posa
  // soltanto sui solchi periferici, senza avvicinarsi all'etichetta dj.ncay.
  const tonearmAngle = snapshot.isPlaying ? 18 : 0
  const tonearmId = `tonearm-${deck.toLowerCase()}`

  return (
    <section className={`deck-surface deck-${deck.toLowerCase()} ${isStarter ? 'deck-starter' : ''} ${compact ? 'deck-four-compact' : ''} ${className}`}>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        className="sr-only"
        aria-label={`Scegli file audio Deck ${deck}`}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void loadFile(file).catch(() => undefined)
          event.currentTarget.value = ''
        }}
      />

      {!isStarter && compact && <div className="deck-compact-header">
        <div className="deck-compact-identity">
          <strong className="deck-compact-title">DECK {deck}</strong>
          <button type="button" className="deck-chip deck-load-button" onClick={() => inputRef.current?.click()} aria-label={`Carica audio su Deck ${deck}`}>
            <Upload size={11} /> CARICA
          </button>
        </div>
        <div className="deck-top-controls">
          <div className="bpm-controls">
            <div className="relative">
              <button type="button" className="bpm-readout" onClick={() => setBpmMenu((open) => !open)} aria-expanded={bpmMenu}>
                <span>BPM</span>
                <span className="font-mono font-semibold tabular-nums text-zinc-100">{snapshot.bpm.toFixed(1)}</span>
                <ChevronDown size={10} />
              </button>
              {bpmMenu && (
                <div className="bpm-popover">
                  <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
                    Tempo
                    <button type="button" aria-label="Chiudi impostazioni BPM" onClick={() => setBpmMenu(false)}><X size={12} /></button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="deck-chip" onClick={() => audioEngine.setDeckBpm(deck, snapshot.bpm - 0.1)}>−</button>
                    <span className="font-mono text-sm">{snapshot.bpm.toFixed(1)} BPM</span>
                    <button type="button" className="deck-chip" onClick={() => audioEngine.setDeckBpm(deck, snapshot.bpm + 0.1)}>+</button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <button type="button" onClick={() => audioEngine.setSync(deck, !snapshot.sync)} aria-pressed={snapshot.sync} className={`deck-chip ${snapshot.sync ? 'deck-chip-active' : ''}`}>SYNC</button>
          <button type="button" className={`deck-chip ${snapshot.slip ? 'deck-chip-active' : ''}`} aria-pressed={snapshot.slip} onClick={() => audioEngine.setSlip(deck, !snapshot.slip)}>SLIP</button>
          <div className="deck-compact-loop">
            <button type="button" className="deck-loop-arrow" aria-label="Riduci misura loop" onClick={() => setLoopLength(loopIndex - 1)}><ChevronLeft size={12} /></button>
            <button type="button" onClick={() => audioEngine.setLoop(deck, !snapshot.loop, loopBeats)} aria-pressed={snapshot.loop} className={snapshot.loop ? 'active' : ''}>({loopBeats})</button>
            <button type="button" className="deck-loop-arrow" aria-label="Aumenta misura loop" onClick={() => setLoopLength(loopIndex + 1)}><ChevronRight size={12} /></button>
          </div>
        </div>
      </div>}

      {!isStarter && !compact && <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs font-bold tracking-[0.18em] text-zinc-400">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
          DECK {deck}
          <button type="button" className="deck-chip deck-load-button" onClick={() => inputRef.current?.click()} aria-label={`Carica audio su Deck ${deck}`}>
            <Upload size={12} /> CARICA
          </button>
          {track && <span className="max-w-[120px] truncate text-[10px] font-normal tracking-normal text-zinc-500">{track.name}</span>}
        </div>
        <div className="deck-top-controls flex items-center gap-1">
          <button
            type="button"
            onClick={() => audioEngine.setSync(deck, !snapshot.sync)}
            aria-pressed={snapshot.sync}
            className={`deck-chip ${snapshot.sync ? 'deck-chip-active' : ''}`}
          >
            SYNC
          </button>
          <button type="button" className={`deck-chip ${snapshot.slip ? 'deck-chip-active' : ''}`} aria-pressed={snapshot.slip} onClick={() => audioEngine.setSlip(deck, !snapshot.slip)}>SLIP</button>
          <div className="flex items-center rounded-full border border-white/10 bg-black/20">
            <button type="button" className="deck-loop-arrow" aria-label="Riduci misura loop" onClick={() => setLoopLength(loopIndex - 1)}>
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => audioEngine.setLoop(deck, !snapshot.loop, loopBeats)}
              aria-pressed={snapshot.loop}
              className={`min-w-9 px-1 text-[10px] font-mono ${snapshot.loop ? 'text-[#0a84ff]' : 'text-zinc-300'}`}
            >
              ({loopBeats})
            </button>
            <button type="button" className="deck-loop-arrow" aria-label="Aumenta misura loop" onClick={() => setLoopLength(loopIndex + 1)}>
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="beat-jump-controls" aria-label={`Beat Jump Deck ${deck}`}>
            <button type="button" aria-label="Indietro di 4 battute" onClick={() => audioEngine.beatJump(deck, -16)}>&lt; 4</button>
            <button type="button" aria-label="Indietro di 1 battuta" onClick={() => audioEngine.beatJump(deck, -4)}>&lt; 1</button>
            <button type="button" aria-label="Avanti di 1 battuta" onClick={() => audioEngine.beatJump(deck, 4)}>1 &gt;</button>
            <button type="button" aria-label="Avanti di 4 battute" onClick={() => audioEngine.beatJump(deck, 16)}>4 &gt;</button>
          </div>
        </div>
      </div>}

      {isStarter && <div className="deck-starter-header">
        <strong>DECK {deck}</strong>
        <button type="button" className="deck-chip deck-load-button" onClick={() => inputRef.current?.click()} aria-label={`Carica audio su Deck ${deck}`}>
          <Upload size={12} /> CARICA
        </button>
      </div>}

      {!isStarter && !compact && <div className="mb-3 flex items-center justify-between gap-2">
        <div className="bpm-controls">
          <div className="relative">
            <button type="button" className="bpm-readout" onClick={() => setBpmMenu((open) => !open)} aria-expanded={bpmMenu}>
              <span className="text-[9px] uppercase tracking-widest text-zinc-500">BPM</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-zinc-100">{snapshot.bpm.toFixed(1)}</span>
              <ChevronDown size={12} className="text-zinc-500" />
            </button>
            {bpmMenu && (
              <div className="bpm-popover">
                <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
                  Tempo
                  <button type="button" aria-label="Chiudi impostazioni BPM" onClick={() => setBpmMenu(false)}><X size={12} /></button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" className="deck-chip" onClick={() => audioEngine.setDeckBpm(deck, snapshot.bpm - 0.1)}>−</button>
                  <span className="font-mono text-sm">{snapshot.bpm.toFixed(1)} BPM</span>
                  <button type="button" className="deck-chip" onClick={() => audioEngine.setDeckBpm(deck, snapshot.bpm + 0.1)}>+</button>
                </div>
                <div className="mt-3 flex gap-1">
                  {[8, 16].map((range) => (
                    <button
                      key={range}
                      type="button"
                      aria-pressed={pitchRange === range}
                      onClick={() => setPitchRange(range)}
                      className={`deck-chip flex-1 ${pitchRange === range ? 'deck-chip-active' : ''}`}
                    >
                      ±{range}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button type="button" className={`key-lock-toggle ${snapshot.keyLock ? 'active' : ''}`} aria-label={`Key Lock Deck ${deck}`} aria-pressed={snapshot.keyLock} onClick={() => audioEngine.setKeyLock(deck, !snapshot.keyLock)} title="Mantieni la tonalità">
            <Music2 size={13} />
          </button>
          {track?.key && <span className="deck-key-readout rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-300" title="Chiave Camelot analizzata">{track.key}</span>}
        </div>
        <span className="flex items-center gap-1 font-mono text-[10px] tabular-nums text-zinc-500">
          {Math.floor(elapsed / 60)}:{Math.floor(elapsed % 60).toString().padStart(2, '0')}
          <span className="text-zinc-700">/</span>
          −{Math.floor(remaining / 60)}:{Math.floor(remaining % 60).toString().padStart(2, '0')}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Diminuisci pitch"
            className="pitch-nudge"
            onClick={() => audioEngine.setPitch(deck, Math.max(pitchMin, snapshot.pitch - 0.001))}
          >−</button>
          <span className="min-w-[48px] text-center font-mono text-[10px] tabular-nums" style={{ color: accent }}>
            {((snapshot.pitch - 1) * 100 >= 0 ? '+' : '')}{((snapshot.pitch - 1) * 100).toFixed(1)}%
          </span>
          <button
            type="button"
            aria-label="Aumenta pitch"
            className="pitch-nudge"
            onClick={() => audioEngine.setPitch(deck, Math.min(pitchMax, snapshot.pitch + 0.001))}
          >+</button>
        </div>
      </div>}

      {!isStarter && !compact && <div className="mb-1 flex items-center gap-2">
        <input
          aria-label={`Pitch Deck ${deck}`}
          type="range"
          min={pitchMin}
          max={pitchMax}
          step="any"
          value={Math.max(pitchMin, Math.min(pitchMax, snapshot.pitch))}
          onChange={(event) => audioEngine.setPitch(deck, Number(event.target.value))}
          className="dj-pitch-slider"
          style={{ accentColor: accent }}
        />
        <span className="font-mono text-[9px] text-zinc-600">±{pitchRange}%</span>
      </div>}

      {compact && <label className="four-deck-volume">
        <span>VOLUME {deck}</span>
        <input
          aria-label={`Volume Deck ${deck}`}
          type="range"
          min="0"
          max="1"
          step="any"
          value={snapshot.volume}
          onChange={(event) => audioEngine.setChannelVolume(deck, Number(event.target.value))}
          style={{ accentColor: accent }}
        />
      </label>}

      <div className={`turntable-stage deck-style-${deckStyle} ${fourDeck ? 'turntable-stage-four' : ''}`} style={{ '--deck-accent': accent } as React.CSSProperties}>
        <div className={`platter-assembly ${fourDeck ? 'platter-assembly-four w-[144px] h-[144px]' : 'w-[220px] h-[220px]'} mx-auto aspect-square shrink-0`}>
        <div
          className={`jog-shell ${snapshot.isPlaying ? 'jog-shell-playing' : ''}`}
          aria-hidden="true"
        >
          <span className="jog-led-ring" />
        </div>
        {deckStyle === 'moderno' && (
          <div className={`modern-led-ring ${snapshot.isPlaying ? 'modern-led-ring-playing' : ''}`} aria-hidden="true">
            <span />
          </div>
        )}
        <div
          ref={platterRef}
          className={`vinyl-disc hardware-platter aspect-square rounded-full ${snapshot.isPlaying ? 'vinyl-disc-playing' : ''}`}
          onPointerDown={beginScratch}
          onPointerMove={scratch}
          onPointerUp={endScratch}
          onPointerCancel={endScratch}
          role="group"
          aria-label={`Piatto e scratch Deck ${deck}`}
          style={{ '--deck-accent': accent } as React.CSSProperties}
        >
          {deckStyle === 'vinile' && <div className="vinyl-grooves" />}
          <div className="vinyl-center-spindle" />
          {deckStyle === 'vinile' && <span className="vinyl-strobe" />}
          {deckStyle === 'vinile' && <span className="vinyl-strobe-led" />}
        </div>
        <button
          type="button"
          className={`vinyl-label jog-center-sphere aspect-square rounded-full ${snapshot.isPlaying ? 'vinyl-label-playing' : ''}`}
          aria-label={snapshot.isPlaying ? `Pausa Deck ${deck}` : `Play Deck ${deck}`}
          disabled={!track}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => void togglePlay()}
        >
          <span className="vinyl-label-brand">dj.ncay</span>
          <span className="vinyl-label-center" />
        </button>
        {/* Braccetto S in alluminio cromato, con geometria circolare non deformabile. */}
        {deckStyle === 'vinile' && (
          <svg
            className="tonearm-svg"
            viewBox="0 0 220 220"
            preserveAspectRatio="xMidYMid meet"
            style={{
              transform: `rotate(${tonearmAngle}deg)`,
              transformOrigin: '86.36% 12.27%',
            }}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`${tonearmId}-chrome`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#52525b" />
                <stop offset="20%" stopColor="#d4d4d8" />
                <stop offset="43%" stopColor="#f4f4f5" />
                <stop offset="62%" stopColor="#a1a1aa" />
                <stop offset="82%" stopColor="#e4e4e7" />
                <stop offset="100%" stopColor="#71717a" />
              </linearGradient>
              <linearGradient id={`${tonearmId}-vertical-chrome`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#f4f4f5" />
                <stop offset="24%" stopColor="#a1a1aa" />
                <stop offset="50%" stopColor="#3f3f46" />
                <stop offset="76%" stopColor="#d4d4d8" />
                <stop offset="100%" stopColor="#71717a" />
              </linearGradient>
              <radialGradient id={`${tonearmId}-base`} cx="34%" cy="27%" r="72%">
                <stop offset="0%" stopColor="#71717a" />
                <stop offset="30%" stopColor="#27272a" />
                <stop offset="72%" stopColor="#09090b" />
                <stop offset="100%" stopColor="#000000" />
              </radialGradient>
              <linearGradient id={`${tonearmId}-headshell`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#52525b" />
                <stop offset="35%" stopColor="#18181b" />
                <stop offset="100%" stopColor="#000000" />
              </linearGradient>
              <filter id={`${tonearmId}-shadow`} x="-40%" y="-40%" width="190%" height="190%">
                <feDropShadow dx="2.5" dy="3" stdDeviation="2.2" floodColor="#000000" floodOpacity="0.85" />
              </filter>
              <filter id={`${tonearmId}-led-glow`} x="-250%" y="-250%" width="600%" height="600%">
                <feGaussianBlur stdDeviation="2" result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>

            {/* Contrappeso cilindrico posteriore nero/argento. */}
            <g filter={`url(#${tonearmId}-shadow)`}>
              <rect x="177" y="5" width="27" height="17" rx="5" fill={`url(#${tonearmId}-vertical-chrome)`} stroke="#09090b" strokeWidth="1.5" />
              <rect x="180" y="7" width="21" height="4" rx="2" fill="#f4f4f5" opacity="0.55" />
              <rect x="177" y="15" width="27" height="6" rx="2" fill="#111113" />
              <path d="M181 16.5 H200 M181 18.5 H200" stroke="#71717a" strokeWidth="0.65" />
            </g>

            {/* Base Technics nera e ghiera argentata spazzolata. */}
            <g className="tonearm-base-group" filter={`url(#${tonearmId}-shadow)`}>
              <circle cx="190" cy="27" r="24" fill="#050505" stroke="#71717a" strokeWidth="1.5" />
              <circle cx="190" cy="27" r="21" fill={`url(#${tonearmId}-chrome)`} stroke="#f4f4f5" strokeWidth="0.8" />
              <circle cx="190" cy="27" r="17.5" fill={`url(#${tonearmId}-base)`} stroke="#3f3f46" strokeWidth="2" />
              <circle cx="190" cy="27" r="14" fill="none" stroke="#d4d4d8" strokeWidth="1" strokeDasharray="1 2" opacity="0.65" />
              <circle cx="190" cy="27" r="9" fill={`url(#${tonearmId}-chrome)`} stroke="#09090b" strokeWidth="1.5" />
              <circle cx="190" cy="27" r="4" fill="#18181b" stroke="#e4e4e7" strokeWidth="0.8" />
            </g>

            {/* Snodo cardanico metallico. */}
            <g className="cardan-joint">
              <circle cx="190" cy="48" r="9" fill={`url(#${tonearmId}-chrome)`} stroke="#27272a" strokeWidth="1.5" />
              <circle cx="190" cy="48" r="5.5" fill="#27272a" stroke="#f4f4f5" strokeWidth="1" />
              <path d="M184 48 H196 M190 42 V54" stroke="#a1a1aa" strokeWidth="1.2" />
              <circle cx="190" cy="48" r="2.5" fill="#e4e4e7" />
            </g>

            {/* Ombra e tubo a S: largo e cromato, mai un filo dorato. */}
            <path
              d="M191 55 C196 68 215 72 216 91 C217 110 211 124 215 143 C218 158 216 172 216 181"
              fill="none"
              stroke="#000000"
              strokeWidth={fourDeck ? 7 : 8.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.62"
              transform="translate(2 2)"
            />
            <path
              className="tonearm-tube"
              d="M190 53 C195 67 215 72 216 91 C217 110 211 124 215 143 C218 158 216 172 216 181"
              fill="none"
              stroke={`url(#${tonearmId}-chrome)`}
              strokeWidth={fourDeck ? 4.5 : 6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M189 54 C194 68 213 73 214 91 C215 110 209 124 213 143 C216 158 214 171 214 179"
              fill="none"
              stroke="#f4f4f5"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* Ghiera, headshell traforata, puntina e micro-LED rosso. */}
            <g className="tonearm-headshell" transform="translate(216 187) rotate(-12)" filter={`url(#${tonearmId}-shadow)`}>
              <rect x="-7" y="-13" width="14" height="8" rx="2" fill={`url(#${tonearmId}-chrome)`} stroke="#27272a" strokeWidth="1" />
              <path d="M-5 -11 H5 M-5 -8 H5" stroke="#52525b" strokeWidth="0.8" />
              <rect x="-11" y="-6" width="22" height="17" rx="3" fill={`url(#${tonearmId}-headshell)`} stroke="#d4d4d8" strokeWidth="1" />
              <rect x="-8" y="-4" width="16" height="3" rx="1" fill="#d4d4d8" opacity="0.75" />
              <circle cx="-5" cy="3" r="1.7" fill="#000000" stroke="#71717a" strokeWidth="0.6" />
              <circle cx="2" cy="4" r="1.7" fill="#000000" stroke="#71717a" strokeWidth="0.6" />
              <path d="M7 7 L11 14" stroke="#d4d4d8" strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="11" cy="14" r="1.2" fill="#f4f4f5" />
              <circle
                cx="5"
                cy="-2"
                r="2"
                fill={snapshot.isPlaying ? '#ff2d20' : '#450c08'}
                filter={snapshot.isPlaying ? `url(#${tonearmId}-led-glow)` : undefined}
                opacity={snapshot.isPlaying ? 1 : 0.45}
              />
            </g>
          </svg>
        )}
        </div>

        {!isStarter && <button
          type="button"
          className="deck-panel-trigger"
          aria-label={`Apri controlli deck ${deck}`}
          aria-expanded={panel !== null}
          onClick={() => setPanel((current) => current ? null : 'EQ')}
        >
          <SlidersHorizontal size={17} />
        </button>}

        {!isStarter && panel && (
          <div className="deck-control-panel">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex gap-1">
                {(['N', 'FX', 'EQ'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={panel === item}
                    onClick={() => setPanel(item)}
                    className={`deck-chip ${panel === item ? 'deck-chip-active' : ''}`}
                  >
                    {item}
                  </button>
                ))}
                <button type="button" aria-pressed={panel === 'CUE'} onClick={() => setPanel('CUE')} className={`deck-chip ${panel === 'CUE' ? 'deck-chip-active' : ''}`}>CUE</button>
              </div>
              <button type="button" aria-label="Chiudi pannello deck" className="text-zinc-500 hover:text-white" onClick={() => setPanel(null)}>
                <X size={16} />
              </button>
            </div>
            {panel === 'N' && (
              <div className="flex justify-around">
                <VerticalControl label="DRUMS" value={1 + snapshot.eq.low / 12} min={0} max={1} onChange={(value) => setNeuralBand('low', value)} accent={accent} />
                <VerticalControl label="HARMONIC" value={1 + snapshot.eq.mid / 12} min={0} max={1} onChange={(value) => setNeuralBand('mid', value)} accent={accent} />
                <VerticalControl label="VOCALS" value={1 + snapshot.eq.high / 12} min={0} max={1} onChange={(value) => setNeuralBand('high', value)} accent={accent} />
              </div>
            )}
            {panel === 'EQ' && (
              <div className="flex justify-around">
                {(['low', 'mid', 'high'] as const).map((band) => (
                  <VerticalControl key={band} label={band.toUpperCase()} value={snapshot.eq[band]} min={-12} max={12} onChange={(value) => setEQBand(band, value)} accent={accent} />
                ))}
                <VerticalControl label="FILTER" value={audioEngine.getFilterFrequency(deck, 'lpf')} min={20} max={22000} onChange={(value) => audioEngine.setFilter(deck, 'lpf', value)} accent={accent} />
              </div>
            )}
            {panel === 'FX' && (
              <div
                className="fx-touch-pad"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setFXPad(event)
                }}
                onPointerMove={(event) => {
                  if (event.buttons > 0) setFXPad(event)
                }}
              >
                <span className="fx-axis-y">HP ↑</span>
                <span className="fx-axis-x">LP →</span>
              </div>
            )}
            {panel === 'CUE' && (
              <div className="hotcue-grid" aria-label={`Hot Cue Deck ${deck}`}>
                {snapshot.hotCues.map((cue, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-label={cue === null ? `Memorizza Hot Cue ${index + 1}` : `Vai a Hot Cue ${index + 1}; clic destro per cancellare`}
                    aria-pressed={cue !== null}
                    className={`hotcue-pad ${cue !== null ? `hotcue-pad-${index % 8} active` : ''}`}
                    onClick={() => audioEngine.triggerHotCue(deck, index)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      audioEngine.clearHotCue(deck, index)
                    }}
                    title={cue === null ? 'Clicca per memorizzare' : 'Clicca per richiamare · clic destro per cancellare'}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="hardware-performance-pads" aria-label={`Performance pad Deck ${deck}`}>
        <button type="button" onClick={() => audioEngine.cueTo(deck)} title="Torna al cue">CUE</button>
        <button type="button" onClick={() => audioEngine.setLoop(deck, true, 4)} title="Loop salvato di 4 battute">SAVED LOOP</button>
        <button type="button" aria-pressed={snapshot.loop} onClick={() => audioEngine.setLoop(deck, !snapshot.loop, 4)} title="Attiva o disattiva Auto Loop">AUTO LOOP</button>
        <button type="button" onClick={() => {
          audioEngine.setLoop(deck, true, 0.5)
          window.setTimeout(() => audioEngine.setLoop(deck, false, 0.5), 700)
        }} title="Roll di mezzo beat">ROLL</button>
      </div>

      {!isStarter && <div className={`mt-3 flex items-center justify-between gap-1 ${compact ? 'deck-compact-transport' : ''}`}>
        <button type="button" className="transport-secondary" aria-label="Imposta cue" onClick={() => audioEngine.setCue(deck, playhead)} title="Imposta Cue">
          <HelpCircle size={17} />
          <span>SET</span>
        </button>
        <button type="button" className="transport-secondary" aria-label="Salta al cue" onClick={() => audioEngine.cueTo(deck)} title="Salta al Cue">
          <Headphones size={17} />
          <span>CUE</span>
        </button>
        <button
          type="button"
          className="transport-play relative z-20"
          aria-label={snapshot.isPlaying ? `Pausa Deck ${deck}` : `Play Deck ${deck}`}
          onClick={() => void togglePlay()}
          disabled={!track}
          style={{ backgroundColor: snapshot.isPlaying ? '#35353a' : accent }}
        >
          {snapshot.isPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
        </button>
        <button type="button" className="transport-secondary" aria-label="Apri Neural Mix" onClick={() => setPanel('N')} title="Neural Mix">
          <AudioLines size={17} />
          <span>N</span>
        </button>
      </div>}

    </section>
  )
}))
