import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioWaveform, Lightbulb, Music2, Sparkles, X } from 'lucide-react'
import type { DeckId, TrackInfo } from '../audio/AudioEngine'
import type { MathPatternStep } from '../audio/MathSoundLab'

interface AiProducerModalProps {
  tracks: Partial<Record<DeckId, TrackInfo | null>>
  libraryTracks: Array<{ name: string; bpm: number | null; key: string | null }>
  activeDeck: DeckId
  bpm: number
  activeKey: string | null
  playhead: number
  autoMixActive: boolean
  onGuideScale: (pitchClasses: number[]) => void
  onAutoMix: (files: File[]) => Promise<void> | void
  onPlaylistChange: (files: File[]) => void
  onGeneratePattern: (steps: readonly MathPatternStep[]) => Promise<void>
  onClose: () => void
}

interface MusicalKey {
  camelot: string
  root: number
  mode: 'major' | 'minor'
}

const CAMELOT_ROOTS: Record<string, number> = {
  '1A': 8, '2A': 3, '3A': 10, '4A': 5, '5A': 0, '6A': 7,
  '7A': 2, '8A': 9, '9A': 4, '10A': 11, '11A': 6, '12A': 1,
  '1B': 11, '2B': 6, '3B': 1, '4B': 8, '5B': 3, '6B': 10,
  '7B': 5, '8B': 0, '9B': 7, '10B': 2, '11B': 9, '12B': 4,
}
const PITCH_CLASSES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
}
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10]

