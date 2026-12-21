import { useEffect, useRef, useState } from 'react'
import { AudioWaveform, Check, Copy, Download, Music2, Play, Upload, X } from 'lucide-react'
import { MathSoundLab, MATH_SOUND_PACKS } from '../audio/MathSoundLab'

export type SoundPackTab = 'loops' | 'samples'
type SoundPackView = SoundPackTab | 'local' | 'vocal'

interface SoundPackDetails {
  style: string
  color: string
  loops: string
  samples: string
}

interface LocalSample {
  name: string
  category: 'One-Shot' | 'Loops'
  bpm?: number
}

interface VocalTemplate {
  title: string
  description: string
  style: string
  lyrics: string
}

interface SoundPacksModalProps {
  activePack: string
  padLabels: readonly string[]
  onSelectPack: (name: string) => void
  onPreviewPack: (name: string, mode: SoundPackTab) => Promise<void> | void
  onImportFiles: (files: File[], startSlot: number) => Promise<void>
  onClose: () => void
}

const PACK_DETAILS: Record<string, SoundPackDetails> = {
  Essentials: { style: 'Starter kit', color: 'linear-gradient(135deg,#0a84ff,#6e5cff)', loops: 'Club kit · 124 BPM', samples: 'Club drums, air horn & risers' },
  'House Bass': { style: 'Deep & groovy', color: 'linear-gradient(135deg,#00b894,#00695c)', loops: 'Deep house · 122 BPM', samples: 'Deep basslines, chords & grooves' },
  'Hip Hop Vol. 4': { style: 'Boom bap', color: 'linear-gradient(135deg,#ff9f0a,#c44900)', loops: 'Boom bap · 90 BPM', samples: '808 sub, boom bap & scratch FX' },
  'Techno Peak': { style: 'Warehouse', color: 'linear-gradient(135deg,#ff375f,#941c55)', loops: 'Peak techno · 132 BPM', samples: '909 kick, acid 303 & industrial' },
  'Afro & Latin': { style: 'Percussive', color: 'linear-gradient(135deg,#30d158,#188447)', loops: 'Afro / Latin · 118 BPM', samples: 'Congas, bongos, shakers & tribal' },
  'EDM Festival': { style: 'Mainstage', color: 'linear-gradient(135deg,#bf5af2,#5e3bc4)', loops: 'Festival · 128 BPM', samples: 'Big room leads, snare rolls & drops' },
  'Dubstep & Trap': { style: 'Bass pressure', color: 'linear-gradient(135deg,#5e5ce6,#171752)', loops: 'Dubstep / trap · 140 BPM', samples: 'Wobble bass, hi-hat rolls & sirens' },
  'Vocal & FX': { style: 'Transitions', color: 'linear-gradient(135deg,#ff2d55,#8b1632)', loops: 'Builds · 126 BPM', samples: 'Vocal chops, echo bleeps & sweeps' },
  'Deep & Melodic House': { style: 'Warm & organic', color: 'linear-gradient(135deg,#64d2ff,#2457a7)', loops: 'Melodic house · 120 BPM', samples: 'Warm pads, plucks & organic hats' },
  'Drum & Bass / Jungle': { style: 'Breakbeat energy', color: 'linear-gradient(135deg,#ff453a,#8e1c15)', loops: 'Jungle / DnB · 174 BPM', samples: 'Amen breaks, Reese bass & sub' },
  'Reggaeton & Moombahton': { style: 'Dembow club', color: 'linear-gradient(135deg,#ff9f0a,#b12455)', loops: 'Moombahton · 108 BPM', samples: 'Dembow beats, brass & percussion' },
  'Tech House Grooves': { style: 'Minimal & rolling', color: 'linear-gradient(135deg,#30d158,#126b85)', loops: 'Tech house · 126 BPM', samples: 'Rolling bass, claps & minimal FX' },
  'Nu-Disco & Funk': { style: 'Funky & bright', color: 'linear-gradient(135deg,#ffd60a,#ff375f)', loops: 'Nu-disco · 116 BPM', samples: 'Slap bass, clavinet & disco strings' },
  'Trance & Progressive': { style: 'Uplifting', color: 'linear-gradient(135deg,#5e5ce6,#bf5af2)', loops: 'Progressive · 138 BPM', samples: 'Arpeggios, risers & gated chords' },
  'Lo-Fi & Chill Beats': { style: 'Dusty & mellow', color: 'linear-gradient(135deg,#a2845e,#59514a)', loops: 'Chill beats · 84 BPM', samples: 'Vinyl crackle, dusty keys & mellow drums' },
  'Scratch & Battle Tools': { style: 'Turntablist', color: 'linear-gradient(135deg,#ff453a,#252525)', loops: 'Battle tools · 100 BPM', samples: 'Scratch tones, cuts, lasers & sirens' },
}

