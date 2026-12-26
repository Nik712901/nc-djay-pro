import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  CircleDot,
  Cast,
  Mic,
  Mic2,
  Music2,
  Pause,
  Play,
  Settings,
  Sparkles,
  Square,
  Usb,
  X,
} from 'lucide-react'
import { audioEngine, type DeckId, type EngineState, type FXType, type TrackInfo } from './audio/AudioEngine'
import { Deck, type DeckHandle } from './components/Deck'
import { Mixer } from './components/Mixer'
import { loadSavedSettings, SettingsModal, SKINS, type AppSettings } from './components/SettingsModal'
import { LibraryModal } from './components/LibraryModal'
import { KaraokeModal } from './components/KaraokeModal'
import { WirelessOutputModal } from './components/WirelessOutputModal'
import { PianoSynthModal } from './components/PianoSynthModal'
import { AiProducerModal } from './components/AiProducerModal'
import { type ModalMode } from './components/modalModes'
import type { MathPatternStep } from './audio/MathSoundLab'

type AppPhase = 'splash' | 'privacy' | 'console'
type LayoutMode = 'CLASSIC' | 'STARTER' | 'AUTOMIX' | '4 DECK'

interface ViewportRect {
  left: number
  top: number
  width: number
  height: number
}

const CONSENT_KEY = 'nc-djay-privacy-consent'

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00'
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
}

