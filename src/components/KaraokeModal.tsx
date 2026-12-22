import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Mic2, MonitorPlay, Music2, Pause, Play, RotateCcw, Trash2, Upload, Video, Text } from 'lucide-react'
import { audioEngine, type DeckId, type EngineState, type TrackInfo } from '../audio/AudioEngine'
import { MidiKaraokePlayer, parseStandardMidi } from '../audio/MidiKaraokeEngine'
import { STAGE_CHANNEL, openStageDisplay, type StageLyricLine, type StagePayload } from './stageSync'
import type { ModalMode } from './modalModes'

type KaraokeTextSize = 'M' | 'L' | 'XL'
type KaraokeTextColor = 'gold' | 'neon' | 'white'

interface KaraokeModalProps {
  mode: ModalMode
  onModeChange: (mode: ModalMode) => void
  tracks: Record<DeckId, TrackInfo | null>
  playheads: Record<DeckId, number>
  onVideoTrackChange: (deck: DeckId, track: TrackInfo | null) => void
  onClose: () => void
}

const YOUTUBE_ID_REGEX = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#?]*&)?v=|embed\/|v\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/

function extractYouTubeId(url: string): string | null {
  const value = String(url).trim()
  if (!value) return null
  try {
    const parsed = new URL(/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(value) ? value : `https://${value}`)
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '')
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\//, '').split(/[?/]/)[0]
      return id && id.length === 11 ? id : null
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        const id = parsed.searchParams.get('v')
        return id && id.length === 11 ? id : null
      }
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})(?:\/|$)/)
      if (match) return match[1]
    }
  } catch {
    // Fallback di regex sotto
  }
  const match = value.match(YOUTUBE_ID_REGEX)
  return match ? match[1] : null
}