const LOCAL_SAMPLES: readonly LocalSample[] = [
  { name: 'Air-Horn-Classic', category: 'One-Shot' },
  { name: 'Dub-Siren', category: 'One-Shot' },
  { name: 'Laser-Zap', category: 'One-Shot' },
  { name: 'Sub-Drop-808', category: 'One-Shot' },
  { name: 'Vinyl-Scratch-Chirp', category: 'One-Shot' },
  { name: 'Vinyl-Backspin', category: 'One-Shot' },
  { name: 'Vocal-Formant-Ahh', category: 'One-Shot' },
  { name: 'Vocal-Formant-Yeah', category: 'One-Shot' },
  { name: 'Club-Kick-909', category: 'One-Shot' },
  { name: 'Snare-Punch', category: 'One-Shot' },
  { name: 'HiHat-Open', category: 'One-Shot' },
  { name: 'Crash-Cymbal', category: 'One-Shot' },
  { name: 'House-Chord-Minor', category: 'One-Shot' },
  { name: 'Riser-Sweep-Up', category: 'One-Shot' },
  { name: 'House-Groove-124bpm', category: 'Loops', bpm: 124 },
  { name: 'Tech-House-Bassline-126bpm', category: 'Loops', bpm: 126 },
  { name: 'Techno-909-Peak-130bpm', category: 'Loops', bpm: 130 },
  { name: 'HipHop-BoomBap-92bpm', category: 'Loops', bpm: 92 },
  { name: 'Trap-808-Rolls-140bpm', category: 'Loops', bpm: 140 },
  { name: 'Reggaeton-Dembow-96bpm', category: 'Loops', bpm: 96 },
  { name: 'Afro-Tribal-Percs-122bpm', category: 'Loops', bpm: 122 },
  { name: 'Acid-303-Loop-128bpm', category: 'Loops', bpm: 128 },
]

const VOCAL_TEMPLATES: readonly VocalTemplate[] = [
  {
    title: 'Techno & Melodic Techno',
    description: '132 BPM · Ipnotica / Parlata',
    style: 'Dark Peak-Time Techno, 132 BPM, hypnotic cold female spoken word vocal, robotic monotone, heavy reverb and delay, minimal synth pulse, underground Berlin club vibe, acapella stem style.',
    lyrics: `[Intro - Minimal Beat]
(Breathing)
One... two... three... four...

[Spoken Word - Cold and Hypnotic]
Lose control.
Feel the bass.
In the dark.
No time. No space.

[Build up - Repeating and faster]
System error.
System error.
Move your body.
Move-move-move your body.

[Drop - Vocal Chop]
Let go! (Let go, let go, let go...)`,
  },
  {
    title: 'House & Tech House',
    description: '126 BPM · Groovy / Soulful',
    style: 'Tech House, 126 BPM, energetic soulful diva female vocal, catchy rhythmic hook, short vocal chops, groovy bassline, crisp hi-hats, Ibiza club anthem.',
    lyrics: `[Verse - Rhythmic and Groovy]
Turn the lights down low,
Feel the rhythm in your soul.
Everybody on the floor,
Give me, give me, give me more!

[Pre-Drop - Chopped Vocals]
Work it! (Work it!)
Shake it! (Shake it!)
Don't stop the beat!
Feel the heat!

[Hook - Powerful Diva]
Music takes me higher!
Higher and higher!
(Higher... higher... higher...)`,
  },
  {
    title: 'Vocal Trance',
    description: '138 BPM · Eterea / Emozionale',
    style: 'Uplifting Vocal Trance, 138 BPM, ethereal angelic female soprano vocal, emotional lyrics, lush trance pads, euphoric melody, long atmospheric reverb, festival mainstage.',
    lyrics: `[Atmospheric Breakdown - Soft and Emotional]
Floating through the endless night,
Chasing shadows in the light.
Can you hear me calling out?
Beyond the fear, beyond the doubt.

[Build up - Rising Emotion]
We are flying!
We are free!
In this moment...
Just you and me!

[Drop - Vocal Ad-libs]
Aaaaah-ah-ah!
(Echo) Flying high...`,
  },
]