function App() {
  const [phase, setPhase] = useState<AppPhase>('splash')
  const [consentError, setConsentError] = useState<string | null>(null)
  const [engineState, setEngineState] = useState<EngineState | null>(null)
  const [tracks, setTracks] = useState<Record<DeckId, TrackInfo | null>>({ A: null, B: null, C: null, D: null })
  const [libraryTracks, setLibraryTracks] = useState<Array<{ name: string; bpm: number | null; key: string | null }>>([])
  const [libraryFiles, setLibraryFiles] = useState<File[]>([])
  const _handleLibraryAnalyzed = useCallback((tracks: Array<{ name: string; bpm: number | null; key: string | null }>, files?: File[]) => {
    setLibraryTracks(tracks)
    if (files) setLibraryFiles(files)
  }, [])
  const [playheads, setPlayheads] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 })
  const [vuLevels, setVuLevels] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 })
  const [layout, setLayout] = useState<LayoutMode>('CLASSIC')
  const [deckStyle, setDeckStyle] = useState<'vinile' | 'moderno'>('vinile')
  const [settings, setSettings] = useState<AppSettings>(() => loadSavedSettings())
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [synthMode, setSynthMode] = useState<ModalMode>('closed')
  const [karaokeMode, setKaraokeMode] = useState<ModalMode>('closed')
  const [deckVisible, setDeckVisible] = useState(true)
  const [wirelessOpen, setWirelessOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [aiProducerOpen, setAiProducerOpen] = useState(false)
  const [guidedPitchClasses, setGuidedPitchClasses] = useState<number[]>([])
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [midiConnected, setMidiConnected] = useState(false)
  const [midiStatus, setMidiStatus] = useState('MIDI non connesso')
  const [automixActive, setAutomixActive] = useState(false)
  const [starterPanel, setStarterPanel] = useState<'FX' | 'MIXER' | null>(null)
  const [starterFX, setStarterFX] = useState<Record<DeckId, Record<FXType, boolean>>>({
    A: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    B: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    C: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    D: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
  })
  const [error, setError] = useState<string | null>(null)
  const deckARef = useRef<DeckHandle>(null)
  const deckBRef = useRef<DeckHandle>(null)
  const deckCRef = useRef<DeckHandle>(null)
  const deckDRef = useRef<DeckHandle>(null)
  const deckRef = (deck: DeckId) => ({
    A: deckARef,
    B: deckBRef,
    C: deckCRef,
    D: deckDRef,
  })[deck]
  const recordingStartedAt = useRef<number | null>(null)
  const automixTimer = useRef<number | null>(null)
  const modalModesRef = useRef({ synth: 'closed' as ModalMode, karaoke: 'closed' as ModalMode, deck: true })
  const viewportRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const consoleSlotRef = useRef<HTMLDivElement>(null)
  const [consoleSlotSize, setConsoleSlotSize] = useState({ width: 0, height: 0 })
  const karaokeSlotRef = useRef<HTMLDivElement>(null)
  const [karaokeSlotSize, setKaraokeSlotSize] = useState({ width: 0, height: 0 })
  const synthSlotRef = useRef<HTMLDivElement>(null)
  const [synthSlotSize, setSynthSlotSize] = useState({ width: 0, height: 0 })
  const [viewportSize, setViewportSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const aiPlaylistRef = useRef<File[]>([])
  const aiPlaylistIndexRef = useRef(0)
  const aiMixAutoTriggeredRef = useRef(false)
  const engineStateRef = useRef<EngineState | null>(null)
  const tracksRef = useRef(tracks)
  const aiMixRunningRef = useRef(false)
  const aiMixActiveRef = useRef(false)
  const [aiMixActive, setAiMixActive] = useState(false)

  useEffect(() => {
    modalModesRef.current = { synth: synthMode, karaoke: karaokeMode, deck: deckVisible }
  }, [synthMode, karaokeMode, deckVisible])

  useEffect(() => {
    tracksRef.current = tracks
  }, [tracks])

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const update = () => setViewportSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  useEffect(() => {
    if (!menuOpen || !headerRef.current) {
      setMenuAnchor(null)
      return
    }
    const rect = headerRef.current.getBoundingClientRect()
    setMenuAnchor({ x: rect.left + rect.width / 2, y: rect.bottom + 5 })
  }, [menuOpen])

  useEffect(() => {
    const unlock = () => { void audioEngine.resume().catch(() => {}) }
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'keydown', 'click']
    events.forEach((event) => window.addEventListener(event, unlock, { passive: true }))
    return () => events.forEach((event) => window.removeEventListener(event, unlock))
  }, [])

  useEffect(() => {
    return audioEngine.subscribe((state) => {
      engineStateRef.current = state
      setEngineState(state)
    })
  }, [])

  useEffect(() => {
    audioEngine.setMasterVolume(settings.masterVolume)
  }, [settings.masterVolume])

  useEffect(() => {
    audioEngine.setSplitOutput(settings.splitOutput)
  }, [settings.splitOutput])

  useEffect(() => {
    const curve = settings.crossfaderCurve === 'Lineare' || settings.crossfaderCurve === 'Attenuato'
      ? 'linear'
      : settings.crossfaderCurve === 'Cut'
        ? 'cut'
        : 'constant-power'
    audioEngine.setCrossfaderCurve(curve)
  }, [settings.crossfaderCurve])

  useEffect(() => {
    try {
      window.localStorage.setItem('nc-djay-settings-v1', JSON.stringify(settings))
    } catch (error) {
      console.error('Unable to save settings', error)
    }
  }, [settings])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentPlayheads: Record<DeckId, number> = {
        A: audioEngine.getPlayheadTime('A'),
        B: audioEngine.getPlayheadTime('B'),
        C: audioEngine.getPlayheadTime('C'),
        D: audioEngine.getPlayheadTime('D'),
      }
      setPlayheads((current) => (['A', 'B', 'C', 'D'] as const).every((deck) => current[deck] === currentPlayheads[deck]) ? current : currentPlayheads)
      const levels = audioEngine.getVULevels()
      setVuLevels((current) => (['A', 'B', 'C', 'D'] as const).every((deck) => current[deck] === levels[deck])
        ? current
        : { A: levels.A, B: levels.B, C: levels.C, D: levels.D })
      if (recordingStartedAt.current !== null) {
        const seconds = Math.floor((Date.now() - recordingStartedAt.current) / 1000)
        setRecordSeconds((current) => current === seconds ? current : seconds)
      }
    }, 150)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const neonSkins = ['neon-acid', 'cyber-neon', 'gold-luxury', 'club-crimson']
    if (!neonSkins.includes(settings.skin)) {
      root.style.removeProperty('--beat-intensity')
      return
    }

    const updateBeatIntensity = () => {
      const levels = audioEngine.getVULevels()
      const peak = Math.max(levels.left, levels.right)
      const intensity = 8 + Math.max(0, Math.min(1, peak)) * 22
      root.style.setProperty('--beat-intensity', `${intensity}px`)
    }

    updateBeatIntensity()
    const timer = window.setInterval(updateBeatIntensity, 1000 / 15)
    return () => window.clearInterval(timer)
  }, [settings.skin])

  useEffect(() => {
    const handleMidiStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ connected: boolean }>).detail
      setMidiConnected(detail.connected)
      setMidiStatus(detail.connected ? 'Controller MIDI connesso' : 'MIDI non connesso')
    }
    document.addEventListener('midi-connection-change', handleMidiStatus)
    return () => document.removeEventListener('midi-connection-change', handleMidiStatus)
  }, [])

  useEffect(() => () => {
    if (automixTimer.current !== null) window.clearInterval(automixTimer.current)
  }, [])

  const handleConsent = useCallback(async () => {
    setConsentError(null)
    try {
      await audioEngine.resume()
      window.localStorage.setItem(CONSENT_KEY, 'accepted')
      setPhase('console')
    } catch (err) {
      console.error('Unable to initialize audio or save privacy consent', err)
      setConsentError('AudioContext o memoria locale non disponibili. Verifica le impostazioni del browser e riprova.')
    }
  }, [])

  const handleTrackLoaded = useCallback((deck: DeckId, track: TrackInfo) => {
    setTracks((current) => ({ ...current, [deck]: track }))
    setPlayheads((current) => ({ ...current, [deck]: 0 }))
    setError(null)
    if (settings.resetOnLoad) {
      for (const band of ['low', 'mid', 'high'] as const) audioEngine.setEQ(deck, band, 0)
      audioEngine.setPitch(deck, 1)
      if (settings.resetNeuralMix) {
        for (const fx of ['ECHO', 'REVERB', 'FLANGER', 'STEM'] as const) audioEngine.setFX(deck, fx, false)
      }
    }
    if (settings.startOnLoad) {
      void audioEngine.play(deck).catch((playError) => {
        console.error(`Unable to autoplay Deck ${deck}`, playError)
        setError(`Impossibile avviare Deck ${deck} dopo il caricamento.`)
      })
    }
  }, [settings.resetNeuralMix, settings.resetOnLoad, settings.startOnLoad])

  const handleVideoTrackChange = useCallback((deck: DeckId, track: TrackInfo | null) => {
    setTracks((current) => ({ ...current, [deck]: track }))
    if (!track) setPlayheads((current) => ({ ...current, [deck]: 0 }))
  }, [])

  const handleTrackAnalyzed = useCallback((deck: DeckId, track: TrackInfo) => {
    setTracks((current) => current[deck]?.file === track.file
      ? { ...current, [deck]: track }
      : current)
  }, [])

  const handleTrackLoadError = useCallback((deck: DeckId) => {
    setError(`Impossibile caricare il file audio su Deck ${deck}.`)
  }, [])

  const toggleStarterFX = (deck: DeckId, fx: FXType) => {
    const enabled = !starterFX[deck][fx]
    audioEngine.setFX(deck, fx, enabled)
    setStarterFX((current) => ({ ...current, [deck]: { ...current[deck], [fx]: enabled } }))
  }

  const toggleRecording = async () => {
    setError(null)
    if (recording) {
      try {
        const blob = await audioEngine.stopRecording()
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `dj-ncay-set-${new Date().toISOString().replace(/:/g, '-')}.webm`
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setRecording(false)
        recordingStartedAt.current = null
        setRecordSeconds(0)
      } catch (err) {
        console.error('Unable to stop and download recording', err)
        setError('Registrazione non disponibile. Riprova dopo aver attivato il motore audio.')
      }
      return
    }
    try {
      await audioEngine.resume()
      await audioEngine.startRecording()
      recordingStartedAt.current = Date.now()
      setRecordSeconds(0)
      setRecording(true)
    } catch (err) {
      console.error('Unable to start recording', err)
      setError('Impossibile avviare la registrazione in questo browser.')
    }
  }

  const toggleMidi = async () => {
    setError(null)
    if (!('requestMIDIAccess' in navigator)) {
      setMidiStatus('Web MIDI non supportato da questo browser')
      setMidiConnected(false)
      return
    }
    try {
      const { midiController } = await import('./audio/MidiController')
      const connected = midiController.getConnected()
      setMidiConnected(connected)
      setMidiStatus(connected ? 'Controller MIDI connesso' : 'Ricerca controller MIDI…')
    } catch (err) {
      console.error('Unable to initialize Web MIDI', err)
      setMidiStatus('Accesso MIDI non disponibile')
    }
  }

  const startAutomix = async () => {
    if (automixTimer.current !== null) {
      window.clearInterval(automixTimer.current)
      automixTimer.current = null
      setAutomixActive(false)
      return
    }
    if (!engineState?.deckA.hasBuffer || !engineState.deckB.hasBuffer) {
      setError('Carica una traccia su entrambi i deck per avviare Automix.')
      return
    }
    try {
      if (!engineState.deckB.isPlaying) await audioEngine.play('B')
      if (settings.adjustTempo) audioEngine.setSync('B', true)
      const start = audioEngine.getCrossfader()
      const startedAt = Date.now()
      setAutomixActive(true)
      automixTimer.current = window.setInterval(() => {
        const progress = Math.min(1, (Date.now() - startedAt) / (settings.transitionDuration * 1000))
        audioEngine.setCrossfader(start + (1 - start) * progress)
        if (progress >= 1 && automixTimer.current !== null) {
          window.clearInterval(automixTimer.current)
          automixTimer.current = null
          setAutomixActive(false)
        }
      }, 100)
    } catch (err) {
      console.error('Unable to start Automix', err)
      setError('Impossibile avviare Automix. Verifica che il motore audio sia attivo.')
    }
  }

  const getAIMixPlaylist = (): File[] => {
    if (aiPlaylistRef.current.length > 0) return aiPlaylistRef.current
    return Object.values(tracksRef.current)
      .filter((track): track is TrackInfo => track !== null)
      .map((track) => track.file)
  }

  const performAIMixTransition = async () => {
    if (aiMixRunningRef.current) return
    aiMixRunningRef.current = true
    try {
      const state = engineStateRef.current
      const playlist = getAIMixPlaylist()
      if (playlist.length === 0) throw new Error('Playlist vuota')
      const activeDeck: DeckId = state?.deckA.isPlaying ? 'A' : state?.deckB.isPlaying ? 'B' : 'A'
      const standbyDeck: DeckId = activeDeck === 'A' ? 'B' : 'A'
      const nextIndex = (aiPlaylistIndexRef.current + 1) % playlist.length
      aiPlaylistIndexRef.current = nextIndex
      const nextFile = playlist[nextIndex]
      const standbyRef = deckRef(standbyDeck).current
      if (!standbyRef) throw new Error(`Deck ${standbyDeck} is not available`)
      await standbyRef.loadFile(nextFile)
      const activeBpm = state?.[`deck${activeDeck}` as 'deckA' | 'deckB']?.bpm ?? tracksRef.current[activeDeck]?.bpm ?? 128
      audioEngine.setDeckBpm(standbyDeck, activeBpm)
      audioEngine.setSync(standbyDeck, true)
      audioEngine.setCrossfaderCurve('constant-power')
      audioEngine.setEQ(activeDeck, 'low', 0)
      audioEngine.setEQ(standbyDeck, 'low', -8)
      audioEngine.setChannelVolume(standbyDeck, 0.92)
      await audioEngine.play(standbyDeck)
      const from = activeDeck === 'A' ? 0 : 1
      const to = standbyDeck === 'A' ? 0 : 1
      const durationMs = 8000
      const startedAt = Date.now()
      await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => {
          const progress = Math.min(1, (Date.now() - startedAt) / durationMs)
          audioEngine.setCrossfader(from + (to - from) * progress)
          audioEngine.setEQ(activeDeck, 'low', -12 * progress)
          audioEngine.setEQ(standbyDeck, 'low', -8 + 8 * progress)
          audioEngine.setFilterPosition(activeDeck, 0.5 - 0.5 * progress)
          audioEngine.setFilterPosition(standbyDeck, 0.5 + 0.5 * progress)
          if (progress >= 1) {
            window.clearInterval(timer)
            audioEngine.pause(activeDeck)
            audioEngine.setEQ(activeDeck, 'low', 0)
            audioEngine.setFilterPosition(activeDeck, 0.5)
            audioEngine.setChannelVolume(standbyDeck, 1)
            resolve()
          }
        }, 50)
      })
    } finally {
      aiMixRunningRef.current = false
    }
  }

  const waitForAIMixTrigger = async () => {
    while (aiMixActiveRef.current) {
      await new Promise((resolve) => window.setTimeout(resolve, 1000))
      const state = engineStateRef.current
      if (!state) continue
      const activeDeck: DeckId = state.deckA.isPlaying ? 'A' : state.deckB.isPlaying ? 'B' : 'A'
      const active = state[`deck${activeDeck}` as 'deckA' | 'deckB']
      if (!active.hasBuffer) continue
      if (active.duration - active.playhead <= 15) return
    }
  }

  const runAIMixLoop = async () => {
    if (aiMixActiveRef.current) return
    aiMixActiveRef.current = true
    setAiMixActive(true)
    try {
      while (aiMixActiveRef.current) {
        await performAIMixTransition()
        if (!aiMixActiveRef.current) break
        await waitForAIMixTrigger()
      }
    } catch (err) {
      console.error('Unable to run AI MIX Live', err)
      setError('AI MIX Live si Ã¨ interrotto. Verifica i file e i deck, poi riprova.')
    } finally {
      aiMixActiveRef.current = false
      setAiMixActive(false)
    }
  }

  const handleAIMixLive = () => {
    if (aiMixActiveRef.current) {
      aiMixActiveRef.current = false
      setAiMixActive(false)
      return
    }
    void runAIMixLoop()
  }

  const startLibraryQueue = async (files: File[]) => {
    setLibraryOpen(false)
    if (!files.length) return
    if (automixTimer.current !== null) {
      window.clearInterval(automixTimer.current)
      automixTimer.current = null
    }
    setAutomixActive(true)
    try {
      let currentDeck: DeckId = 'A'
      const firstRef = deckARef.current
      if (!firstRef) throw new Error('Deck A is not available')
      const firstTrack = await firstRef.loadFile(files[0])
      const analyzeForMix = async (file: File) => {
        try {
          return await audioEngine.analyzeTrack(file)
        } catch (analysisError) {
          console.warn(`Auto-Mix will use estimated tempo for ${file.name}`, analysisError)
          return { bpm: null, key: null }
        }
      }
      const firstAnalysis = await analyzeForMix(files[0])
      let mixBpm = firstAnalysis.bpm ?? firstTrack.bpm
      if (firstAnalysis.bpm !== null) audioEngine.setDeckBpm('A', mixBpm)
      audioEngine.setEQ('A', 'low', 0)
      audioEngine.setChannelVolume('A', 1)
      audioEngine.setCrossfader(0)
      await audioEngine.play('A')

      for (const file of files.slice(1)) {
        const nextDeck: DeckId = currentDeck === 'A' ? 'B' : 'A'
        const nextRef = nextDeck === 'A' ? deckARef.current : deckBRef.current
        if (!nextRef) throw new Error(`Deck ${nextDeck} is not available`)
        await nextRef.loadFile(file)
        const analysis = await analyzeForMix(file)
        if (analysis.bpm !== null) audioEngine.applyTrackAnalysis(nextDeck, analysis.bpm)
        audioEngine.setDeckBpm(nextDeck, mixBpm)
        audioEngine.setSync(nextDeck, true)
        const from = currentDeck === 'A' ? 0 : 1
        const to = nextDeck === 'A' ? 0 : 1
        audioEngine.setCrossfader(from)
        audioEngine.setEQ(currentDeck, 'low', 0)
        audioEngine.setEQ(nextDeck, 'low', -8)
        audioEngine.setChannelVolume(nextDeck, 0.92)
        await audioEngine.play(nextDeck)
        const startedAt = Date.now()
        await new Promise<void>((resolve) => {
          const timer = window.setInterval(() => {
            const progress = Math.min(1, (Date.now() - startedAt) / (settings.transitionDuration * 1000))
            audioEngine.setCrossfader(from + (to - from) * progress)
            audioEngine.setEQ(currentDeck, 'low', -12 * progress)
            audioEngine.setEQ(nextDeck, 'low', -8 + 8 * progress)
            if (progress >= 1) {
              window.clearInterval(timer)
              resolve()
            }
          }, 50)
        })
        audioEngine.pause(currentDeck)
        audioEngine.setEQ(currentDeck, 'low', 0)
        audioEngine.setChannelVolume(nextDeck, 1)
        currentDeck = nextDeck
      }
    } catch (queueError) {
      console.error('Unable to play the library queue', queueError)
      setError('La coda Automix Ã¨ stata interrotta. Verifica i file audio e riprova.')
    } finally {
      setAutomixActive(false)
    }
  }

  const deckState = (deck: DeckId) => engineState?.[`deck${deck}` as 'deckA' | 'deckB' | 'deckC' | 'deckD']

  const showConsoleOnly = () => {
    const current = modalModesRef.current
    const nextSynth = current.synth === 'closed' ? 'closed' : 'background'
    const nextKaraoke = current.karaoke === 'closed' ? 'closed' : 'background'
    modalModesRef.current = { synth: nextSynth, karaoke: nextKaraoke, deck: true }
    setSynthMode(nextSynth)
    setKaraokeMode(nextKaraoke)
    setDeckVisible(true)
  }

  const applyModalMode = (which: 'synth' | 'karaoke', mode: ModalMode) => {
    const current = modalModesRef.current
    const other = which === 'synth' ? current.karaoke : current.synth
    let nextSynth = current.synth
    let nextKaraoke = current.karaoke
    let nextDeck = current.deck
    if (mode === 'fullscreen') {
      if (other === 'split') {
        if (which === 'synth') nextKaraoke = 'background'
        else nextSynth = 'background'
      }
      nextDeck = false
    } else if (mode === 'split') {
      if (other === 'fullscreen') {
        if (which === 'synth') nextKaraoke = 'background'
        else nextSynth = 'background'
      }
      nextDeck = true
    } else if (mode === 'background') {
      if (other !== 'fullscreen') nextDeck = true
    } else {
      if (other !== 'fullscreen') nextDeck = true
    }
    if (which === 'synth') nextSynth = mode
    else nextKaraoke = mode
    modalModesRef.current = { synth: nextSynth, karaoke: nextKaraoke, deck: nextDeck }
    setSynthMode(nextSynth)
    setKaraokeMode(nextKaraoke)
    setDeckVisible(nextDeck)
  }

  const openPiano = () => {
    const current = modalModesRef.current
    if (current.synth === 'split' || current.synth === 'fullscreen') return
    applyModalMode('synth', 'split')
  }

  const openKaraoke = () => {
    const current = modalModesRef.current
    if (current.karaoke === 'split' || current.karaoke === 'fullscreen') return
    applyModalMode('karaoke', 'split')
  }

  const stopPiano = () => applyModalMode('synth', 'closed')
  const stopKaraoke = () => applyModalMode('karaoke', 'closed')

  interface SlotRect { left: string; top: string; width: string; height: string }
  const slotStyle = (slot: SlotRect): CSSProperties => ({
    position: 'absolute',
    left: slot.left,
    top: slot.top,
    width: slot.width,
    height: slot.height,
  })

  const viewportLayout = useMemo(() => {
    const synthActive = synthMode === 'split' || synthMode === 'fullscreen'
    const karaokeActive = karaokeMode === 'split' || karaokeMode === 'fullscreen'
    const synthFull = synthMode === 'fullscreen'
    const karaokeFull = karaokeMode === 'fullscreen'

    if (synthFull) {
      return { kind: 'full' as const, target: 'synth' as const }
    }
    if (karaokeFull) {
      return { kind: 'full' as const, target: 'karaoke' as const }
    }

    const consoleSlot: SlotRect = { left: '0', top: '0', width: '100%', height: '100%' }
    let karaokeSlot: SlotRect | null = null
    let synthSlot: SlotRect | null = null

    if (deckVisible && synthActive && karaokeActive) {
      consoleSlot.width = '50%'
      consoleSlot.height = '100%'
      karaokeSlot = { left: '50%', top: '0', width: '50%', height: '50%' }
      synthSlot = { left: '50%', top: '50%', width: '50%', height: '50%' }
    } else if (deckVisible && karaokeActive) {
      consoleSlot.width = '50%'
      consoleSlot.height = '100%'
      karaokeSlot = { left: '50%', top: '0', width: '50%', height: '100%' }
    } else if (deckVisible && synthActive) {
      consoleSlot.width = '50%'
      consoleSlot.height = '100%'
      synthSlot = { left: '50%', top: '0', width: '50%', height: '100%' }
    } else if (!deckVisible && synthActive && karaokeActive) {
      karaokeSlot = { left: '0', top: '0', width: '50%', height: '100%' }
      synthSlot = { left: '50%', top: '0', width: '50%', height: '100%' }
    } else if (!deckVisible && karaokeActive) {
      karaokeSlot = { left: '0', top: '0', width: '100%', height: '100%' }
    } else if (!deckVisible && synthActive) {
      synthSlot = { left: '0', top: '0', width: '100%', height: '100%' }
    }

    return { kind: 'split' as const, consoleSlot, karaokeSlot, synthSlot }
  }, [synthMode, karaokeMode, deckVisible])

  const variant = layout === 'STARTER' ? 'starter' : 'classic'

  const isSplitConsole = viewportLayout.kind === 'split' && Boolean(viewportLayout.consoleSlot)
  useEffect(() => {
    const element = consoleSlotRef.current
    if (!element) return
    const update = () => setConsoleSlotSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [isSplitConsole])

  const consoleScale = Math.max(0.01, consoleSlotSize.width / 1440)

  useEffect(() => {
    const element = karaokeSlotRef.current
    if (!element) return
    const update = () => setKaraokeSlotSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [viewportLayout.kind === 'split' && Boolean(viewportLayout.karaokeSlot)])

  useEffect(() => {
    const element = synthSlotRef.current
    if (!element) return
    const update = () => setSynthSlotSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [viewportLayout.kind === 'split' && Boolean(viewportLayout.synthSlot)])

  const karaokeScale = Math.max(0.01, karaokeSlotSize.width / 1440)
  const synthScale = Math.max(0.01, synthSlotSize.width / 1440)

  return (
    <main
      ref={viewportRef}
      className={`app-shell ${settings.skin === 'light' ? 'app-light' : 'app-dark'} w-screen h-[100dvh] overflow-hidden relative`}
      data-theme={settings.skin === 'light' ? 'light' : 'dark'}
      data-skin={settings.skin}
    >
      {viewportLayout.kind === 'split' && (
        <div ref={consoleSlotRef} style={slotStyle(viewportLayout.consoleSlot)} className="z-10 overflow-hidden min-h-0 w-full h-full flex flex-col">
          <div
            className="split-console-scale"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 1440,
              height: 820,
              marginLeft: 0,
              transform: `scale(${consoleScale})`,
              transformOrigin: 'top left',
            }}
          >
            <div className="split-console-wrap h-full min-h-0 w-full overflow-hidden relative flex flex-col">
              <header ref={headerRef} className="console-toolbar shrink-0 z-10" style={{ overflow: 'visible' }}>
        <div className="deck-load-area">
          <span className="deck-label">DECK A</span>
          <button type="button" style={{ WebkitAppRegion: 'no-drag' } as CSSProperties} className="menu-btn relative z-[100] cursor-pointer pointer-events-auto" aria-label="Apri menu principale" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>MENU ▾</button>
          <span className="track-name">{tracks.A?.name || ''}</span>
          <div className="console-modal-badges" aria-live="polite">
            {synthMode === 'background' && <button type="button" className="console-modal-badge badge-synth" onClick={openPiano}>● TASTIERA ON</button>}
            {karaokeMode === 'background' && <button type="button" className="console-modal-badge badge-karaoke" onClick={openKaraoke}>● KARAOKE ON</button>}
          </div>
        </div>

        <div className="toolbar-center">
          <button type="button" className="menu-orb" aria-label="Apri menu principale" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <CircleDot size={22} />
          </button>
          <button type="button" style={{ WebkitAppRegion: 'no-drag' } as CSSProperties} className="toolbar-brand cursor-pointer relative z-[100] pointer-events-auto" aria-label="Apri menu principale" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            dj.ncay <span className="ml-1 text-xs select-none">▾</span>
          </button>
        </div>
        <div className="toolbar-right flex flex-wrap items-center justify-end gap-1.5 justify-self-end">
          <button type="button" className={`display-mode-toggle compact-toggle ${deckStyle === 'vinile' ? 'active' : ''}`}
                  onClick={() => setDeckStyle((s) => (s === 'vinile' ? 'moderno' : 'vinile'))}
                  title="Toggle VINILE / MODERNO" aria-pressed={deckStyle === 'vinile'}>
            <span>VINILE | MODERNO</span>
          </button>
          <div className="flex items-center gap-1" role="group" aria-label="Modalità layout">
            {(['CLASSIC', 'STARTER', 'AUTOMIX', '4 DECK'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`deck-chip ${layout === mode ? 'deck-chip-active' : ''}`}
                aria-pressed={layout === mode}
                onClick={() => setLayout(mode)}
              >
                {mode}
              </button>
            ))}
          <button type="button" className="deck-chip" onClick={showConsoleOnly} title="Riporta la Consolle DJ al 100%" aria-label="Solo Consolle">SOLO CONSOLLE</button>
          {synthMode === 'split' && <button type="button" className="console-modal-badge badge-synth" onClick={() => applyModalMode('synth', 'fullscreen')}>🎹 TASTIERA</button>}
          {karaokeMode === 'split' && <button type="button" className="console-modal-badge badge-karaoke" onClick={() => applyModalMode('karaoke', 'fullscreen')}>🎤 KARAOKE</button>}
          </div>
        </div>
          {menuOpen && menuAnchor && createPortal(
              <div className="cascade-menu z-50" style={{ position: 'fixed', left: menuAnchor.x - 121, top: menuAnchor.y, backgroundColor: '#0b0d12', opacity: 1, backdropFilter: 'none', border: '1px solid rgba(255,255,255,0.45)' }} onClick={(e) => e.stopPropagation()}>
              <div className="cascade-title">Modalità Layout</div>
              {['CLASSIC', 'STARTER', 'AUTOMIX', '4 DECK'].map((mode) => (
                <button key={mode} type="button" className={`layout-choice ${layout === mode ? 'selected' : ''}`} onClick={() => { setLayout(mode as LayoutMode); setMenuOpen(false) }}>
                  <span>{mode}</span>
                  <span className="layout-chevron">•</span>
                </button>
              ))}
              <div className="cascade-divider" />
              <div className="cascade-action-row flex items-center gap-2">
                <button type="button" className="cascade-action flex-1" onClick={() => { openKaraoke(); setMenuOpen(false) }}>
                  <Mic2 size={15} /><span>KARAOKE</span>
                </button>
                <button type="button" className="layout-direct-btn" aria-label="Karaoke in affiancata" onClick={(e) => { e.stopPropagation(); applyModalMode('karaoke', 'split'); setMenuOpen(false) }}>AFFIANCA</button>
                <button type="button" className="layout-direct-btn" aria-label="Karaoke schermo intero" onClick={(e) => { e.stopPropagation(); applyModalMode('karaoke', 'fullscreen'); setMenuOpen(false) }}>INTERO</button>
              </div>
              <button type="button" className="cascade-action" onClick={() => { setWirelessOpen(true); setMenuOpen(false) }}>
                <Cast size={15} /><span>WIRELESS / TV</span>
              </button>
              <div className="cascade-action-row flex items-center gap-2">
                <button type="button" className="cascade-action flex-1" onClick={() => { openPiano(); setMenuOpen(false) }}>
                  <Music2 size={15} /><span>PIANO SYNTH</span>
                </button>
                <button type="button" className="layout-direct-btn" aria-label="Piano synth in affiancata" onClick={(e) => { e.stopPropagation(); applyModalMode('synth', 'split') }}>AFFIANCA</button>
                <button type="button" className="layout-direct-btn" aria-label="Piano synth schermo intero" onClick={(e) => { e.stopPropagation(); applyModalMode('synth', 'fullscreen') }}>INTERO</button>
              </div>
              <button type="button" className="cascade-action" onClick={() => { setAiProducerOpen(true); setMenuOpen(false) }}>
                <Sparkles size={15} /><span>AI STUDIO</span>
              </button>
              <div className="cascade-divider" />
              {recording ? (
                <button type="button" className="cascade-action recording" onClick={() => void toggleRecording()}>
                  <Square size={15} fill="currentColor" />
                  <span>{formatTime(recordSeconds)} REC</span>
                </button>
              ) : (
                <button type="button" className="cascade-action" onClick={() => void toggleRecording()}>
                  <Mic size={15} />
                  <span>REC</span>
                </button>
              )}
              <button type="button" className="cascade-action" onClick={() => { setSettingsOpen(true); setMenuOpen(false) }}>
                <Settings size={15} /><span>Impostazioni</span>
              </button>
              <button type="button" className={`cascade-action ${midiConnected ? 'midi-on' : ''}`} onClick={() => void toggleMidi()}>
                <Usb size={15} /><span>MIDI</span><small>{midiConnected ? 'ON' : ''}</small>
              </button>
              <div className="cascade-divider" />
              <div className="cascade-title">Skin / Temi</div>
              <div className="cascade-skin-list">
                {SKINS.map((skin) => (
                  <button
                    key={skin.id}
                    type="button"
                    className={`cascade-action ${settings.skin === skin.id ? 'skin-selected' : ''}`}
                    aria-pressed={settings.skin === skin.id}
                    onClick={() => {
                      setSettings((current) => ({ ...current, skin: skin.id }))
                      setMenuOpen(false)
                    }}
                  >
                    <span className="skin-swatch" style={{ backgroundImage: `linear-gradient(90deg, ${skin.colors.replace(' · ', ', ')})` }} />
                    <span>{skin.label}</span>
                  </button>
                ))}
              </div>
              <div className="cascade-footnote">{midiStatus}</div>
            </div>,
            document.body
          )}
        </header>

      {layout === '4 DECK' ? (
        <div className="four-deck-console">
          <div className="four-deck-side">
            {(['A', 'C'] as const).map((deck) => (
              <Deck
                key={deck}
                ref={deckRef(deck)}
                deck={deck}
                compact
                fourDeck
                trackInfo={tracks[deck]}
                playhead={playheads[deck]}
                platterProtection={settings.platterProtection}
                deckStyle={deckStyle}
                onTrackLoaded={handleTrackLoaded}
                onTrackAnalyzed={handleTrackAnalyzed}
                onTrackLoadError={handleTrackLoadError}
              />
            ))}
          </div>
          <Mixer
            className="four-deck-mixer"
            fourDeck
            onAIMixLive={handleAIMixLive}
            tracks={tracks}
            libraryTracks={libraryTracks}
            libraryFiles={libraryFiles}
            onLoadLibraryTrack={async (file, deck) => {
              const target = deckRef(deck).current
              if (!target) throw new Error(`Deck ${deck} is not available`)
              await target.loadFile(file)
            }}
            onOpenLibrary={() => setLibraryOpen(true)}
            vuLevels={vuLevels}
            playing={{
              A: Boolean(deckState('A')?.isPlaying),
              B: Boolean(deckState('B')?.isPlaying),
              C: Boolean(deckState('C')?.isPlaying),
              D: Boolean(deckState('D')?.isPlaying),
            }}
          />
          <div className="four-deck-side">
            {(['B', 'D'] as const).map((deck) => (
              <Deck
                key={deck}
                ref={deckRef(deck)}
                deck={deck}
                compact
                fourDeck
                trackInfo={tracks[deck]}
                playhead={playheads[deck]}
                platterProtection={settings.platterProtection}
                deckStyle={deckStyle}
                onTrackLoaded={handleTrackLoaded}
                onTrackAnalyzed={handleTrackAnalyzed}
                onTrackLoadError={handleTrackLoadError}
              />
            ))}
          </div>
        </div>
      ) : layout === 'STARTER' ? (
        <div className={`starter-console ${starterPanel ? 'starter-panel-open' : ''} justify-center gap-3 w-full max-w-full min-w-0 overflow-hidden`} style={{ gridTemplateColumns: starterPanel ? '42px minmax(0, 500px) 285px minmax(0, 500px) 42px' : '42px minmax(0, 500px) 60px minmax(0, 500px) 42px', gap: '12px', justifyContent: 'center' }}>
          <label className="starter-pitch-rail starter-pitch-a">
            <span>PITCH A</span>
            <input
              aria-label="Pitch Deck A"
              type="range"
              min="0.84"
              max="1.16"
              step="any"
              value={Math.max(0.84, Math.min(1.16, deckState('A')?.pitch ?? 1))}
              onChange={(event) => audioEngine.setPitch('A', Number(event.target.value))}
            />
          </label>
          <Deck ref={deckARef} deck="A" variant="starter" className="w-full max-w-[500px] min-w-0" trackInfo={tracks.A} playhead={playheads.A} platterProtection={settings.platterProtection} deckStyle={deckStyle} onTrackLoaded={handleTrackLoaded} onTrackAnalyzed={handleTrackAnalyzed} onTrackLoadError={handleTrackLoadError} />
          <div className={`starter-center-column ${starterPanel ? 'w-[285px]' : 'w-[60px]'} shrink-0 flex flex-col items-center justify-center h-full min-h-0 min-w-0`} style={{ gridColumn: '3', gridRow: '1' }}>
            {!starterPanel ? (
              <div className="starter-center-controls flex w-full flex-col items-center justify-center gap-6" style={{ flexDirection: 'column', width: '100%' }}>
                <button type="button" className={`${starterPanel === 'FX' ? 'active' : ''} w-full whitespace-nowrap px-1`} aria-pressed={starterPanel === 'FX'} onClick={() => setStarterPanel((current) => current === 'FX' ? null : 'FX')}>FX</button>
                <button type="button" className={`${starterPanel === 'MIXER' ? 'active' : ''} w-full whitespace-nowrap px-1`} aria-pressed={starterPanel === 'MIXER'} onClick={() => setStarterPanel((current) => current === 'MIXER' ? null : 'MIXER')}>MIXER</button>
              </div>
            ) : (
              <div className="starter-center-panel w-full shrink-0 flex flex-col h-full min-h-0">
                <div className="starter-center-controls w-full flex items-center justify-between gap-1.5 mb-2">
                  <button type="button" className="starter-panel-close" aria-label="Chiudi pannello centrale" onClick={() => setStarterPanel(null)}><X size={15} /></button>
                  <button type="button" className={starterPanel === 'FX' ? 'active' : ''} aria-pressed={starterPanel === 'FX'} onClick={() => setStarterPanel((current) => current === 'FX' ? null : 'FX')}>FX</button>
                  <button type="button" className={starterPanel === 'MIXER' ? 'active' : ''} aria-pressed={starterPanel === 'MIXER'} onClick={() => setStarterPanel((current) => current === 'MIXER' ? null : 'MIXER')}>MIXER</button>
                </div>
                <div className="starter-center-panel-body flex-1 min-h-0 w-full overflow-auto no-scrollbar">
              {starterPanel === 'FX' && (
                <section className="starter-fx-panel" aria-label="Effetti deck">
                  {(['A', 'B'] as const).map((deck) => (
                    <div className="starter-fx-deck" key={deck}>
                      <strong>DECK {deck}</strong>
                      {(['ECHO', 'REVERB', 'FLANGER', 'STEM'] as const).map((fx) => (
                        <button type="button" key={fx} aria-pressed={starterFX[deck][fx]} className={starterFX[deck][fx] ? 'active' : ''} onClick={() => toggleStarterFX(deck, fx)}>{fx}</button>
                      ))}
                    </div>
                  ))}
                </section>
              )}
              {starterPanel === 'MIXER' && (
                <div className="starter-mixer-panel">
                  <Mixer
                    className="starter-overlay-mixer"
                    hideCrossfader
                    onAIMixLive={handleAIMixLive}
                    tracks={tracks}
                    libraryTracks={libraryTracks}
                    libraryFiles={libraryFiles}
                    onLoadLibraryTrack={async (file, deck) => {
                      const target = deckRef(deck).current
                      if (!target) throw new Error(`Deck ${deck} is not available`)
                      await target.loadFile(file)
                    }}
                    onOpenLibrary={() => setLibraryOpen(true)}
                    vuLevels={vuLevels}
                    playing={{ A: Boolean(deckState('A')?.isPlaying), B: Boolean(deckState('B')?.isPlaying) }}
                  />
                </div>
                )}
              </div>
            </div>
          )}
          </div>
          <Deck ref={deckBRef} deck="B" variant="starter" className="w-full max-w-[500px] min-w-0" trackInfo={tracks.B} playhead={playheads.B} platterProtection={settings.platterProtection} deckStyle={deckStyle} onTrackLoaded={handleTrackLoaded} onTrackAnalyzed={handleTrackAnalyzed} onTrackLoadError={handleTrackLoadError} />
          <label className="starter-pitch-rail starter-pitch-b" style={{ gridColumn: '5', gridRow: '1' }}>
            <span>PITCH B</span>
            <input
              aria-label="Pitch Deck B"
              type="range"
              min="0.84"
              max="1.16"
              step="any"
              value={Math.max(0.84, Math.min(1.16, deckState('B')?.pitch ?? 1))}
              onChange={(event) => audioEngine.setPitch('B', Number(event.target.value))}
            />
          </label>
          <div className="starter-transport starter-transport-a">
            <button type="button" className="relative z-20" aria-label={deckState('A')?.isPlaying ? 'Pausa Deck A' : 'Play Deck A'} disabled={!tracks.A} onClick={() => { void audioEngine.togglePlay('A').catch((playError) => setError(String(playError))) }}>
              {deckState('A')?.isPlaying ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
            </button>
          </div>
          <div className="starter-crossfader">
            <span>A</span>
            <input
              aria-label="Crossfader"
              type="range"
              min="0"
              max="1"
              step="any"
              value={engineState?.master.crossfader ?? 0.5}
              onChange={(event) => audioEngine.setCrossfader(Number(event.target.value))}
            />
            <span>B</span>
          </div>
          <div className="starter-transport starter-transport-b">
            <button type="button" className="relative z-20" aria-label={deckState('B')?.isPlaying ? 'Pausa Deck B' : 'Play Deck B'} disabled={!tracks.B} onClick={() => { void audioEngine.togglePlay('B').catch((playError) => setError(String(playError))) }}>
              {deckState('B')?.isPlaying ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
            </button>
          </div>
        </div>
      ) : (
        <div className={`console-main layout-${layout.toLowerCase()} flex-1 min-h-0 h-full overflow-hidden`}>
          <Deck ref={deckARef} deck="A" variant={variant} trackInfo={tracks.A} playhead={playheads.A} platterProtection={settings.platterProtection} deckStyle={deckStyle} onTrackLoaded={handleTrackLoaded} onTrackAnalyzed={handleTrackAnalyzed} onTrackLoadError={handleTrackLoadError} />
          <Mixer
            automix={layout === 'AUTOMIX'}
            automixActive={automixActive}
            onAIMixLive={handleAIMixLive}
            tracks={tracks}
            libraryTracks={libraryTracks}
            libraryFiles={libraryFiles}
            onLoadLibraryTrack={async (file, deck) => {
              const target = deckRef(deck).current
              if (!target) throw new Error(`Deck ${deck} is not available`)
              await target.loadFile(file)
            }}
            onOpenLibrary={() => setLibraryOpen(true)}
            vuLevels={vuLevels}
            playing={{ A: Boolean(deckState('A')?.isPlaying), B: Boolean(deckState('B')?.isPlaying) }}
          />
          <Deck ref={deckBRef} deck="B" variant={variant} trackInfo={tracks.B} playhead={playheads.B} platterProtection={settings.platterProtection} deckStyle={deckStyle} onTrackLoaded={handleTrackLoaded} onTrackAnalyzed={handleTrackAnalyzed} onTrackLoadError={handleTrackLoadError} />
        </div>
      )}

      <footer className="console-front-bar" aria-label="Barra frontale hardware">
        <span className="console-front-grille grille-left" aria-hidden="true" />
        <span className="console-front-brand">dj.ncay</span>
        <span className="console-front-grille grille-right" aria-hidden="true" />
      </footer>

      {error && (
        <div className="console-error" role="alert">
          <span>{error}</span>
          <button type="button" aria-label="Chiudi avviso" onClick={() => setError(null)}><X size={14} /></button>
        </div>
      )}
      </div>
      </div>
    </div>
  )}

      {viewportLayout.kind === 'full' && viewportLayout.target === 'synth' && (
        <div className="absolute inset-0 z-40">
          <PianoSynthModal
            mode={synthMode}
            onModeChange={(mode) => applyModalMode('synth', mode)}
            onClose={stopPiano}
            bpm={120}
            activeKey={null}
            syncDeck="A"
            syncPlayhead={0}
            guidedPitchClasses={[]}
            onSendToDeck={async (deck, file) => { const target = deckRef(deck).current; if (!target) throw new Error(`Deck ${deck} non disponibile`); await target.loadFile(file) }}
          />
        </div>
      )}
      {viewportLayout.kind === 'full' && viewportLayout.target === 'karaoke' && (
        <div className="absolute inset-0 z-40">
          <KaraokeModal
            mode={karaokeMode}
            onModeChange={(mode) => applyModalMode('karaoke', mode)}
            onClose={stopKaraoke}
            tracks={tracks}
            playheads={playheads}
            onVideoTrackChange={handleVideoTrackChange}
          />
        </div>
      )}

      {viewportLayout.kind === 'split' && viewportLayout.karaokeSlot && (
        <div ref={karaokeSlotRef} style={slotStyle(viewportLayout.karaokeSlot)} className="z-40 overflow-hidden border-l border-zinc-800">
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: '100%', transform: `scale(${karaokeScale})`, transformOrigin: 'top left' }}>
            <KaraokeModal
              mode={karaokeMode}
              onModeChange={(mode) => applyModalMode('karaoke', mode)}
              onClose={stopKaraoke}
              tracks={tracks}
              playheads={playheads}
              onVideoTrackChange={handleVideoTrackChange}
            />
          </div>
        </div>
      )}
      {viewportLayout.kind === 'split' && viewportLayout.synthSlot && (
        <div ref={synthSlotRef} style={slotStyle(viewportLayout.synthSlot)} className="z-40 overflow-hidden border-l border-zinc-800">
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: '100%', transform: `scale(${synthScale})`, transformOrigin: 'top left' }}>
            <PianoSynthModal
              mode={synthMode}
              onModeChange={(mode) => applyModalMode('synth', mode)}
              onClose={stopPiano}
              bpm={120}
              activeKey={null}
              syncDeck="A"
              syncPlayhead={0}
              guidedPitchClasses={[]}
              onSendToDeck={async (deck, file) => { const target = deckRef(deck).current; if (!target) throw new Error(`Deck ${deck} non disponibile`); await target.loadFile(file) }}
          />
          </div>
        </div>
      )}

      {karaokeMode === 'background' && (
        <div style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden="true">
          <KaraokeModal mode="background" onModeChange={(mode) => applyModalMode('karaoke', mode)} onClose={stopKaraoke} tracks={tracks} playheads={playheads} onVideoTrackChange={handleVideoTrackChange} />
        </div>
      )}
      {synthMode === 'background' && (
        <div style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden="true">
          <PianoSynthModal mode="background" onModeChange={(mode) => applyModalMode('synth', mode)} onClose={stopPiano} bpm={120} activeKey={null} syncDeck="A" syncPlayhead={0} guidedPitchClasses={[]} onSendToDeck={async (deck, file) => { const target = deckRef(deck).current; if (!target) throw new Error(`Deck ${deck} non disponibile`); await target.loadFile(file) }} />
        </div>
      )}

  {settingsOpen && (
        <SettingsModal
          settings={settings}
          masterVolume={engineState?.master.volume ?? settings.masterVolume}
          midiStatus={midiStatus}
          onChange={setSettings}
          onMasterVolume={(volume) => {
            audioEngine.setMasterVolume(volume)
            setSettings((current) => ({ ...current, masterVolume: volume }))
          }}
          onScanMidi={() => void toggleMidi()}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      <LibraryModal
        open={libraryOpen}
        onTracksAnalyzed={_handleLibraryAnalyzed}
        onLoad={async (file, deck) => {
          const target = deckRef(deck).current
          if (!target) throw new Error(`Deck ${deck} is not available`)
          await target.loadFile(file)
        }}
        onStartQueue={startLibraryQueue}
        onClose={() => setLibraryOpen(false)}
      />
      <WirelessOutputModal open={wirelessOpen} onClose={() => setWirelessOpen(false)} />
      {aiProducerOpen && (
        <AiProducerModal
          tracks={tracks}
          libraryTracks={libraryTracks}
          activeDeck='A'
          bpm={120}
          activeKey={null}
          playhead={0}
          autoMixActive={automixActive}
          onGuideScale={setGuidedPitchClasses}
          onAutoMix={startLibraryQueue}
          onPlaylistChange={(files) => {
            aiPlaylistRef.current = files
            aiPlaylistIndexRef.current = 0
            aiMixAutoTriggeredRef.current = false
            setLibraryFiles(files)
            setLibraryTracks(files.map((file) => {
              const bpmMatch = file.name.match(/(?:^|[\s._-])(\d{2,3}(?:\.\d+)?)\s*BPM(?:$|[\s._-])/i)
              const keyMatch = file.name.match(/(?:^|[\s._-])(1[0-2]|[1-9])([AB])(?:$|[\s._-])/i)
              return {
                name: file.name,
                bpm: bpmMatch ? Number(bpmMatch[1]) : null,
                key: keyMatch ? `${keyMatch[1]}${keyMatch[2].toUpperCase()}` : null,
              }
            }))
          }}
          onGeneratePattern={async (steps: readonly MathPatternStep[]) => {
            await audioEngine.startSamplerLoop(120, steps, 'A')
          }}
          onClose={() => setAiProducerOpen(false)}
        />
    )}
    </main>
  )
}
export default App