function parseLyrics(text: string, duration: number): StageLyricLine[] {
  const rows = text.split(/\r?\n/).map((row) => row.trim()).filter(Boolean)
  const timed: StageLyricLine[] = []
  const timestampPattern = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g
  for (const row of rows) {
    const timestamps = [...row.matchAll(timestampPattern)]
    const lyric = row.replace(timestampPattern, '').trim()
    if (timestamps.length) {
      for (const stamp of timestamps) {
        const fraction = stamp[3] ?? ''
        const seconds = Number(stamp[2]) + (fraction ? Number(fraction) / (10 ** fraction.length) : 0)
        timed.push({ time: Number(stamp[1]) * 60 + seconds, text: lyric })
      }
    } else if (lyric && !/^\[[a-z]+:/i.test(lyric)) {
      timed.push({ time: 0, text: lyric })
    }
  }
  if (timed.some((line) => line.time > 0)) return timed.filter((line) => line.text).sort((a, b) => a.time - b.time)
  const plain = timed.filter((line) => line.text)
  const lineDuration = duration > 0 ? duration / plain.length : 4
  return plain.map((line, index) => ({ ...line, time: index * lineDuration }))
}

export function KaraokeModal({ mode, onModeChange, tracks, playheads, onVideoTrackChange, onClose }: KaraokeModalProps) {
  const isOpen = mode !== 'closed'
  const partitioned = mode !== 'closed'
  const fullscreen = mode === 'fullscreen'
  const [deck, setDeck] = useState<DeckId>('A')
  const [lyricsText, setLyricsText] = useState('')
  const [vocalReduction, setVocalReduction] = useState(false)
  const [keyShift, setKeyShift] = useState(0)
  const [videoTrack, setVideoTrack] = useState<TrackInfo | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null)
  const [midiFileName, setMidiFileName] = useState<string | null>(null)
  const [midiLyrics, setMidiLyrics] = useState<StageLyricLine[]>([])
  const [midiDuration, setMidiDuration] = useState(0)
  const [midiTime, setMidiTime] = useState(0)
  const [midiPlaying, setMidiPlaying] = useState(false)
  const [melodyMuted, setMelodyMuted] = useState(false)
  const [textSize, setTextSize] = useState<KaraokeTextSize>('L')
  const [textColor, setTextColor] = useState<KaraokeTextColor>('gold')
  const [micEnabled, setMicEnabled] = useState(false)
  const [micReverb, setMicReverb] = useState(0.25)
  const [tvOpen, setTvOpen] = useState(false)
  const [engineState, setEngineState] = useState<EngineState | null>(null)
  const [musicVolume, setMusicVolume] = useState(() => audioEngine.getChannelVolume('A'))
  const [micVolume, setMicVolume] = useState(() => audioEngine.getMicVolume())
  const [error, setError] = useState<string | null>(null)
  const [textEditorOpen, setTextEditorOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const tvWindowRef = useRef<Window | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const youtubeLinkRef = useRef<HTMLInputElement>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const lyricsInputRef = useRef<HTMLInputElement>(null)
  const midiInputRef = useRef<HTMLInputElement>(null)
  const midiPlayerRef = useRef<MidiKaraokePlayer | null>(null)
  const activeTrack = videoTrack ?? tracks[deck]
  const isYoutube = !!youtubeVideoId
  const playhead = playheads[deck]
  const mediaPosition = midiFileName ? midiTime : playhead
  const mediaDuration = midiFileName ? midiDuration : activeTrack?.duration ?? 0
  const lines = useMemo(
    () => midiFileName ? midiLyrics : parseLyrics(lyricsText, mediaDuration),
    [midiFileName, midiLyrics, lyricsText, mediaDuration],
  )
  const currentLine = lines.reduce((active, line, index) => line.time <= mediaPosition ? index : active, -1)
  const deckState = engineState?.[`deck${deck}` as 'deckA' | 'deckB' | 'deckC' | 'deckD']
  const isPlaying = midiFileName ? midiPlaying : Boolean(deckState?.isPlaying)

  const bpm = activeTrack?.bpm && activeTrack.bpm > 0 ? activeTrack.bpm : 120
  const beatDuration = 60 / bpm
  const currentBar = Math.floor(mediaPosition / (4 * beatDuration)) + 1
  const currentBeat = Math.floor(mediaPosition / beatDuration) % 4 + 1
  const trackTitle = midiFileName ? 'MIDI KARAOKE' : activeTrack?.name || 'BRANO NON CARICATO'
  const trackMeta = `DECK ${deck} · ${Math.round(bpm)} BPM · KEY ${keyShift >= 0 ? '+' : ''}${keyShift}${vocalReduction ? ' · VOCAL REMOVER ON' : ''}`
  const visibleIndexes = currentLine >= 0
    ? [currentLine - 2, currentLine - 1, currentLine, currentLine + 1, currentLine + 2].filter((index) => index >= 0 && index < lines.length)
    : []

  useEffect(() => {
    return audioEngine.subscribe(setEngineState)
  }, [])

  const payloadRef = useRef<StagePayload>({ lines: [], currentLine: -1, playing: false })
  payloadRef.current = {
    lines,
    currentLine,
    playing: isPlaying,
    mediaSrc: videoUrl,
    mediaTime: mediaPosition,
    vocalReduction,
    keyShift,
  }

  useEffect(() => {
    if (!isOpen || typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(STAGE_CHANNEL)
    const send = () => channel.postMessage(payloadRef.current)
    channel.onmessage = (event) => {
      if (event.data?.type === 'request') send()
    }
    send()
    const timer = window.setInterval(send, 250)
    return () => {
      window.clearInterval(timer)
      channel.close()
    }
  }, [isOpen])

  useEffect(() => {
    if (!midiPlaying) return
    const timer = window.setInterval(() => {
      const player = midiPlayerRef.current
      if (player) {
        setMidiTime(player.currentTime)
        if (!player.isPlaying) setMidiPlaying(false)
      }
    }, 40)
    return () => window.clearInterval(timer)
  }, [midiPlaying])

  useEffect(() => () => midiPlayerRef.current?.dispose(), [])

  useEffect(() => {
    if (!tvOpen) return
    const timer = window.setInterval(() => {
      if (tvWindowRef.current?.closed) setTvOpen(false)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [tvOpen])

  useEffect(() => {
    return () => {
      tvWindowRef.current?.close()
      void audioEngine.setMicEnabled(false).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const canvas = spectrumCanvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    let frame = 0
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = canvas.clientWidth || canvas.width / dpr
      const height = canvas.clientHeight || canvas.height / dpr
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      const data = audioEngine.getFrequencyData(deck)
      const bars = 64
      const gap = 2
      const barWidth = Math.max(1, (width - gap * (bars - 1)) / bars)
      const now = performance.now()
      for (let index = 0; index < bars; index += 1) {
        const dataIndex = Math.floor(Math.pow(index / bars, 1.7) * Math.max(data ? data.length : 0, 1) * 0.92)
        let value = data ? Number(data[dataIndex] ?? 0) : 0
        if (!data || !isPlaying) value = 8 + Math.sin(now / 260 + index * 0.55) * 7
        const barHeight = Math.max(2, (value / 255) * height * 0.92)
        const x = index * (barWidth + gap)
        const y = height - barHeight
        const gradient = context.createLinearGradient(0, height, 0, y)
        const primary = textColor === 'gold' ? '#ffd166' : textColor === 'neon' ? '#54f7ff' : '#ffffff'
        gradient.addColorStop(0, primary)
        gradient.addColorStop(0.55, 'rgba(10, 132, 255, .85)')
        gradient.addColorStop(1, 'rgba(10, 132, 255, .08)')
        context.fillStyle = gradient
        context.globalAlpha = 0.9
        context.fillRect(x, y, barWidth, barHeight)
      }
      context.globalAlpha = 1
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [isOpen, deck, isPlaying, textColor])

  const backdropStyle: CSSProperties = partitioned
    ? {
        position: 'relative',
        width: '100%',
        height: '100%',
        zIndex: 1,
        padding: 0,
        background: 'transparent',
        backdropFilter: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'stretch',
        overflow: 'hidden',
      }
    : {}

  const sectionStyle: CSSProperties = {
    width: '100%',
    height: '100%',
    position: 'relative',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    ...(partitioned
      ? { padding: 0, border: 0, borderRadius: 0, boxShadow: 'none', margin: 0 }
      : {}),
  }

  if (!isOpen) return null

  const toggleVocalReduction = () => {
    if (midiFileName) return
    const enabled = !vocalReduction
    audioEngine.setVocalReduction(deck, enabled)
    setVocalReduction(enabled)
  }

  const togglePlayback = () => {
    if (midiFileName) {
      const player = midiPlayerRef.current
      if (!player) return
      if (player.isPlaying) {
        player.pause()
        setMidiPlaying(false)
      } else {
        void player.play().then(() => setMidiPlaying(player.isPlaying)).catch((playError: unknown) => {
          console.error('Unable to play Karaoke MIDI', playError)
          setError('Impossibile avviare la riproduzione MIDI.')
        })
      }
      return
    }
    void audioEngine.togglePlay(deck).catch((playError: unknown) => {
      console.error(`Unable to toggle Karaoke playback on Deck ${deck}`, playError)
      setError('Impossibile avviare o mettere in pausa la riproduzione.')
    })
  }

  const setMediaKeyShift = (value: number) => {
    setKeyShift(value)
    if (midiFileName) midiPlayerRef.current?.setKeyShift(value)
    else audioEngine.setKeyShift(deck, value)
  }

  const openPopout = () => {
    const popup = openStageDisplay()
    if (!popup) {
      setError('Impossibile aprire lo schermo TV. Consenti le popup dal browser e riprova.')
      return
    }
    tvWindowRef.current = popup
    setTvOpen(true)
  }

  const toggleMic = async () => {
    try {
      if (micEnabled) {
        await audioEngine.setMicEnabled(false)
        setMicEnabled(false)
      } else {
        await audioEngine.setMicEnabled(true)
        setMicEnabled(true)
        audioEngine.setMicReverb(micReverb)
      }
    } catch (micError) {
      console.error('Unable to toggle live microphone', micError)
      setError('Impossibile attivare il microfono. Verifica i permessi e un microfono collegato.')
    }
  }

  const changeMicReverb = (value: number) => {
    setMicReverb(value)
    audioEngine.setMicReverb(value)
  }

  const clearMidi = () => {
    midiPlayerRef.current?.dispose()
    midiPlayerRef.current = null
    setMidiFileName(null)
    setMidiLyrics([])
    setMidiDuration(0)
    setMidiTime(0)
    setMidiPlaying(false)
    setMelodyMuted(false)
  }

  const clearYouTube = () => {
    setYoutubeVideoId(null)
    const iframe = iframeRef.current
    if (iframe) {
      iframe.removeAttribute('src')
      iframeRef.current = null
    }
  }

  const clearVideo = () => {
    if (!videoTrack && !youtubeVideoId) return
    audioEngine.clearVideoTrack(deck)
    onVideoTrackChange(deck, null)
    setVideoTrack(null)
    setVideoUrl(null)
    clearYouTube()
  }

  const loadMidi = async (file: File) => {
    try {
      const parsed = parseStandardMidi(await file.arrayBuffer())
      clearVideo()
      clearMidi()
      audioEngine.pause(deck)
      audioEngine.setVocalReduction(deck, false)
      setVocalReduction(false)
      const player = new MidiKaraokePlayer(parsed)
      midiPlayerRef.current = player
      setMidiFileName(file.name)
      setMidiLyrics(parsed.lyrics)
      setMidiDuration(parsed.duration)
      setMidiTime(0)
      setLyricsText('')
      setKeyShift(0)
      setMelodyMuted(false)
      setError(parsed.lyrics.length ? null : 'Il file MIDI non contiene meta-eventi Lyric o Text.')
    } catch (loadError: unknown) {
      console.error(`Unable to parse Karaoke MIDI file ${file.name}`, loadError)
      setError('Impossibile leggere il file MIDI/KAR. Verifica che sia un file Standard MIDI valido.')
    }
  }

  const changeDeck = (nextDeck: DeckId) => {
    clearVideo()
    audioEngine.setVocalReduction(deck, false)
    audioEngine.setKeyShift(deck, 0)
    setVocalReduction(false)
    setDeck(nextDeck)
    if (!midiFileName) setKeyShift(0)
    const nextVolume = audioEngine.getChannelVolume(nextDeck)
    setMusicVolume(nextVolume)
  }

  const loadYouTubeLink = () => {
    const link = youtubeLinkRef.current?.value.trim()
    if (!link) {
      setError('Incolla un link YouTube valido.')
      return
    }
    const videoId = extractYouTubeId(link)
    if (!videoId) {
      setError('Impossibile estrarre l\'ID video dal link YouTube.')
      return
    }
    clearMidi()
    clearVideo()
    setYoutubeVideoId(videoId)
    setError(null)
  }

  const loadVideo = async (file: File) => {
    const isTextFile = /\.(lrc|srt|txt)$/i.test(file.name) || (file.type && /^text\//.test(file.type))
    if (isTextFile) {
      try {
        clearMidi()
        clearVideo()
        setLyricsText(await file.text())
        setError(null)
      } catch {
        setError('Impossibile leggere il file di testo.')
      }
      return
    }
    const video = videoRef.current
    if (!video) {
      setError('Il lettore video non è disponibile. Riapri Karaoke e riprova.')
      return
    }
    try {
      clearMidi()
      clearYouTube()
      const track = await audioEngine.loadVideoTrack(deck, video, file)
      setVideoTrack(track)
      setVideoUrl(audioEngine.getVideoTrackUrl(deck))
      setKeyShift(0)
      setVocalReduction(true)
      audioEngine.setVocalReduction(deck, true)
      setError(null)
      onVideoTrackChange(deck, track)
      await audioEngine.play(deck)
    } catch (loadError: unknown) {
      console.error(`Unable to load Karaoke video on Deck ${deck}`, loadError)
      setVideoTrack(null)
      setVideoUrl(null)
      onVideoTrackChange(deck, null)
      setError('Impossibile caricare il video. Verifica formato e codec del file MP4, WebM, MOV, AVI, MKV, MP3 o audio. I formati AVI/MKV richiedono un codec supportato dal browser.')
    }
  }

  const stopPlayback = () => {
    if (midiFileName) {
      midiPlayerRef.current?.stop()
      setMidiTime(0)
      setMidiPlaying(false)
      return
    }
    audioEngine.pause(deck)
    audioEngine.seek(deck, 0)
  }

  const seekPlayback = (time: number) => {
    if (midiFileName) {
      const player = midiPlayerRef.current
      if (player) void player.seek(time).then(() => setMidiPlaying(player.isPlaying)).catch((seekError: unknown) => {
        console.error('Unable to seek Karaoke MIDI', seekError)
        setError('Impossibile spostarsi nella riproduzione MIDI.')
      })
      setMidiTime(time)
    } else {
      audioEngine.seek(deck, time)
    }
  }

  const formatTime = (time: number) => `${Math.floor(time / 60)}:${Math.floor(time % 60).toString().padStart(2, '0')}`

  const handleClose = () => {
    audioEngine.setVocalReduction(deck, false)
    audioEngine.setKeyShift(deck, 0)
    setVocalReduction(false)
    setKeyShift(0)
    setMicEnabled(false)
    void audioEngine.setMicEnabled(false).catch(() => {})
    tvWindowRef.current?.close()
    setTvOpen(false)
    clearVideo()
    clearMidi()
    onClose()
  }

  return (
    <div ref={containerRef} className={`feature-modal-backdrop karaoke-modal-backdrop ${partitioned ? 'is-partitioned' : ''} ${fullscreen ? 'is-fullscreen' : ''}`} style={backdropStyle} role="presentation">
      <section className={`feature-modal karaoke-modal karaoke-hardware hardware-frame ${fullscreen ? 'is-fullscreen' : ''}`} style={sectionStyle} role="dialog" aria-modal="true" aria-labelledby="karaoke-title">
        <span className="hardware-screw tl" aria-hidden="true" /><span className="hardware-screw tr" aria-hidden="true" /><span className="hardware-screw bl" aria-hidden="true" /><span className="hardware-screw br" aria-hidden="true" />
        <h2 id="karaoke-title" className="sr-only">KARAOKE PRO</h2>
        <div className="karaoke-top-bar flex flex-wrap gap-1">
          <label>DECK
            <select value={deck} onChange={(event) => changeDeck(event.target.value as DeckId)}>
              {(['A', 'B', 'C', 'D'] as const).map((id) => <option key={id} value={id}>Deck {id}</option>)}
            </select>
          </label>
          <button type="button" className="feature-toggle" onClick={() => setTextEditorOpen((open) => !open)} aria-label="Scrivi / Incolla Testo" aria-expanded={textEditorOpen}>
            <Text size={15} /> SCRIVI / INCOLLA TESTO
          </button>
          <button type="button" className="feature-toggle" onClick={() => lyricsInputRef.current?.click()}><Upload size={14} /> CARICA .LRC / .TXT</button>
          <button type="button" className="feature-toggle" onClick={() => midiInputRef.current?.click()}><Music2 size={14} /> CARICA .MID / .KAR</button>
          {!midiFileName && <button type="button" className={`feature-toggle ${vocalReduction ? 'active' : ''}`} aria-pressed={vocalReduction} onClick={toggleVocalReduction}><Mic2 size={14} /> VOCE {vocalReduction ? 'RIDOTTA' : 'ON'}</button>}
          <button type="button" className="feature-toggle" onClick={() => videoInputRef.current?.click()}><Video size={14} /> CARICA VIDEO</button>
          <div className="karaoke-youtube-row">
            <input ref={youtubeLinkRef} type="text" placeholder="https://youtube.com/watch?v=... o youtu.be/..." className="karaoke-youtube-input min-w-0 flex-1 max-w-[160px] text-[10px]" aria-label="Incolla link YouTube karaoke" onKeyDown={(event) => { if (event.key === 'Enter') loadYouTubeLink() }} />
            <button type="button" className="feature-toggle px-2 py-1 text-[9px]" onClick={loadYouTubeLink}><Play size={14} /> PLAY YOUTUBE</button>
          </div>
          <div className="karaoke-quick-controls" role="group" aria-label="Modalità Karaoke">
            <button type="button" className={`quick-control-btn px-2 py-1 text-[9px] ${mode === 'split' ? 'active' : ''}`} aria-pressed={mode === 'split'} onClick={(e) => { e.stopPropagation(); onModeChange('split') }}>AFFIANCA CONSOLLE</button>
            <button type="button" className={`quick-control-btn px-2 py-1 text-[9px] ${mode === 'fullscreen' ? 'active' : ''}`} aria-pressed={mode === 'fullscreen'} onClick={(e) => { e.stopPropagation(); onModeChange('fullscreen') }}>SCHERMO INTERO</button>
            <button type="button" className={`quick-control-btn is-background px-2 py-1 text-[9px] ${mode === 'background' ? 'active' : ''}`} aria-pressed={mode === 'background'} onClick={() => onModeChange('background')}>IN BACKGROUND</button>
            <button type="button" className="quick-control-btn quick-control-stop px-2 py-1 text-[9px]" onClick={handleClose} aria-label="Stop e chiudi Karaoke">X STOP</button>
          </div>
        </div>
        <div className="karaoke-stage-bar">
          <div className="stage-style-group">
            <span className="stage-label">TESTO</span>
            {(['M', 'L', 'XL'] as const).map((size) => (
              <button
                key={size}
                type="button"
                className={`stage-style-btn ${textSize === size ? 'active' : ''}`}
                aria-pressed={textSize === size}
                onClick={() => setTextSize(size)}
              >
                {size}
              </button>
            ))}
          </div>
          <div className="stage-color-group">
            <span className="stage-label">COLORE</span>
            <button type="button" className={`stage-style-btn ${textColor === 'gold' ? 'active' : ''}`} aria-pressed={textColor === 'gold'} onClick={() => setTextColor('gold')}>ORO</button>
            <button type="button" className={`stage-style-btn ${textColor === 'neon' ? 'active' : ''}`} aria-pressed={textColor === 'neon'} onClick={() => setTextColor('neon')}>NEON</button>
            <button type="button" className={`stage-style-btn ${textColor === 'white' ? 'active' : ''}`} aria-pressed={textColor === 'white'} onClick={() => setTextColor('white')}>BIANCO</button>
          </div>
          <div className="stage-mic-row">
            <button type="button" className={`stage-action-btn ${micEnabled ? 'active' : ''}`} aria-pressed={micEnabled} onClick={toggleMic} aria-label="Microfono live">
              <Mic2 size={13} /> MIC LIVE {micEnabled ? 'ON' : 'OFF'}
            </button>
            <div className="stage-reverb">
              <span>ECO</span>
              <input type="range" min="0" max="1" step="any" value={micReverb} onChange={(event) => changeMicReverb(Number(event.target.value))} aria-label="Riverbero microfono" />
            </div>
          </div>
          <button type="button" className="stage-action-btn" onClick={openPopout} aria-label="Apri karaoke su schermo TV esterno">
            <MonitorPlay size={13} /> POPOUT TV {tvOpen ? 'TV ATTIVA' : ''}
          </button>
          <button type="button" className={`stage-action-btn ${vocalReduction ? 'active' : ''}`} aria-pressed={vocalReduction} disabled={Boolean(midiFileName)} title={midiFileName ? 'Vocal remover non applicabile alla base MIDI' : 'Attiva il filtro elimina-voce centrale'} onClick={toggleVocalReduction} aria-label="Vocal remover">
            <Mic2 size={13} /> VOCAL REMOVER {vocalReduction ? 'ON' : 'OFF'}
          </button>
        </div>
        <div className="karaoke-body flex flex-col overflow-hidden">
          <div className={`lyrics-stage ${videoTrack ? 'has-video' : ''} ${isYoutube ? 'has-youtube' : ''} min-w-0 overflow-hidden relative`} data-text-size={textSize} data-text-color={textColor}>
            <div className="stage-glow" />
            <canvas ref={spectrumCanvasRef} className="stage-spectrum" aria-hidden="true" />
            {isYoutube && youtubeVideoId ? (
              <iframe
                ref={iframeRef}
                className="karaoke-video"
                src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?autoplay=1&rel=0&modestbranding=1`}
                title="Video karaoke YouTube"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                frameBorder="0"
                aria-label="Video karaoke YouTube"
              />
            ) : (
              <video ref={videoRef} className="karaoke-video" aria-label="Video karaoke" preload="auto" playsInline autoPlay onPlay={() => setError(null)} onError={() => setError('Formatta o codec non supportati nel browser. Prova MP4 (H.264/HEVC), WebM (VP9/Opus) o MOV.')} />
            )}
            <div className="stage-hud">
              <div className="stage-track-badge">
                <span className="stage-live-dot" />
                <div className="stage-track-copy">
                  <strong>{trackTitle}</strong>
                  <span>{trackMeta}</span>
                </div>
              </div>
              <div className="stage-beat-readout">
                <span className="stage-beat-label">BATTUTA</span>
                <strong>{currentBar}</strong>
                <span className="stage-beat-sub">BEAT {currentBeat}/4</span>
              </div>
            </div>
            <div className="stage-lyrics">
              {visibleIndexes.map((index) => {
                const line = lines[index]
                if (!line) return null
                const isCurrent = index === currentLine
                return (
                  <p
                    key={`${index}-${line.time}`}
                    data-lyric-index={index}
                    data-text-size={textSize}
                    data-text-color={textColor}
                    className={`lyric-line ${isCurrent ? 'current' : index < currentLine ? 'past' : 'future'}`}
                  >
                    {line.syllables
                      ? line.syllables.map((syllable, syllableIndex) => (
                          <span
                            key={`${syllableIndex}-${syllable.time}`}
                            className={`karaoke-syllable ${syllable.time <= mediaPosition ? 'sung' : ''}`}
                          >{syllable.text}</span>
                        ))
                      : line.text}
                  </p>
                )
              })}
              {lines.length === 0 && <p className="lyrics-placeholder">{midiFileName ? 'Il file MIDI non contiene testo sincronizzato.' : 'Carica o incolla i testi per avviare la visualizzazione.'}</p>}
              {lines.length > 0 && currentLine < 0 && <p className="lyrics-placeholder">Pronto: premi PLAY per iniziare.</p>}
            </div>
          </div>
          {textEditorOpen && (
            <label className="lyrics-editor absolute inset-6 z-30 bg-black/90 p-4 overflow-y-auto rounded-xl border border-white/20">
              <p className="text-zinc-400 text-[10px] mb-4">Testo della canzone</p>
              <textarea value={lyricsText} onChange={(event) => { clearMidi(); setLyricsText(event.target.value) }} placeholder="Incolla qui il testo oppure carica un file .lrc / .txt…" className="w-full h-[200px] resize-bordered text-zinc-100 border rounded-md bg-zinc-900 text-sm py-2 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              <p className="mt-4 text-zinc-500 text-[9px]">Premi chiudi per nascondere</p>
            </label>
          )}
        </div>
        {!activeTrack && !midiFileName && <p className="feature-note">Carica un brano sul Deck {deck} per sincronizzare lo scorrimento.</p>}
        {error && <p className="feature-error" role="alert">{error}</p>}
        <div className="karaoke-player-toolbar">
          <button type="button" className="feature-toggle" onClick={togglePlayback} disabled={!activeTrack && !midiFileName} aria-label={isPlaying ? 'Pausa' : 'Play'}>
            {isPlaying ? <Pause size={15} /> : <Play size={15} />} {isPlaying ? 'PAUSA' : 'PLAY'}
          </button>
          <button type="button" className="feature-toggle" onClick={stopPlayback} disabled={!activeTrack && !midiFileName} aria-label="Stop e riavvia"><RotateCcw size={14} /> STOP</button>
          <div className="karaoke-seek-control">
            <span>{formatTime(mediaPosition)}</span>
            <input type="range" min="0" max={Math.max(mediaDuration, 0.01)} step="0.1" value={Math.min(mediaPosition, mediaDuration)} onChange={(event) => seekPlayback(Number(event.target.value))} aria-label="Posizione riproduzione Karaoke" disabled={!activeTrack && !midiFileName} />
            <span>{formatTime(mediaDuration)}</span>
          </div>
          {!midiFileName && <button type="button" className={`feature-toggle ${vocalReduction ? 'active' : ''}`} aria-pressed={vocalReduction} onClick={toggleVocalReduction}><Mic2 size={14} /> VOCE {vocalReduction ? 'RIDOTTA' : 'ON'}</button>}
          <div className="fullscreen-key-shift"><span>KEY {keyShift > 0 ? '+' : ''}{keyShift}</span>
            <button type="button" aria-label="Abbassa tonalità" onClick={() => setMediaKeyShift(Math.max(-6, keyShift - 1))}>−</button>
            <button type="button" aria-label="Alza tonalità" onClick={() => setMediaKeyShift(Math.min(6, keyShift + 1))}>+</button>
          </div>
          <label className="fullscreen-volume"><Music2 size={14} /> MUSICA
            <input type="range" min="0" max="1" step="any" value={musicVolume} onChange={(event) => { const value = Number(event.target.value); setMusicVolume(value); audioEngine.setChannelVolume(deck, value) }} aria-label="Volume musica" />
          </label>
          <label className="fullscreen-volume"><Mic2 size={14} /> MIC
            <input type="range" min="0" max="1" step="any" value={micVolume} onChange={(event) => { const value = Number(event.target.value); setMicVolume(value); audioEngine.setMicVolume(value) }} aria-label="Volume microfono" />
          </label>
          {midiFileName && <button type="button" className={`feature-toggle ${melodyMuted ? 'active' : ''}`} aria-pressed={melodyMuted} onClick={() => {
            const muted = !melodyMuted
            setMelodyMuted(muted)
            midiPlayerRef.current?.setMelodyMuted(muted)
          }}><Music2 size={14} /> {melodyMuted ? 'GUIDA MUTA' : 'MUTE MELODIA'}</button>}
          <button type="button" className="feature-toggle" onClick={() => { setLyricsText(''); clearMidi() }} aria-label="Cancella testo"><Trash2 size={14} /> CANCELLA TESTO</button>
          <button type="button" className="feature-toggle" onClick={() => { clearVideo(); clearMidi() }} aria-label="Cancella video o base"><Trash2 size={14} /> CANCELLA VIDEO / BASE</button>
        </div>
        <input ref={lyricsInputRef} type="file" accept=".lrc,.txt" className="hidden" aria-label="Carica file testo karaoke" onChange={(event) => { void (async () => { const f = event.currentTarget.files?.[0]; if (!f) return; setLyricsText(await f.text()); clearMidi(); event.currentTarget.value = '' })() }} />
        <input ref={midiInputRef} type="file" accept=".mid,.midi,.kar" className="hidden" aria-label="Carica file MIDI karaoke" onChange={(event) => { const f = event.currentTarget.files?.[0]; if (f) void loadMidi(f); event.currentTarget.value = '' }} />
        <input ref={videoInputRef} type="file" accept="video/*,audio/*,.mp4,.mkv,.webm,.mov,.avi,.m4v,.mp3,.wav,.flac,.ogg,.lrc,.srt,.txt" className="hidden" aria-label="Carica video karaoke" onChange={(event) => { const f = event.currentTarget.files?.[0]; if (f) void loadVideo(f); event.currentTarget.value = '' }} />
      </section>
    </div>
  )
}