function parseKey(key: string | null | undefined): MusicalKey | null {
  if (!key) return null
  const wheel = key.match(/(?:^|\b)(1[0-2]|[1-9])\s*([AB])\b/i)
  if (wheel) {
    const camelot = `${Number(wheel[1])}${wheel[2].toUpperCase()}`
    return { camelot, root: CAMELOT_ROOTS[camelot], mode: camelot.endsWith('A') ? 'minor' : 'major' }
  }
  const note = key.match(/^\s*([A-G])([#b]?)(?:\s*(major|minor|maj|min|m))?/i)
  if (!note) return null
  const rootName = `${note[1].toUpperCase()}${note[2]}`
  const root = PITCH_CLASSES[rootName]
  if (root === undefined) return null
  const mode = /^(minor|min|m)$/i.test(note[3] ?? '') ? 'minor' : 'major'
  return { camelot: '', root, mode }
}

function pitchClassesFor(key: MusicalKey): number[] {
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE
  return scale.map((interval) => (key.root + interval) % 12)
}

export function scalePitchClassesForKey(key: string | null | undefined): number[] {
  const parsed = parseKey(key)
  return parsed ? pitchClassesFor(parsed) : []
}

function keyName(key: MusicalKey | null): string {
  if (!key) return 'Chiave non analizzata'
  return `${key.camelot ? `${key.camelot} · ` : ''}${key.mode === 'major' ? 'Maggiore' : 'Minore'}`
}

function recommendation(current: MusicalKey | null, candidate: MusicalKey | null): string | null {
  if (!current || !candidate) return null
  if (current.camelot && candidate.camelot) {
    const currentNumber = Number(current.camelot.slice(0, -1))
    const nextNumber = Number(candidate.camelot.slice(0, -1))
    const sameMode = current.camelot.slice(-1) === candidate.camelot.slice(-1)
    if (current.camelot === candidate.camelot) return 'Stessa chiave'
    if (sameMode && ((currentNumber % 12) + 1 === nextNumber || (nextNumber % 12) + 1 === currentNumber)) {
      return nextNumber === currentNumber + 1 || (currentNumber === 12 && nextNumber === 1) ? '+1 Camelot' : '−1 Camelot'
    }
    if (currentNumber === nextNumber && !sameMode) return 'Cambio modo'
  }
  if (current.root === candidate.root && current.mode !== candidate.mode) return 'Cambio modo'
  return null
}

export function AiProducerModal({
  tracks,
  libraryTracks,
  activeDeck,
  bpm,
  activeKey,
  playhead,
  autoMixActive,
  onGuideScale,
  onAutoMix,
  onPlaylistChange,
  onGeneratePattern,
  onClose,
}: AiProducerModalProps) {
  const [generating, setGenerating] = useState(false)
  const [mixing, setMixing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [playlist, setPlaylist] = useState<File[]>([])
  const uploadRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '')
  }, [])
  const currentKey = parseKey(activeKey)
  const scalePitchClasses = useMemo(() => currentKey ? pitchClassesFor(currentKey) : pitchClassesFor({ camelot: '', root: 0, mode: 'major' }), [activeKey])
  const deckCandidates = Object.entries(tracks)
    .filter(([deck, track]) => deck !== activeDeck && track)
    .map(([deck, track]) => ({
      label: `DECK ${deck}`,
      name: track!.name,
      bpm: track!.bpm,
      key: parseKey(track!.key),
    }))
  const loadedNames = new Set(Object.values(tracks).filter((track) => track).map((track) => track!.name.toLowerCase()))
  const libraryCandidates = libraryTracks
    .filter((track) => !loadedNames.has(track.name.toLowerCase()))
    .map((track) => ({
      label: 'LIBRERIA',
      name: track.name,
      bpm: track.bpm,
      key: parseKey(track.key),
    }))
  const candidates = [...deckCandidates, ...libraryCandidates]
    .map((candidate) => ({ ...candidate, match: recommendation(currentKey, candidate.key) }))
    .sort((left, right) => Number(Boolean(right.match)) - Number(Boolean(left.match)))
  const phraseSeconds = 60 / Math.max(40, bpm) * 64
  const barsToPhrase = Math.max(1, Math.ceil((phraseSeconds - (playhead % phraseSeconds)) / (60 / Math.max(40, bpm)) / 4))
  const liveSuggestion = candidates[0]

  const sortPlaylist = (files: File[]) => {
    const catalog = files
      .filter((file) => file.type.startsWith('audio/') || /\.(mp3|wav|flac|ogg|m4a|aac|aiff?)$/i.test(file.name))
      .map((file) => {
      const libraryInfo = libraryTracks.find((track) => track.name.toLowerCase() === file.name.toLowerCase())
      const bpmMatch = file.name.match(/(?:^|[\s._-])(\d{2,3}(?:\.\d+)?)\s*BPM(?:$|[\s._-])/i)
      const keyMatch = file.name.match(/(?:^|[\s._-])(?:1[0-2]|[1-9])\s*[AB](?:$|[\s._-])/i)
        return {
          file,
          bpm: libraryInfo?.bpm ?? (bpmMatch ? Number(bpmMatch[1]) : null),
          key: parseKey(libraryInfo?.key) ?? parseKey(keyMatch?.[0]),
        }
      })
    const compatibility = (from: MusicalKey | null, to: MusicalKey | null) => {
      if (!from || !to) return 4
      if (from.camelot && from.camelot === to.camelot) return 0
      if (recommendation(from, to)?.includes('Camelot')) return 1
      if (recommendation(from, to) === 'Cambio modo' || (from.root === to.root && from.mode !== to.mode)) return 2
      return 3
    }
    return catalog
      .sort((left, right) => {
        const score = (track: typeof catalog[number]) => compatibility(currentKey, track.key) * 6
          + Math.min(4, Math.abs((track.bpm ?? bpm) - bpm) / 8)
        return score(left) - score(right) || left.file.name.localeCompare(right.file.name)
      })
      .map((track) => track.file)
  }

  const startAutoMix = async () => {
    if (!playlist.length) {
      setError('Seleziona prima una playlist o una cartella di file audio.')
      return
    }
    const sortedPlaylist = sortPlaylist(playlist)
    if (!sortedPlaylist.length) {
      setError('Nella selezione non sono presenti file audio supportati.')
      return
    }
    setMixing(true)
    setError(null)
    try {
      await onAutoMix(sortedPlaylist)
    } catch (mixError) {
      console.error('Unable to start AI Auto-Mix', mixError)
      setError(mixError instanceof Error ? mixError.message : 'Impossibile avviare AI Auto-Mix.')
    } finally {
      setMixing(false)
    }
  }

  const generatePattern = async () => {
    const scale = scalePitchClasses
    const root = currentKey?.root ?? 0
    const rootMidi = 36 + root
    const fifthMidi = rootMidi + 7
    const steps: MathPatternStep[] = [
      { beat: 0, voice: 'kick', level: 0.22 },
      { beat: 1, voice: 'kick', level: 0.19 },
      { beat: 2, voice: 'kick', level: 0.22 },
      { beat: 3, voice: 'kick', level: 0.19 },
      { beat: 1, voice: 'snare', level: 0.13 },
      { beat: 3, voice: 'snare', level: 0.15 },
      { beat: 0.5, voice: 'hat', level: 0.1 },
      { beat: 1.5, voice: 'hat', level: 0.08 },
      { beat: 2.5, voice: 'hat', level: 0.1 },
      { beat: 3.5, voice: 'hat', level: 0.08 },
      { beat: 0, voice: 'sub', note: rootMidi, level: 0.16 },
      { beat: 1.5, voice: 'sub', note: rootMidi + scale[2], level: 0.13 },
      { beat: 2, voice: 'sub', note: fifthMidi, level: 0.15 },
      { beat: 3.5, voice: 'sub', note: rootMidi, level: 0.13 },
    ]
    setGenerating(true)
    setError(null)
    try {
      await onGeneratePattern(steps)
    } catch (generationError) {
      console.error('Unable to generate AI producer pattern', generationError)
      setError(generationError instanceof Error ? generationError.message : 'Impossibile avviare il pattern sul Looper.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="feature-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="feature-modal ai-producer-modal" role="dialog" aria-modal="true" aria-labelledby="ai-producer-title">
        <header className="feature-modal-header">
          <div><Sparkles size={19} /><div><h2 id="ai-producer-title">AI CO-PRODUCER STUDIO</h2><p>Deck {activeDeck} · {Math.round(bpm)} BPM · {activeKey ?? 'Chiave non rilevata'}</p></div></div>
          <button type="button" className="feature-modal-close" aria-label="Chiudi AI Studio" onClick={onClose}><X size={18} /></button>
        </header>

        <section className="ai-producer-section">
          <div className="ai-section-heading"><Sparkles size={16} /><h3>AI AUTO-MIX · PLAYLIST INTELLIGENTE</h3></div>
          <p>Analisi locale di chiave Camelot e BPM dai metadati dei file; nessun brano viene inviato online.</p>
          <input ref={uploadRef} className="sr-only" type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a" multiple aria-label="Seleziona brani audio" onChange={(event) => {
            const next = [...playlist, ...Array.from(event.currentTarget.files ?? [])]
            setPlaylist(next)
            onPlaylistChange(next)
            event.currentTarget.value = ''
          }} />
          <input ref={folderRef} className="sr-only" type="file" accept="audio/*" multiple aria-label="Seleziona cartella musicale" onChange={(event) => {
            const next = [...playlist, ...Array.from(event.currentTarget.files ?? [])]
            setPlaylist(next)
            onPlaylistChange(next)
            event.currentTarget.value = ''
          }} />
          <div className="ai-autodj-controls">
            <button type="button" className="ai-primary-button" onClick={() => uploadRef.current?.click()}>AGGIUNGI BRANI</button>
            <button type="button" className="ai-primary-button" onClick={() => folderRef.current?.click()}>SCEGLI CARTELLA</button>
            <button type="button" className="ai-primary-button" disabled={!playlist.length || mixing || autoMixActive} onClick={() => void startAutoMix()}>
              {mixing || autoMixActive ? 'AUTO-MIX IN ESECUZIONE…' : `AVVIA AI AUTO-MIX · ${playlist.length} BRANI`}
            </button>
            {playlist.length > 0 && <button type="button" className="ai-secondary-button" onClick={() => { setPlaylist([]); onPlaylistChange([]) }}>SVUOTA</button>}
          </div>
          {playlist.length > 0 && <p className="ai-playlist-summary">{playlist.map((file) => file.name).join(' · ')}</p>}
        </section>

        <section className="ai-producer-section">
          <div className="ai-section-heading"><Lightbulb size={16} /><h3>AI CO-PILOT · CONSIGLIO LIVE</h3></div>
          <p>Deck {activeDeck} · {Math.round(bpm)} BPM · {activeKey ?? 'chiave non analizzata'} · prossimo cambio frase tra {barsToPhrase} battute.</p>
          {liveSuggestion && <article className="ai-live-advice">
            Tra {barsToPhrase} battute entra con {liveSuggestion.label === 'LIBRERIA' ? 'Deck B' : liveSuggestion.label} a {Math.round(liveSuggestion.bpm ?? bpm)} BPM; {activeDeck === 'A' ? 'taglia gradualmente i bassi su Deck A.' : 'taglia gradualmente i bassi su Deck B.'}
          </article>}
        </section>

        <section className="ai-producer-section">
          <div className="ai-section-heading"><Music2 size={16} /><h3>GUIDA ARMONICA LIVE</h3></div>
          <p>Scala {keyName(currentKey)}: illumina i tasti compatibili sul Piano Synth.</p>
          {!currentKey && <p className="ai-key-warning">La chiave non è stata analizzata: guida C maggiore temporanea.</p>}
          <div className="ai-scale-notes">{scalePitchClasses.map((pitch) => <span key={pitch}>{['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][pitch]}</span>)}</div>
          <button type="button" className="ai-primary-button" onClick={() => onGuideScale(scalePitchClasses)}>GUIDA PIANO SYNTH</button>
        </section>

        <section className="ai-producer-section">
          <div className="ai-section-heading"><Lightbulb size={16} /><h3>SUGGERITORE MIX · CAMELOT WHEEL</h3></div>
          {candidates.length ? <div className="ai-mix-list">
            {candidates.map(({ label, name, bpm: candidateBpm, key, match }) => (
              <article className="ai-mix-row" key={`${label}:${name}`}>
                <div><strong>{label} · {name}</strong><span>{candidateBpm === null ? 'BPM non rilevato' : `${Math.round(candidateBpm)} BPM`} · {keyName(key)}</span></div>
                <div className={match ? 'ai-mix-match' : 'ai-mix-unknown'}>{match ?? 'Verifica compatibilità'}</div>
                <p>{match ? 'Blend di 16–32 battute; avvia EQ swap e Neural Mix sulla frase precedente al drop.' : 'Analisi armonica incompleta: usa EQ graduale e verifica l’anteprima prima del drop.'}</p>
              </article>
            ))}
          </div> : <p>Carica un altro brano nella libreria per ricevere abbinamenti armonici.</p>}
        </section>

        <section className="ai-producer-section ai-pattern-section">
          <div className="ai-section-heading"><AudioWaveform size={16} /><h3>GENERATORE PATTERN RITMICO</h3></div>
          <p>Pattern 4/4 e linea sub sulla scala attiva, quantizzati a {Math.round(bpm)} BPM.</p>
          <button type="button" className="ai-primary-button" disabled={generating} onClick={() => void generatePattern()}>
            {generating ? 'AVVIO LOOPER…' : 'GENERA E AVVIA SUL LOOPER'}
          </button>
        </section>
        {error && <p className="music-modal-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