function localSampleUrl(sample: LocalSample): string {
  return `./Campioni/${sample.category}/${sample.name}.wav`
}

export function SoundPacksModal({ activePack, padLabels, onSelectPack, onPreviewPack, onImportFiles, onClose }: SoundPacksModalProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewAudio = useRef<HTMLAudioElement | null>(null)
  const [view, setView] = useState<SoundPackView>('loops')
  const [busy, setBusy] = useState(false)
  const [previewing, setPreviewing] = useState<string | null>(null)
  const [localPreviewing, setLocalPreviewing] = useState<string | null>(null)
  const [localAction, setLocalAction] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [startSlot, setStartSlot] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => {
    previewAudio.current?.pause()
  }, [])

  const importFiles = async (selected: FileList | null) => {
    if (!selected?.length) return
    setBusy(true)
    setError(null)
    try {
      await onImportFiles(Array.from(selected), startSlot)
    } catch (importError) {
      console.error('Unable to import personal sampler sounds', importError)
      setError('Impossibile importare uno o più suoni. Scegli massimo 8 file WAV/MP3 a partire dal pad selezionato.')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const previewPack = async (name: string) => {
    setPreviewing(name)
    setError(null)
    try {
      await onPreviewPack(name, view === 'samples' ? 'samples' : 'loops')
    } catch (previewError) {
      console.error(`Unable to preview ${name}`, previewError)
      setError(`Anteprima non disponibile per ${name}.`)
    } finally {
      setPreviewing(null)
    }
  }

  const previewLocalSample = async (sample: LocalSample) => {
    const url = localSampleUrl(sample)
    setError(null)
    if (localPreviewing === url) {
      previewAudio.current?.pause()
      previewAudio.current = null
      setLocalPreviewing(null)
      return
    }
    previewAudio.current?.pause()
    const audio = new Audio(url)
    previewAudio.current = audio
    audio.onended = () => {
      if (previewAudio.current === audio) {
        previewAudio.current = null
        setLocalPreviewing(null)
      }
    }
    audio.onerror = () => {
      if (previewAudio.current === audio) {
        previewAudio.current = null
        setLocalPreviewing(null)
      }
      setError(`Anteprima non disponibile per ${sample.name}.`)
    }
    setLocalPreviewing(url)
    try {
      await audio.play()
    } catch (playError) {
      console.error(`Unable to preview local sample ${sample.name}`, playError)
      setError(`Anteprima non disponibile per ${sample.name}.`)
      setLocalPreviewing(null)
    }
  }

  const importLocalSample = async (sample: LocalSample) => {
    const url = localSampleUrl(sample)
    setLocalAction(url)
    setError(null)
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`Unable to load ${sample.name}: HTTP ${response.status}`)
      const blob = await response.blob()
      await onImportFiles([new File([blob], `${sample.name}.wav`, { type: 'audio/wav' })], startSlot)
    } catch (importError) {
      console.error(`Unable to load local sample ${sample.name}`, importError)
      setError(`Impossibile caricare ${sample.name} nel pad selezionato.`)
    } finally {
      setLocalAction(null)
    }
  }

  const downloadWav = async (name: string, padIndex?: number) => {
    const key = `${name}:${padIndex === undefined ? 'loop' : padIndex}`
    setDownloading(key)
    setError(null)
    try {
      const buffer = padIndex === undefined
        ? await MathSoundLab.renderPackLoop(name)
        : await MathSoundLab.renderPadSample(name, padIndex)
      const url = URL.createObjectURL(MathSoundLab.encodeWav(buffer))
      const link = document.createElement('a')
      link.href = url
      link.download = `${name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}${padIndex === undefined ? '-loop' : `-${padIndex + 1}-${MATH_SOUND_PACKS.find((pack) => pack.name === name)?.pads[padIndex].replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}.wav`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (downloadError) {
      console.error(`Unable to render WAV for ${name}`, downloadError)
      setError(`Esportazione WAV non disponibile per ${name}.`)
    } finally {
      setDownloading(null)
    }
  }

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      window.setTimeout(() => setCopied((current) => current === key ? null : current), 1600)
      setError(null)
    } catch (copyError) {
      console.error(`Unable to copy ${key}`, copyError)
      setError('Copia non riuscita. Verifica i permessi degli appunti del browser.')
    }
  }

  const selectAndPreview = (name: string) => {
    onSelectPack(name)
    void previewPack(name)
  }

  return (
    <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="music-dialog soundpacks-dialog" role="dialog" aria-modal="true" aria-labelledby="soundpacks-title">
        <header className="music-dialog-header">
          <div><AudioWaveform size={19} /><div><h2 id="soundpacks-title">Loops &amp; Campioni</h2><p>16 pacchetti DSP · 22 campioni locali</p></div></div>
          <button type="button" aria-label="Chiudi pacchetti audio" onClick={onClose}><X size={19} /></button>
        </header>
        <nav className="soundpack-tabs" role="tablist" aria-label="Tipo di contenuto">
          <button type="button" role="tab" aria-selected={view === 'loops'} className={view === 'loops' ? 'active' : ''} onClick={() => setView('loops')}><AudioWaveform size={15} /> LOOPS</button>
          <button type="button" role="tab" aria-selected={view === 'samples'} className={view === 'samples' ? 'active' : ''} onClick={() => setView('samples')}><Music2 size={15} /> CAMPIONI</button>
          <button type="button" role="tab" aria-selected={view === 'local'} className={view === 'local' ? 'active' : ''} onClick={() => setView('local')}>STUDIO LOCALE</button>
          <button type="button" role="tab" aria-selected={view === 'vocal'} className={view === 'vocal' ? 'active' : ''} onClick={() => setView('vocal')}>AI VOCAL STUDIO</button>
        </nav>

        {(view === 'loops' || view === 'samples') && (
          <div className="soundpack-grid">
            {MATH_SOUND_PACKS.map((pack, index) => {
              const details = PACK_DETAILS[pack.name]
              return (
                <article className={`soundpack-card ${activePack === pack.name ? 'selected' : ''}`} key={pack.name}>
                  <button type="button" className="soundpack-card-select" aria-pressed={activePack === pack.name} onClick={() => selectAndPreview(pack.name)}>
                    <span className="soundpack-cover" style={{ background: details.color }}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <i>{view === 'loops' ? 'LOOP' : 'SAMPLE'}</i>
                      <strong>{pack.name}</strong>
                    </span>
                    <span className="soundpack-card-body">
                      <span className="soundpack-style">{details.style} · 8 PAD</span>
                      <span className="soundpack-description">{view === 'loops' ? details.loops : details.samples}</span>
                    </span>
                  </button>
                  <div className="soundpack-card-actions">
                    <button type="button" className="soundpack-preview-button" disabled={previewing !== null} onClick={() => void previewPack(pack.name)}>
                      <Play size={12} fill="currentColor" /> {previewing === pack.name ? 'In riproduzione…' : 'Anteprima'}
                    </button>
                    <button type="button" className="soundpack-download-button" aria-label={`Scarica loop ${pack.name} in formato WAV`} disabled={downloading !== null} onClick={() => void downloadWav(pack.name)}>
                      <Download size={12} /> {downloading === `${pack.name}:loop` ? 'Rendering…' : 'Scarica .wav'}
                    </button>
                    <button type="button" aria-pressed={activePack === pack.name} onClick={() => { onSelectPack(pack.name); onClose() }}>Carica</button>
                  </div>
                  {view === 'samples' && (
                    <div className="soundpack-sample-list">
                      {pack.pads.map((pad, padIndex) => (
                        <div className="soundpack-sample-row" key={padIndex}>
                          <span>{pad}</span>
                          <button type="button" aria-label={`Scarica ${pad} da ${pack.name} in formato WAV`} disabled={downloading !== null} onClick={() => void downloadWav(pack.name, padIndex)}>
                            <Download size={11} /> {downloading === `${pack.name}:${padIndex}` ? '…' : '.wav'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}

        {view === 'local' && (
          <div className="local-sample-library">
            {(['One-Shot', 'Loops'] as const).map((category) => (
              <section className="local-sample-section" key={category}>
                <h3>{category === 'One-Shot' ? 'ONE-SHOT · 14 EFFETTI' : 'LOOPS · 8 BASI RITMICHE'}</h3>
                <div className="local-sample-grid">
                  {LOCAL_SAMPLES.filter((sample) => sample.category === category).map((sample) => {
                    const url = localSampleUrl(sample)
                    return (
                      <article className="local-sample-row" key={sample.name}>
                        <div><strong>{sample.name}</strong><span>{sample.bpm ? `${sample.bpm} BPM · WAV stereo` : 'Effetto singolo · WAV stereo'}</span></div>
                        <button type="button" aria-label={`Anteprima ${sample.name}`} onClick={() => void previewLocalSample(sample)}>
                          <Play size={12} fill="currentColor" />{localPreviewing === url ? 'Stop' : 'Play'}
                        </button>
                        <a href={url} download={`${sample.name}.wav`} aria-label={`Scarica ${sample.name}`}>
                          <Download size={13} />
                        </a>
                        <button type="button" disabled={localAction !== null} onClick={() => void importLocalSample(sample)}>
                          <Upload size={12} />{localAction === url ? 'Carico…' : 'Carica'}
                        </button>
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {view === 'vocal' && (
          <div className="vocal-studio-content">
            <p className="vocal-studio-intro">Template pronti per Suno, Udio ed ElevenLabs. Copia separatamente stile e testo, poi genera la voce e importala nel tuo progetto.</p>
            <div className="vocal-template-grid">
              {VOCAL_TEMPLATES.map((template) => (
                <article className="vocal-template-card" key={template.title}>
                  <header><h3>{template.title}</h3><span>{template.description}</span></header>
                  <section><h4>STYLE PROMPT</h4><p>{template.style}</p><button type="button" onClick={() => void copyText(`${template.title}:style`, template.style)}>{copied === `${template.title}:style` ? <Check size={13} /> : <Copy size={13} />} {copied === `${template.title}:style` ? 'Copiato' : 'Copia Style Prompt'}</button></section>
                  <section><h4>LYRICS</h4><pre>{template.lyrics}</pre><button type="button" onClick={() => void copyText(`${template.title}:lyrics`, template.lyrics)}>{copied === `${template.title}:lyrics` ? <Check size={13} /> : <Copy size={13} />} {copied === `${template.title}:lyrics` ? 'Copiato' : 'Copia Lyrics'}</button></section>
                </article>
              ))}
            </div>
            <aside className="neural-mix-guide">
              <h3>ISOLARE LA VOCE CON NEURAL MIX (STEMS)</h3>
              <ol>
                <li>Carica sul deck il brano generato o la traccia da cui isolare la voce.</li>
                <li>Apri Neural Mix / Stems e seleziona la componente <strong>Vocals</strong> per lasciare in riproduzione la voce.</li>
                <li>Abbassa Drums, Bass e Instruments; registra o esporta l’uscita vocale secondo le opzioni disponibili nella tua versione di djay.</li>
                <li>Per un acapella pulito, usa una sorgente di buona qualità e controlla eventuali residui strumentali prima dell’esportazione.</li>
              </ol>
            </aside>
          </div>
        )}

        {view !== 'vocal' && (
          <footer className="soundpack-footer">
            <div><strong>Suoni personali</strong><span>Assegnazione dal pad scelto, in ordine</span></div>
            <label className="soundpack-slot-select">PAD
              <select value={startSlot} disabled={busy || localAction !== null} onChange={(event) => setStartSlot(Number(event.target.value))}>
                {Array.from({ length: 8 }, (_, index) => <option key={index} value={index}>{index + 1} · {padLabels[index]}</option>)}
              </select>
            </label>
            <button type="button" className="library-add-button" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15} /> Importa File Audio (WAV/MP3)</button>
            <input ref={fileInput} className="sr-only" type="file" accept=".wav,.mp3,audio/wav,audio/mpeg" multiple onChange={(event) => void importFiles(event.target.files)} />
          </footer>
        )}
        {error && <p className="music-modal-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
