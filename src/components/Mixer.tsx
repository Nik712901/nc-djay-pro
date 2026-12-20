import { memo, useEffect, useRef, useState } from 'react'
import {
  Activity,
  AudioWaveform,
  ChevronDown,
  FolderOpen,
  Grid2X2,
  Headphones,
  Mic,
  MicOff,
  SlidersHorizontal,
  Waves,
  Zap,
} from 'lucide-react'
import {
  audioEngine,
  type DeckId,
  type EngineState,
  type TrackInfo,
} from '../audio/AudioEngine'
import { MathSoundLab, MATH_RHYTHM_PATTERNS } from '../audio/MathSoundLab'
import { SoundPacksModal } from './SoundPacksModal'

interface MixerProps {
  className?: string
  automix?: boolean
  automixActive?: boolean
  onAutomix?: () => void
  onAIMixLive?: () => void
  hideCrossfader?: boolean
  fourDeck?: boolean
  vuLevels?: Partial<Record<DeckId, number>>
  playing?: Partial<Record<DeckId, boolean>>
  tracks?: Partial<Record<DeckId, TrackInfo | null>>
  libraryTracks?: Array<{ name: string; bpm: number | null; key: string | null }>
  libraryFiles?: File[]
  onLoadLibraryTrack?: (file: File, deck: DeckId) => Promise<void> | void
  onOpenLibrary?: () => void
  isSmartphone?: boolean
}

type MixerTab = 'mixer' | 'waveform' | 'sampler'
type CrossfaderFX = 'Sfumatura' | 'Filter' | 'EQ' | 'Echo' | 'Neural Mix Fade'
type VisualizerStyle = 'waveform' | 'spectrum' | 'neon'

const VISUALIZER_STYLES: Array<{ id: VisualizerStyle; label: string }> = [
  { id: 'waveform', label: 'ONDE' },
  { id: 'spectrum', label: 'SPETTRO LED' },
  { id: 'neon', label: 'ONDA NEON' },
]
const DECK_VISUAL_COLORS: Record<DeckId, [string, string]> = {
  A: ['#0a84ff', '#62c6ff'],
  B: ['#D4AF37', '#ffe28a'],
  C: ['#bf5af2', '#e09aff'],
  D: ['#30d158', '#7dff9e'],
}

const CROSSFADE_FX: readonly CrossfaderFX[] = ['Sfumatura', 'Filter', 'EQ', 'Echo', 'Neural Mix Fade']
const DECKS: readonly DeckId[] = ['A', 'B', 'C', 'D']
const MAIN_DECKS: readonly DeckId[] = ['A', 'B']

const VUMeter = memo(function VUMeter({ deck, level }: { deck: DeckId; level: number }) {
  const safeLevel = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))
  const active = Math.ceil(safeLevel * 12)
  const color = { A: '#0a84ff', B: '#D4AF37', C: '#bf5af2', D: '#30d158' }[deck]
  return (
    <div className="mixer-vu !h-[78px]" role="meter" aria-label={`VU ${deck}`} aria-valuenow={Math.round(safeLevel * 100)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: 12 }, (_, index) => (
        <span key={index} style={{ backgroundColor: index < active ? color : undefined }} />
      ))}
    </div>
  )
})

function RotaryControl({
  label,
  value,
  min,
  max,
  onChange,
  ariaLabel,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  ariaLabel?: string
}) {
  const previousY = useRef<number | null>(null)
  const safeValue = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
  const ratio = (safeValue - min) / Math.max(0.0001, max - min)
  const angle = -135 + ratio * 270
  const changeByPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (previousY.current === null) return
    const delta = previousY.current - event.clientY
    previousY.current = event.clientY
    if (delta !== 0) onChange(Math.min(max, Math.max(min, safeValue + delta * (max - min) / 120)))
  }

  return (
    <button
      type="button"
      role="slider"
      aria-label={ariaLabel ?? label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={safeValue}
      tabIndex={0}
      className="rotary-control hardware-knob"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        previousY.current = event.clientY
      }}
      onPointerMove={changeByPointer}
      onPointerUp={() => { previousY.current = null }}
      onPointerCancel={() => { previousY.current = null }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') onChange(Math.min(max, safeValue + (max - min) / 100))
        if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') onChange(Math.max(min, safeValue - (max - min) / 100))
      }}
    >
      <span className="rotary-face">
        <span className="rotary-indicator" style={{ transform: `translateX(-50%) rotate(${angle}deg)` }} />
      </span>
      <span className="rotary-name leading-none">{label}</span>
      <span className="rotary-value leading-none">{label.startsWith('FILTER') || label === 'REV' ? `${Math.round(safeValue * 100)}%` : `${safeValue.toFixed(1)} dB`}</span>
    </button>
  )
}

function MiniWaveform({ deck, active, style = 'waveform' }: { deck: DeckId; active: boolean; style?: VisualizerStyle }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const freqRef = useRef(new Uint8Array(128))
  const timeRef = useRef(new Uint8Array(2048))
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    let frame = 0
    let lastDraw = 0
    let smooth = new Float32Array(48)
    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const pixelWidth = Math.max(1, Math.floor(rect.width * dpr))
      const pixelHeight = Math.max(1, Math.floor(rect.height * dpr))
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth
        canvas.height = pixelHeight
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, rect.width, rect.height)
      const [color, glowColor] = DECK_VISUAL_COLORS[deck]
      const center = rect.height / 2
      context.strokeStyle = 'rgba(255,255,255,0.12)'
      context.beginPath()
      context.moveTo(0, center)
      context.lineTo(rect.width, center)
      context.stroke()

      if (style === 'spectrum') {
        const data = audioEngine.getFrequencyData(deck, freqRef.current)
        const bars = 32
        const smoothLen = Math.max(smooth.length, bars)
        if (smooth.length !== smoothLen) smooth = new Float32Array(smoothLen)
        const barWidth = rect.width / bars
        if (data?.length) {
          for (let bar = 0; bar < bars; bar++) {
            const index = Math.floor(Math.pow(bar / bars, 1.6) * data.length * 0.72)
            const value = Math.min(1, data[index] / 255)
            smooth[bar] += (value - smooth[bar]) * (value > smooth[bar] ? 0.55 : 0.18)
            const height = Math.max(2, smooth[bar] * (rect.height - 6))
            const gradient = context.createLinearGradient(0, rect.height, 0, rect.height - height)
            gradient.addColorStop(0, color)
            gradient.addColorStop(1, glowColor)
            context.fillStyle = gradient
            context.shadowColor = color
            context.shadowBlur = 5
            context.fillRect(bar * barWidth + 1, rect.height - height, Math.max(1, barWidth - 2), height)
            context.shadowBlur = 0
          }
        } else {
          context.fillStyle = 'rgba(255,255,255,0.10)'
          for (let bar = 0; bar < bars; bar++) context.fillRect(bar * barWidth + 1, rect.height - 3, Math.max(1, barWidth - 2), 3)
        }
        return
      }

      if (style === 'neon') {
        const data = audioEngine.getTimeDomainData(deck, timeRef.current)
        context.save()
        context.strokeStyle = color
        context.lineWidth = 1.6
        context.shadowColor = color
        context.shadowBlur = 7
        context.beginPath()
        if (data?.length) {
          for (let x = 0; x <= rect.width; x++) {
            const index = Math.min(data.length - 1, Math.floor((x / Math.max(1, rect.width)) * data.length))
            const y = center + ((data[index] - 128) / 128) * (center - 2)
            if (x === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          }
        } else {
          context.moveTo(0, center)
          context.lineTo(rect.width, center)
        }
        context.stroke()
        context.restore()
        return
      }

      const data = audioEngine.getWaveformData(deck)
      const samples = deck === 'A' ? data?.channelA : data?.channelB
      if (!samples?.length) return
      const step = Math.max(1, Math.floor(samples.length / rect.width))
      context.strokeStyle = color
      context.lineWidth = 1
      for (let x = 0; x < rect.width; x++) {
        const index = Math.min(samples.length - 1, x * step)
        const amplitude = Math.max(2, samples[index] * center)
        context.beginPath()
        context.moveTo(x, center - amplitude)
        context.lineTo(x, center + amplitude)
        context.stroke()
      }
    }
    const animate = (now: number) => {
      if (now - lastDraw >= (style === 'waveform' ? 50 : 33)) {
        draw()
        lastDraw = now
      }
      frame = window.requestAnimationFrame(animate)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    if (active) frame = window.requestAnimationFrame(animate)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [active, deck, style])

  return <canvas ref={canvasRef} className="mini-waveform" aria-label={`Waveform Deck ${deck}`} />
}

export const Mixer = memo(function Mixer({
  className = '',
  automix = false,
  automixActive = false,
  onAutomix,
  onAIMixLive,
  hideCrossfader = false,
  fourDeck = false,
  isSmartphone = false,
  vuLevels = { A: 0, B: 0 },
  playing = { A: false, B: false },
  tracks = {},
  libraryTracks = [],
  libraryFiles = [],
  onLoadLibraryTrack,
  onOpenLibrary,
}: MixerProps) {
  const [engineState, setEngineState] = useState<EngineState | null>(null)
  const [tab, setTab] = useState<MixerTab>('mixer')
  const [eqView, setEqView] = useState(false)
  const [filters, setFilters] = useState({ A: 0.5, B: 0.5, C: 0.5, D: 0.5 })
  const [effectMenuOpen, setEffectMenuOpen] = useState(false)
  const [activeFX, setActiveFX] = useState<CrossfaderFX>('Sfumatura')
  const [samplerError, setSamplerError] = useState<string | null>(null)
  const [samplerMode, setSamplerMode] = useState<'sampler' | 'looper'>('sampler')
  const [soundPacksOpen, setSoundPacksOpen] = useState(false)
  const [activePack, setActivePack] = useState(() => audioEngine.getSamplerPack())
  const [activeRhythm, setActiveRhythm] = useState(MATH_RHYTHM_PATTERNS[0].name)
  const [padLabels, setPadLabels] = useState<string[]>(() => [...MathSoundLab.getPack(audioEngine.getSamplerPack()).pads])
  const [personalPadLabels, setPersonalPadLabels] = useState<Array<string | null>>(() => Array.from({ length: 8 }, () => null))
  const [loopActive, setLoopActive] = useState(false)
  const [captureDeck, setCaptureDeck] = useState<DeckId>('A')
  const [captureSlot, setCaptureSlot] = useState(7)
  const [capturing, setCapturing] = useState(false)
  const [cueDecks, setCueDecks] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false })
  const [micEnabled, setMicEnabled] = useState(false)
  const [talkoverEnabled, setTalkoverEnabled] = useState(false)
  const [micVolume, setMicVolume] = useState(0.8)
  const [micReverb, setMicReverb] = useState(0)
  const [micError, setMicError] = useState<string | null>(null)
  const [visualizerStyle, setVisualizerStyle] = useState<VisualizerStyle>('waveform')
  const [browserTrackIndex, setBrowserTrackIndex] = useState(0)
  const [browserError, setBrowserError] = useState<string | null>(null)

  useEffect(() => audioEngine.subscribe(setEngineState), [])

  // Sincronizza lo stile del visualizzatore con l'anello LED dei piatti (Deck).
  useEffect(() => {
    const shell = document.querySelector('.app-shell')
    shell?.setAttribute('data-viz-style', visualizerStyle)
    return () => { shell?.removeAttribute('data-viz-style') }
  }, [visualizerStyle])
  useEffect(() => () => {
    audioEngine.stopSamplerLoop()
    audioEngine.setCueMonitor('A', false)
    audioEngine.setCueMonitor('B', false)
    audioEngine.setTalkover(false)
    void audioEngine.setMicEnabled(false)
  }, [])

  const deckValue = (deck: DeckId) => engineState?.[`deck${deck}` as 'deckA' | 'deckB' | 'deckC' | 'deckD']
  const crossfader = engineState?.master.crossfader ?? audioEngine.getCrossfader()
  const activeDecks = fourDeck ? DECKS : MAIN_DECKS
  const leftDecks = fourDeck ? (['A', 'C'] as const) : (['A'] as const)
  const rightDecks = fourDeck ? (['B', 'D'] as const) : (['B'] as const)
  const browserTracks = libraryFiles.length
    ? libraryFiles.map((file, index) => ({
      file: file as File | null,
      name: libraryTracks[index]?.name ?? file.name,
      bpm: libraryTracks[index]?.bpm ?? null,
      key: libraryTracks[index]?.key ?? null,
    }))
    : libraryTracks.map((track) => ({
      file: null as File | null,
      name: track.name,
      bpm: track.bpm,
      key: track.key,
    }))

  const cycleVisualizer = () => {
    setVisualizerStyle((current) => {
      const index = VISUALIZER_STYLES.findIndex((entry) => entry.id === current)
      return VISUALIZER_STYLES[(index + 1) % VISUALIZER_STYLES.length].id
    })
  }

  const loadBrowserTrack = async (file: File | null, deck: DeckId) => {
    if (!file || !onLoadLibraryTrack) return
    setBrowserError(null)
    try {
      await onLoadLibraryTrack(file, deck)
    } catch (error) {
      console.error(`Unable to load ${file.name} into Deck ${deck} from display browser`, error)
      setBrowserError(`Impossibile caricare ${file.name} sul Deck ${deck}.`)
    }
  }

  const setFilter = (deck: DeckId, value: number) => {
    const position = Math.max(0, Math.min(1, value))
    setFilters((current) => ({ ...current, [deck]: position }))
    audioEngine.setFilterPosition(deck, position)
  }

  const selectCrossfaderFX = (next: CrossfaderFX) => {
    if (activeFX === 'Filter' && next !== 'Filter') {
      for (const deck of activeDecks) setFilter(deck, 0.5)
    }
    if (activeFX === 'Echo' && next !== 'Echo') {
      for (const deck of activeDecks) audioEngine.setFX(deck, 'ECHO', false)
    }
    setActiveFX(next)
  }

  const applyFX = (value: number) => {
    audioEngine.setCrossfader(value)
    if (activeFX === 'Sfumatura') {
      audioEngine.setCrossfaderCurve('constant-power')
    } else if (activeFX === 'Filter') {
      for (const deck of leftDecks) setFilter(deck, value)
      for (const deck of rightDecks) setFilter(deck, 1 - value)
    } else if (activeFX === 'EQ') {
      for (const deck of leftDecks) audioEngine.setEQ(deck, 'low', (value - 1) * 12)
      for (const deck of rightDecks) audioEngine.setEQ(deck, 'high', (0 - value) * 12)
    } else if (activeFX === 'Echo') {
      for (const deck of activeDecks) {
        const wet = Math.abs(value - (leftDecks.some((sideDeck) => sideDeck === deck) ? 1 : 0)) * 0.45
        audioEngine.setFXDryWet(deck, 'ECHO', wet)
        audioEngine.setFX(deck, 'ECHO', wet > 0.01)
      }
    } else {
      for (const deck of leftDecks) {
        audioEngine.setEQ(deck, 'low', value * 12 - 12)
        audioEngine.setEQ(deck, 'high', value * 12 - 12)
      }
      for (const deck of rightDecks) {
        audioEngine.setEQ(deck, 'low', (1 - value) * 12 - 12)
        audioEngine.setEQ(deck, 'high', (1 - value) * 12 - 12)
      }
    }
  }

  const playPad = async (slot: number) => {
    setSamplerError(null)
    try {
      const syncDeck: DeckId = deckValue('A')?.isPlaying ? 'A' : deckValue('B')?.isPlaying ? 'B' : 'A'
      await audioEngine.playSamplerSlot(slot, syncDeck)
    } catch (error) {
      console.error(`Unable to play sampler pad ${slot + 1}`, error)
      setSamplerError('Attiva prima l’audio per riprodurre i sample.')
    }
  }

  const selectPack = (name: string) => {
    setActivePack(name)
    audioEngine.setSamplerPack(name)
    const packLabels = MathSoundLab.getPack(name).pads
    setPersonalPadLabels(Array.from({ length: 8 }, () => null))
    setPadLabels([...packLabels])
  }

  const importSounds = async (files: File[], startSlot: number) => {
    if (startSlot < 0 || startSlot + files.length > 8) throw new RangeError('Imported sounds exceed the eight sampler pads')
    const names: string[] = [...MathSoundLab.getPack(activePack).pads]
    for (const [index, file] of files.entries()) {
      const slot = startSlot + index
      await audioEngine.loadSamplerSample(slot, file)
      names[slot] = file.name.replace(/\.[^.]+$/, '')
    }
    setPersonalPadLabels((current) => current.map((name, index) => index >= startSlot && index < startSlot + files.length ? names[index] : name))
    setPadLabels(names.map((name, index) => index >= startSlot && index < startSlot + files.length ? name : personalPadLabels[index] ?? name))
  }

  const startLoop = async (rhythmName: string) => {
    const syncDeck: DeckId = deckValue('A')?.isPlaying ? 'A' : 'B'
    const bpm = deckValue(syncDeck)?.bpm ?? 120
    try {
      setSamplerError(null)
      const rhythm = MathSoundLab.getRhythmPattern(rhythmName)
      await audioEngine.startSamplerLoop(bpm, rhythm.pattern, syncDeck)
      setLoopActive(true)
    } catch (error) {
      console.error('Unable to start quantized sampler loop', error)
      setSamplerError('Impossibile avviare il loop: attiva l’audio e riprova.')
      setLoopActive(false)
    }
  }

  const toggleLoop = async () => {
    if (loopActive) {
      audioEngine.stopSamplerLoop()
      setLoopActive(false)
      return
    }
    await startLoop(activeRhythm)
  }

  const selectRhythm = (rhythmName: string) => {
    setActiveRhythm(rhythmName)
    if (loopActive) void startLoop(rhythmName)
  }

  const previewPack = async (name: string, mode: 'loops' | 'samples') => {
    const syncDeck: DeckId = deckValue('A')?.isPlaying ? 'A' : 'B'
    const bpm = deckValue(syncDeck)?.bpm ?? MathSoundLab.getPack(name).bpm
    setSamplerError(null)
    await audioEngine.previewSamplerPack(name, mode, bpm)
  }

  const capturePad = async () => {
    setCapturing(true)
    setSamplerError(null)
    try {
      await audioEngine.captureSamplerFromDeck(captureDeck, captureSlot, 4)
      const label = `REC ${captureDeck}`
      setPersonalPadLabels((current) => current.map((name, index) => index === captureSlot ? label : name))
      setPadLabels((current) => current.map((name, index) => index === captureSlot ? label : name))
    } catch (error) {
      console.error(`Unable to capture four bars from Deck ${captureDeck}`, error)
      setSamplerError('Live Sample Capture non disponibile su questo deck/browser.')
    } finally {
      setCapturing(false)
    }
  }

  const startMixNow = async () => {
    if (deckValue('B')?.hasBuffer && !deckValue('B')?.isPlaying) {
      try {
        await audioEngine.play('B')
      } catch (error) {
        console.error('Unable to start Deck B for instant mix', error)
        setSamplerError('Impossibile avviare Deck B.')
      }
    }
    applyFX(1)
  }

  return (
    <section className={`mixer-surface !p-2 ${className}`} aria-label="Mixer centrale">
      <div className="mixer-tabs shrink-0 !pb-1.5" role="tablist" aria-label="Sezioni mixer">
        <button type="button" role="tab" aria-selected={tab === 'mixer'} onClick={() => setTab('mixer')} className={tab === 'mixer' ? 'mixer-tab selected !py-1' : 'mixer-tab !py-1'}>
          <SlidersHorizontal size={15} /><span>MIX</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'waveform'} onClick={() => setTab('waveform')} className={tab === 'waveform' ? 'mixer-tab selected !py-1' : 'mixer-tab !py-1'}>
          <Waves size={15} /><span>WAVE</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sampler'} onClick={() => setTab('sampler')} className={tab === 'sampler' ? 'mixer-tab selected !py-1' : 'mixer-tab !py-1'}>
          <Grid2X2 size={15} /><span>SAMPLER</span>
        </button>
      </div>

      {tab === 'mixer' && (
        <section className={`mixer-hd-display mixer-hd-display-${visualizerStyle} shrink-0 !mb-1 !gap-1 !p-1.5`} aria-label="Display tracce e playlist">
          <div className="mixer-display-head">
            <span className="mixer-display-title">ENGINE DISPLAY · {VISUALIZER_STYLES.find((entry) => entry.id === visualizerStyle)?.label}</span>
            <button
              type="button"
              className="mixer-viz-cycle !h-[22px] !w-[22px] !basis-[22px]"
              aria-label="Cambia stile visualizzatore"
              title="Cambia stile: onde / spettro LED / onda neon"
              onClick={cycleVisualizer}
            >
              <Activity size={12} />
            </button>
          </div>
          <div className="mixer-display-waveforms [&_canvas]:!h-[24px]">
            {MAIN_DECKS.map((deck) => (
              <div className={`mixer-display-deck mixer-display-deck-${deck.toLowerCase()} !gap-0.5`} key={deck}>
                <div><strong>DECK {deck}</strong><span>{tracks[deck]?.name ?? 'Nessuna traccia'}</span></div>
                <MiniWaveform deck={deck} active={playing[deck] ?? false} style={visualizerStyle} />
                <small className="leading-none">{tracks[deck]?.bpm ? `${Math.round(tracks[deck]!.bpm)} BPM` : '— BPM'} · {tracks[deck]?.key ?? '—'}</small>
              </div>
            ))}
          </div>
          <div className="mixer-display-browser !gap-1 !pt-1" aria-label="Browser playlist">
            <div className="mixer-browser-head">
              <span>PLAYLIST · {browserTracks.length} BRANI</span>
              <button type="button" className="mixer-browser-open !min-h-[20px] !px-1.5" onClick={() => onOpenLibrary?.()}>
                <FolderOpen size={11} /> + CARICA PLAYLIST / CARTELLE
              </button>
            </div>
            <div className="mixer-browser-list !max-h-[91px]" role="listbox" aria-label="Brani playlist">
              {browserTracks.length ? browserTracks.map((track, index) => (
                <div
                  key={`${track.name}-${index}`}
                  className={`mixer-browser-row ${index === browserTrackIndex ? 'selected' : ''}`}
                  role="option"
                  aria-selected={index === browserTrackIndex}
                  tabIndex={0}
                  onClick={() => setBrowserTrackIndex(index)}
                  onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setBrowserTrackIndex(index) } }}
                >
                  <span className="mixer-browser-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="mixer-browser-name">{track.name}</span>
                  <span className="mixer-browser-meta">{track.bpm ? `${Math.round(track.bpm)} BPM` : '— BPM'}</span>
                  <span className="mixer-browser-meta">{track.key ?? '— KEY'}</span>
                  <span className="mixer-browser-loads">
                    <button type="button" disabled={!track.file} aria-label={`Carica ${track.name} sul Deck A`} onClick={(event) => { event.stopPropagation(); void loadBrowserTrack(track.file, 'A') }}>LOAD A</button>
                    <button type="button" disabled={!track.file} aria-label={`Carica ${track.name} sul Deck B`} onClick={(event) => { event.stopPropagation(); void loadBrowserTrack(track.file, 'B') }}>LOAD B</button>
                  </span>
                </div>
              )) : (
                <div className="mixer-browser-empty">Nessun brano: usa + CARICA PLAYLIST / CARTELLE per aggiungere file.</div>
              )}
            </div>
            {browserError && <p className="mixer-browser-error" role="alert">{browserError}</p>}
          </div>
        </section>
      )}

      <div className="mixer-tab-content min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {tab === 'mixer' && (
          <div className="mixer-control-area min-h-0 justify-evenly gap-1 py-0.5">
            <div className="mixer-knob-row shrink-0 !min-h-0 py-0.5 [&_.rotary-control]:!gap-0.5">
              {eqView
                ? (['high', 'mid', 'low'] as const).map((band) => (
                    <RotaryControl
                      key={band}
                      label={band.toUpperCase()}
                      min={-12}
                      max={12}
                      value={deckValue('A')?.eq[band] ?? 0}
                      onChange={(value) => {
                        for (const deck of activeDecks) audioEngine.setEQ(deck, band, value)
                      }}
                    />
                  ))
                : activeDecks.map((deck) => (
                    <RotaryControl
                      key={deck}
                      label={`FILTER ${deck}`}
                      min={0}
                      max={1}
                      value={filters[deck]}
                      onChange={(value) => setFilter(deck, value)}
                    />
                  ))}
            </div>

            <div className="channel-faders shrink-0 !min-h-0 py-0.5">
              {activeDecks.map((deck) => (
                <div className={`channel-strip flex items-center ${fourDeck ? 'gap-0.5' : 'gap-1.5'}`} key={deck}>
                  <VUMeter deck={deck} level={vuLevels[deck] ?? 0} />
                  <div className="channel-fader !h-[84px] !justify-between !gap-0">
                    <div className="relative flex w-6 flex-1 items-center justify-center">
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="any"
                        value={deckValue(deck)?.volume ?? 1}
                        onChange={(event) => audioEngine.setChannelVolume(deck, Number(event.target.value))}
                        aria-label={`Volume Deck ${deck}`}
                        className={"vertical-channel-fader hardware-fader !w-[72px] " + (deck === 'B' ? 'fader-gold' : 'fader-' + deck.toLowerCase())}
                      />
                    </div>
                    <span className="leading-none">{deck}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mixer-extra-controls shrink-0 !min-h-[28px] py-0">
              <button
                type="button"
                aria-label={eqView ? 'Mostra filtri' : 'Mostra EQ'}
                aria-pressed={eqView}
                onClick={() => setEqView((value) => !value)}
                className={`eq-toggle ${eqView ? 'active' : ''}`}
              >
                EQ
              </button>
              <label className="master-control">
                MASTER
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="any"
                  value={engineState?.master.volume ?? 1}
                  onChange={(event) => audioEngine.setMasterVolume(Number(event.target.value))}
                  aria-label="Master volume"
                />
              </label>
            </div>
          </div>
        )}

        {tab === 'waveform' && (
          <div className="beatmatch-panel min-h-0 flex-1 justify-evenly">
            <div className="beatmatch-heading"><AudioWaveform size={15} /> BEATMATCH</div>
            {activeDecks.map((deck) => (
              <div className={`beatmatch-deck min-w-0`} key={deck}>
                <span className={deck === 'A' ? 'deck-a-color' : deck === 'B' ? 'deck-b-color' : deck === 'C' ? 'text-[#bf5af2]' : 'text-[#30d158]'}>DECK {deck}</span>
                <MiniWaveform deck={deck} active={playing[deck] ?? false} />
              </div>
            ))}
          </div>
        )}

        {tab === 'sampler' && (
          <div className="sampler-panel min-h-0 flex-1 justify-evenly">
            <div className="sampler-toolbar">
              <div className="sampler-mode-switch" role="tablist" aria-label="Modalità sampler">
                <button type="button" role="tab" aria-selected={samplerMode === 'sampler'} className={samplerMode === 'sampler' ? 'active' : ''} onClick={() => setSamplerMode('sampler')}>SAMPLER</button>
                <button type="button" role="tab" aria-selected={samplerMode === 'looper'} className={samplerMode === 'looper' ? 'active' : ''} onClick={() => setSamplerMode('looper')}>LOOPER</button>
              </div>
              <button type="button" className="soundpacks-open-button" onClick={() => setSoundPacksOpen(true)}>PACCHETTI +</button>
            </div>
            {samplerMode === 'sampler' ? (
              <>
                <div className="sampler-grid">
                  {padLabels.map((pad, index) => (
                    <button type="button" key={index} className={isSmartphone ? 'sampler-pad text-[9px]' : 'sampler-pad text-[10px]'} onClick={() => void playPad(index)}>
                      <span className="sampler-pad-led" />
                      <span>{pad}</span>
                    </button>
                  ))}
                </div>
                <div className="rec-pad-controls">
                  <label>DECK
                    <select value={captureDeck} onChange={(event) => setCaptureDeck(event.target.value as DeckId)}>
                      <option value="A">A</option><option value="B">B</option>
                    </select>
                  </label>
                  <label>PAD
                    <select value={captureSlot} onChange={(event) => setCaptureSlot(Number(event.target.value))}>
                      {padLabels.map((label, index) => <option key={index} value={index}>{index + 1} · {label}</option>)}
                    </select>
                  </label>
                  <button type="button" disabled={capturing || !deckValue(captureDeck)?.isPlaying} onClick={() => void capturePad()}>{capturing ? 'REC · 4 BATTUTE…' : '● REC PAD'}</button>
                </div>
              </>
            ) : (
              <div className="looper-controls">
                <strong>{activeRhythm} · {deckValue('A')?.bpm ?? deckValue('B')?.bpm ?? 120} BPM</strong>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  PATTERN
                  <select
                    aria-label="Pattern ritmico"
                    value={activeRhythm}
                    onChange={(event) => selectRhythm(event.target.value)}
                    style={{
                      maxWidth: 150,
                      padding: '5px 7px',
                      border: '1px solid var(--line-subtle)',
                      borderRadius: 5,
                      color: 'var(--text-main)',
                      background: 'var(--surface-control)',
                      fontSize: 9,
                    }}
                  >
                    {MATH_RHYTHM_PATTERNS.map((rhythm) => <option key={rhythm.name} value={rhythm.name}>{rhythm.name}</option>)}
                  </select>
                </label>
                <div className={loopActive ? 'looper-beat-grid playing' : 'looper-beat-grid'}>
                  {Array.from({ length: 16 }, (_, index) => <span key={index} className={index % 4 === 0 ? 'bar-beat' : ''} />)}
                </div>
                <button type="button" className={loopActive ? 'active' : ''} onClick={() => void toggleLoop()}>{loopActive ? 'STOP LOOP' : 'START 4-BAR LOOP'}</button>
              </div>
            )}
            {soundPacksOpen && <SoundPacksModal activePack={activePack} padLabels={padLabels} onSelectPack={selectPack} onPreviewPack={previewPack} onImportFiles={importSounds} onClose={() => setSoundPacksOpen(false)} />}
            {samplerError && <p role="alert" className="mt-2 text-center text-[10px] text-red-300">{samplerError}</p>}
          </div>
        )}
      </div>
      <div className="mixer-monitor-mic-stack mic-controls shrink-0 flex flex-col !gap-1.5 !pt-1.5 !pb-0.5" aria-label="Cuffie, microfono e talkover">
        <div className="mic-row flex items-center justify-center gap-1.5" aria-label="Pre-ascolto cuffie">
          {activeDecks.map((deck) => (
            <button
              key={deck}
              type="button"
              className={"cue-monitor-button mixer-cue-headphones !inline-flex items-center justify-center !w-auto !h-[24px] !rounded-full px-2 gap-1 text-[9px] font-bold shrink-0 " + (cueDecks[deck] ? 'active' : '')}
              aria-label={`Pre-ascolto cuffie Deck ${deck}`}
              aria-pressed={cueDecks[deck]}
              onClick={() => {
                const enabled = !cueDecks[deck]
                setCueDecks((current) => ({ ...current, [deck]: enabled }))
                audioEngine.setCueMonitor(deck, enabled)
              }}
            >
              <Headphones size={12} />
              <span>{deck}</span>
            </button>
          ))}
        </div>
        <div className="mic-row flex items-center justify-center gap-2.5">
          <button type="button" className={"mic-toggle shrink-0 !min-h-[26px] " + (micEnabled ? 'active' : '')} aria-pressed={micEnabled} onClick={() => {
            void audioEngine.setMicEnabled(!micEnabled).then(() => {
              setMicEnabled((enabled) => !enabled)
              setMicError(null)
            }).catch((micStartError: unknown) => {
              console.error('Unable to change microphone state', micStartError)
              setMicError(micStartError instanceof Error ? micStartError.message : 'Impossibile attivare il microfono.')
            })
          }}>
            {micEnabled ? <Mic size={14} /> : <MicOff size={14} />} MIC {micEnabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" className={"talkover-toggle shrink-0 !min-h-[26px] " + (talkoverEnabled ? 'active' : '')} aria-pressed={talkoverEnabled} onClick={() => {
            const enabled = !talkoverEnabled
            setTalkoverEnabled(enabled)
            audioEngine.setTalkover(enabled)
          }}>TALKOVER</button>
        </div>
        <div className={isSmartphone ? 'mic-row flex-row items-center gap-3 px-1 [&_.rotary-control]:!gap-0.5' : 'mic-row flex items-center justify-between gap-3 px-1 [&_.rotary-control]:!gap-0.5'}>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-[9px] font-extrabold tracking-wider text-[var(--text-muted)] whitespace-nowrap">
            <span className="shrink-0">VOL MIC</span>
            <input
              type="range"
              min="0"
              max="1"
              step="any"
              value={micVolume}
              onChange={(event) => {
                const value = Number(event.target.value)
                setMicVolume(value)
                audioEngine.setMicVolume(value)
              }}
              aria-label="Volume microfono"
              className="min-w-0 flex-1 !w-full max-w-[130px]"
            />
          </label>
          <div className="shrink-0">
            <RotaryControl label="REV" ariaLabel="Riverbero voce" min={0} max={1} value={micReverb} onChange={(value) => {
              setMicReverb(value)
              audioEngine.setMicReverb(value)
            }} />
          </div>
        </div>
        {micError && <span className="mic-error" role="alert">{micError}</span>}
      </div>

      {automix && (
        <div className={isSmartphone ? 'automix-strip shrink-0 flex-row' : 'automix-strip shrink-0'}>
          <span>AUTOMIX</span>
          <button type="button" onClick={onAutomix}>{automixActive ? 'Stop Automix' : 'Mix adesso'}</button>
        </div>
      )}

      <div className="ai-mix-live-strip shrink-0 !py-0.5">
        <button
          type="button"
          className="hardware-btn ai-mix-live-btn !min-h-[30px]"
          onClick={() => onAIMixLive?.()}
          aria-label="AI MIX Live - sincronizza i deck ed esegue una transizione live con EQ, Filter ed effetti"
        >
          <Zap size={16} /> AI MIX LIVE
        </button>
      </div>

      {!hideCrossfader && <div className="crossfader-section shrink-0 !pt-1.5">
        <div className="crossfader-labels"><span className="deck-a-color">A</span><span>CROSSFADER</span><span className="deck-b-color">B</span></div>
        <div className="crossfader-control !mt-1">
          <input
            type="range"
            min="0"
            max="1"
            step="any"
            value={crossfader}
            onChange={(event) => applyFX(Number(event.target.value))}
            aria-label="Crossfader"
            className="crossfader-slider"
          />
          <div className="relative">
            <button type="button" className={"crossfader-menu-trigger " + (effectMenuOpen ? 'active' : '')} aria-label="Apri Crossfader FX" aria-expanded={effectMenuOpen} onClick={() => setEffectMenuOpen((open) => !open)}>
              <ChevronDown size={16} />
            </button>
            {effectMenuOpen && (
              <div className="crossfader-menu">
                {CROSSFADE_FX.map((fx) => (
                  <button type="button" key={fx} className={activeFX === fx ? 'active' : ''} onClick={() => { selectCrossfaderFX(fx); setEffectMenuOpen(false) }}>
                    {fx}
                  </button>
                ))}
                <button type="button" className="mix-now-button" onClick={() => void startMixNow()}>Mix adesso</button>
              </div>
            )}
          </div>
        </div>
      </div>}
    </section>
  )
})
