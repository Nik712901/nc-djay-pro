import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Music2, Square, X, Zap } from 'lucide-react'
import { audioEngine, SAMPLER_PADS, type DeckId } from '../audio/AudioEngine'
import { MathSoundLab } from '../audio/MathSoundLab'
import type { MathVoice, PianoLayerSettings, PianoMixer, PianoNoteVoice, PianoPreset, PianoSequenceNote } from '../audio/MathSoundLab'
import type { ModalMode } from './modalModes'

interface PianoSynthModalProps {
  mode: ModalMode
  onModeChange: (mode: ModalMode) => void
  bpm: number
  activeKey: string | null
  syncDeck: DeckId
  syncPlayhead: number
  guidedPitchClasses: readonly number[]
  onAIMixLive?: () => void
  onSendToDeck?: (deck: DeckId, file: File) => Promise<void>
  onClose: () => void
}

const PRESETS: Array<{ id: PianoPreset; name: string }> = [
  { id: 'grand', name: 'Grand Piano' },
  { id: 'rhodes', name: 'Electric Rhodes' },
  { id: 'strings', name: 'Strings / Violino' },
  { id: 'brass', name: 'Tromba Brass' },
  { id: 'sax', name: 'Sax Tenore' },
  { id: 'flute', name: 'Flauto' },
  { id: 'acousticGuitar', name: 'Chitarra Acustica' },
  { id: 'electricGuitar', name: 'Chitarra Elettrica' },
  { id: 'accordion', name: 'Fisarmonica' },
  { id: 'organ', name: 'Organo Hammond' },
  { id: 'technoLead', name: 'Techno Lead' },
  { id: 'acid303', name: 'Acid 303' },
  { id: 'supersaw', name: 'SuperSaw Trance' },
  { id: 'sub808', name: 'Sub Bass 808' },
  { id: 'drumKit', name: 'Drum Kit Completo' },
]
export { PRESETS }
const ARRANGER_PARTS = ['MASTER', 'DRUMS', 'BASS', 'ACCOMP', 'LOWER', 'UPPER 1', 'UPPER 2', 'UPPER 3']
const ARRANGER_STYLES = ['INTRO 1', 'INTRO 2', 'INTRO 3', 'VAR 1', 'VAR 2', 'VAR 3', 'VAR 4', 'FILL', 'BREAK', 'ENDING'] as const
const styleFamily = (style: (typeof ARRANGER_STYLES)[number]) => style.replace(/\s+\d+$/, '')
// ===== 16-PAD REAL DRUM KIT (sostituisce i vecchi RHYTHM_PAD_LABELS) =====
const DRUM_KIT_PADS: ReadonlyArray<{ label: string; shortLabel: string; index: number; group: PadGroupId; synthParams: PadToneOptions }> = [
  // Riga 1: KICK SUB, KICK STUDIO, SNARE STUDIO, RIMSHOT
  { label: 'KICK SUB', shortLabel: 'KICK SUB', index: 0, group: 'drums', synthParams: { from: 160, to: 38, dur: 1.1, level: 1.1, attack: 0.002, hold: 0.06, type: 'sine', filterType: 'lowpass', filterFrom: 800, filterTo: 120, filterQ: 2.5 } },
  { label: 'KICK STUDIO', shortLabel: 'KICK STU', index: 1, group: 'drums', synthParams: { from: 120, to: 42, dur: 0.95, level: 1.0, attack: 0.001, hold: 0.04, type: 'triangle', filterType: 'lowpass', filterFrom: 900, filterTo: 160, filterQ: 2.2 } },
  { label: 'SNARE STUDIO', shortLabel: 'SNR STU', index: 2, group: 'drums', synthParams: { from: 220, to: 140, dur: 0.3, level: 0.85, attack: 0.001, noiseMix: 0.7, filterType: 'bandpass', filterFrom: 2200, filterTo: 1200, filterQ: 1.5 } },
  { label: 'RIMSHOT', shortLabel: 'RIMSHOT', index: 3, group: 'drums', synthParams: { from: 800, to: 400, dur: 0.18, level: 0.6, attack: 0.001, type: 'square', filterType: 'bandpass', filterFrom: 3500, filterTo: 2000, filterQ: 2 } },
  // Riga 2: CLOSED HAT, OPEN HAT, PEDAL HAT, HAND CLAP
  { label: 'CLOSED HAT', shortLabel: 'CL HAT', index: 4, group: 'drums', synthParams: { from: 12000, to: 8000, dur: 0.12, level: 0.55, attack: 0.001, type: 'square', filterType: 'highpass', filterFrom: 9000, filterTo: 7000, filterQ: 1.2 } },
  { label: 'OPEN HAT', shortLabel: 'OP HAT', index: 5, group: 'drums', synthParams: { from: 11000, to: 4000, dur: 0.45, level: 0.6, attack: 0.001, type: 'sawtooth', filterType: 'highpass', filterFrom: 8000, filterTo: 3500, filterQ: 0.9 } },
  { label: 'PEDAL HAT', shortLabel: 'PED HAT', index: 6, group: 'drums', synthParams: { from: 8000, to: 5000, dur: 0.2, level: 0.45, attack: 0.001, type: 'square', filterType: 'bandpass', filterFrom: 7000, filterTo: 4500, filterQ: 1.5 } },
  { label: 'HAND CLAP', shortLabel: 'CLAP', index: 7, group: 'drums', synthParams: { from: 0, dur: 0.45, level: 0.7, attack: 0.002, hold: 0.04, noiseOnly: true, filterType: 'bandpass', filterFrom: 1200, filterTo: 800, filterQ: 1.3 } },
  // Riga 3: HIGH TOM, MID TOM, LOW TOM, FLOOR TOM
  { label: 'HIGH TOM', shortLabel: 'HI TOM', index: 8, group: 'drums', synthParams: { from: 350, to: 140, dur: 0.7, level: 0.9, attack: 0.002, hold: 0.05, type: 'sine', filterType: 'lowpass', filterFrom: 2000, filterTo: 400, filterQ: 2 } },
  { label: 'MID TOM', shortLabel: 'MID TOM', index: 9, group: 'drums', synthParams: { from: 220, to: 100, dur: 0.85, level: 0.95, attack: 0.002, hold: 0.07, type: 'sine', filterType: 'lowpass', filterFrom: 1500, filterTo: 300, filterQ: 2.2 } },
  { label: 'LOW TOM', shortLabel: 'LOW TOM', index: 10, group: 'drums', synthParams: { from: 150, to: 70, dur: 1.0, level: 1.0, attack: 0.003, hold: 0.1, type: 'sine', filterType: 'lowpass', filterFrom: 1000, filterTo: 200, filterQ: 2.5 } },
  { label: 'FLOOR TOM', shortLabel: 'FL TOM', index: 11, group: 'drums', synthParams: { from: 100, to: 45, dur: 1.2, level: 1.05, attack: 0.004, hold: 0.15, type: 'sine', filterType: 'lowpass', filterFrom: 700, filterTo: 140, filterQ: 3 } },
  // Riga 4: CRASH, RIDE BELL, TAMBOURINE, COWBELL
  { label: 'CRASH', shortLabel: 'CRASH', index: 12, group: 'drums', synthParams: { from: 0, dur: 2.5, level: 0.5, attack: 0.002, noiseOnly: true, filterType: 'highpass', filterFrom: 5500, filterTo: 3500, filterQ: 0.7 } },
  { label: 'RIDE BELL', shortLabel: 'RIDE BL', index: 13, group: 'drums', synthParams: { from: 1800, dur: 1.8, level: 0.35, attack: 0.002, hold: 0.02, type: 'square', filterType: 'bandpass', filterFrom: 2500, filterTo: 1800, filterQ: 3, fmRatio: 2.5, fmIndex: 3 } },
  { label: 'TAMBOURINE', shortLabel: 'TAMB', index: 14, group: 'drums', synthParams: { from: 0, dur: 0.4, level: 0.5, attack: 0.001, noiseOnly: true, filterType: 'highpass', filterFrom: 6000, filterTo: 4000, filterQ: 0.8 } },
  { label: 'COWBELL', shortLabel: 'COWBELL', index: 15, group: 'drums', synthParams: { from: 850, dur: 0.55, level: 0.45, attack: 0.001, hold: 0.02, type: 'square', filterType: 'bandpass', filterFrom: 1200, filterTo: 850, filterQ: 4, fmRatio: 1.5, fmIndex: 2 } },
]

// ===== DJ PERFORMANCE FX PADS (8 pad: 2 righe × 4 colonne) =====
const DJ_FX_PADS: ReadonlyArray<{ label: string; shortLabel: string; index: number; group: PadGroupId; synthParams: PadToneOptions }> = [
  { label: 'SIREN', shortLabel: 'SIREN', index: 0, group: 'fx', synthParams: { type: 'sawtooth', from: 350, to: 950, dur: 1.4, level: 0.35, attack: 0.05, hold: 0.8, vibratoRate: 5.5, vibratoDepth: 28, filterType: 'bandpass', filterFrom: 1000, filterTo: 1800, filterQ: 1.8 } },
  { label: 'LASER', shortLabel: 'LASER', index: 1, group: 'fx', synthParams: { type: 'sawtooth', from: 2800, to: 150, dur: 0.6, level: 0.5, attack: 0.001, hold: 0.02, fmRatio: 1.4, fmIndex: 2.5, filterType: 'bandpass', filterFrom: 2600, filterTo: 500, filterQ: 2 } },
  { label: 'RISER', shortLabel: 'RISER', index: 2, group: 'fx', synthParams: { type: 'sawtooth', from: 100, to: 2000, dur: 3.0, level: 0.25, attack: 2.0, hold: 0.05, filterType: 'lowpass', filterFrom: 300, filterTo: 8000, filterQ: 2.5 } },
  { label: 'AIR HORN', shortLabel: 'AIR HORN', index: 3, group: 'fx', synthParams: { type: 'sawtooth', from: 320, dur: 1.8, level: 0.32, attack: 0.02, hold: 0.35, filterType: 'lowpass', filterFrom: 2400, filterTo: 1300, filterQ: 1.5, detune: -8, vibratoRate: 5.8, vibratoDepth: 8 } },
  { label: 'SCRATCH', shortLabel: 'SCRATCH', index: 4, group: 'fx', synthParams: { type: 'sawtooth', from: 800, to: 120, dur: 0.18, level: 0.5, attack: 0.002, hold: 0.03, filterType: 'bandpass', filterFrom: 2400, filterTo: 600, filterQ: 4.5 } },
  { label: 'VINYL STOP', shortLabel: 'VINYL ST', index: 5, group: 'fx', synthParams: { type: 'sawtooth', from: 1200, to: 40, dur: 1.2, level: 0.3, attack: 0.005, hold: 0.02, filterType: 'lowpass', filterFrom: 4000, filterTo: 100, filterQ: 2 } },
  { label: 'VOCAL HYPE', shortLabel: 'VOCAL', index: 6, group: 'fx', synthParams: { type: 'sawtooth', from: 220, dur: 2.0, level: 0.7, attack: 0.06, hold: 0.6, filterType: 'bandpass', filterFrom: 720, filterTo: 2600, filterQ: 8 } },
  { label: 'SUB IMPACT', shortLabel: 'SUB IMP', index: 7, group: 'fx', synthParams: { from: 85, to: 28, dur: 2.5, level: 1.0, attack: 0.004, hold: 0.25, type: 'sine', filterType: 'lowpass', filterFrom: 200, filterTo: 60, filterQ: 1.5 } },
]

const RHYTHM_PAD_LABELS = DRUM_KIT_PADS.map(p => p.label) // Compatibilità codice esistente

// ===== MOTORE ARRANGER MULTI-TRACCIA (4 tracce sincronizzate) =====
type ArrangerBandStyle = 'Pop Dance' | 'Ballad' | 'Latin Bossa' | 'Disco Funk' | 'Club 126' | 'Jazz Swing'
const ARRANGER_BAND_STYLES: readonly ArrangerBandStyle[] = ['Pop Dance', 'Ballad', 'Latin Bossa', 'Disco Funk', 'Club 126', 'Jazz Swing']

type ArrangerChordQuality = 'maj' | 'min' | '7' | 'maj7' | 'm7' | 'dim' | 'aug' | 'sus4' | 'sus2'
interface ArrangerChord { root: number; quality: ArrangerChordQuality }
const CHORD_INTERVALS: Record<ArrangerChordQuality, readonly number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
}

function detectArrangerChord(midis: readonly number[]): ArrangerChord | null {
  if (!midis.length) return null
  const pcs = [...new Set(midis.map((midi) => ((midi % 12) + 12) % 12))].sort((a, b) => a - b)
  if (pcs.length === 1) return { root: pcs[0], quality: 'maj' }
  const patterns: Array<[ArrangerChordQuality, readonly number[]]> = [
    ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['7', [0, 4, 7, 10]],
    ['maj', [0, 4, 7]], ['min', [0, 3, 7]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]],
  ]
  let best: ArrangerChord = { root: pcs[0], quality: 'maj' }
  let bestScore = -Infinity
  for (const root of pcs) {
    const normalized = pcs.map((pc) => (pc - root + 12) % 12)
    for (const [quality, intervals] of patterns) {
      const matched = intervals.filter((interval) => normalized.includes(interval)).length
      const extra = normalized.length - matched
      const missing = intervals.length - matched
      const coverage = matched / intervals.length
      const exact = extra === 0 && missing === 0 ? 4 : 0
      const rootBonus = root === pcs[0] ? 1.2 : 0
      const specificity = intervals.length * 0.25
      const score = matched * 3 - extra * 3.2 - missing * 2.5 + coverage + exact + rootBonus + specificity
      if (score > bestScore) {
        bestScore = score
        best = { root, quality }
      }
    }
  }
  return best
}

// Voicing reale con rivolti e condotta delle parti morbida (center/min/max in MIDI).
function buildChordVoicing(chord: ArrangerChord, previous: readonly number[] | undefined, center: number, minMidi: number, maxMidi: number): number[] {
  const intervals = CHORD_INTERVALS[chord.quality]
  let best: number[] = []
  let bestScore = Infinity
  for (let base = 36; base <= 72; base++) {
    if ((((base % 12) + 12) % 12) !== chord.root) continue
    for (let inversion = 0; inversion < intervals.length; inversion++) {
      const notes = intervals.map((interval, index) => base + interval + (index < inversion ? 12 : 0)).sort((a, b) => a - b)
      if (notes[0] < minMidi || notes[notes.length - 1] > maxMidi) continue
      const average = notes.reduce((sum, note) => sum + note, 0) / notes.length
      let score = Math.abs(average - center) * 0.45
      if (previous && previous.length) {
        const count = Math.min(previous.length, notes.length)
        for (let index = 0; index < count; index++) score += Math.abs(previous[index] - notes[index]) * 0.85
        score += Math.abs(previous.length - notes.length) * 1.5
      }
      if (inversion > 0) score += inversion * 0.15
      if (score < bestScore) {
        bestScore = score
        best = notes
      }
    }
  }
  if (best.length) return best
  return intervals.map((interval) => Math.max(minMidi, Math.min(maxMidi, 48 + chord.root + interval)))
}

type ArrangerHit = readonly [step: number, level: number]
type ArrangerBassHit = readonly [step: number, degree: number, level: number]
interface ArrangerStyleDef {
  bpm: number
  swing: number
  compVoice: MathVoice
  compStrum: number
  padTrim: number
  kick: readonly ArrangerHit[]
  snare?: readonly ArrangerHit[]
  clap?: readonly ArrangerHit[]
  hat?: readonly ArrangerHit[]
  openHat?: readonly ArrangerHit[]
  perc?: readonly { voice: MathVoice; hits: readonly ArrangerHit[] }[]
  bass: readonly ArrangerBassHit[]
  comp: readonly ArrangerHit[]
}
const fullHats = (level: number): ArrangerHit[] => Array.from({ length: 16 }, (_, step) => [
  step,
  step % 4 === 0 ? level : step % 2 === 0 ? level * 0.72 : level * 0.42,
] as const)

const ARRANGER_STYLE_DEFS: Record<ArrangerBandStyle, ArrangerStyleDef> = {
  'Pop Dance': {
    bpm: 124, swing: 0, compVoice: 'pluck', compStrum: 0.006, padTrim: 0.66,
    kick: [[0, 1], [4, 0.95], [8, 1], [12, 0.95], [14, 0.34]],
    clap: [[4, 0.9], [12, 0.95]],
    snare: [[4, 0.34], [12, 0.38]],
    hat: fullHats(0.62),
    openHat: [[2, 0.55], [6, 0.6], [10, 0.55], [14, 0.6]],
    bass: [[0, 0, 0.9], [2, 0, 0.55], [3, 0, 0.5], [6, 2, 0.6], [8, 0, 0.86], [10, 1, 0.55], [11, 0, 0.5], [14, 2, 0.6]],
    comp: [[0, 0.72], [3, 0.45], [6, 0.58], [10, 0.68], [13, 0.48]],
  },
  Ballad: {
    bpm: 72, swing: 0, compVoice: 'pluck', compStrum: 0.012, padTrim: 0.92,
    kick: [[0, 0.78], [8, 0.68], [11, 0.32]],
    snare: [[4, 0.26], [12, 0.3]],
    perc: [{ voice: 'brush', hits: [[4, 0.34], [7, 0.16], [12, 0.36]] }],
    hat: [[0, 0.18], [2, 0.26], [4, 0.18], [6, 0.26], [8, 0.18], [10, 0.26], [12, 0.18], [14, 0.26]],
    openHat: [[14, 0.2]],
    bass: [[0, 0, 0.72], [6, 1, 0.42], [8, 0, 0.62], [12, 2, 0.4], [14, 1, 0.38]],
    comp: [[0, 0.62], [6, 0.45], [10, 0.52], [12, 0.36]],
  },
  'Latin Bossa': {
    bpm: 108, swing: 0.12, compVoice: 'clav', compStrum: 0.004, padTrim: 0.56,
    kick: [[0, 0.65], [3, 0.42], [8, 0.62], [11, 0.42]],
    snare: [[4, 0.2], [12, 0.24]],
    hat: fullHats(0.36),
    openHat: [[6, 0.22], [14, 0.24]],
    perc: [
      { voice: 'shaker', hits: Array.from({ length: 16 }, (_, step) => [step, step % 2 === 0 ? 0.36 : 0.22] as const) },
      { voice: 'conga', hits: [[3, 0.44], [6, 0.32], [11, 0.46], [14, 0.3]] },
    ],
    bass: [[0, 0, 0.72], [3, 0, 0.5], [6, 1, 0.52], [8, 0, 0.66], [10, 1, 0.45], [13, 2, 0.52]],
    comp: [[0, 0.62], [3, 0.42], [6, 0.54], [10, 0.6], [13, 0.44]],
  },
  'Disco Funk': {
    bpm: 116, swing: 0.08, compVoice: 'clav', compStrum: 0.005, padTrim: 0.44,
    kick: [[0, 0.95], [3, 0.48], [6, 0.8], [8, 0.9], [10, 0.5], [13, 0.72]],
    snare: [[4, 0.82], [7, 0.16], [12, 0.86], [15, 0.2]],
    clap: [[4, 0.5], [12, 0.55]],
    hat: fullHats(0.66),
    openHat: [[2, 0.6], [6, 0.55], [10, 0.6], [14, 0.58]],
    bass: [[0, 0, 0.9], [2, 2, 0.52], [3, 1, 0.48], [5, 0, 0.44], [6, 2, 0.58], [8, 0, 0.86], [10, 1, 0.52], [11, 2, 0.5], [13, 0, 0.44], [14, 2, 0.55]],
    comp: [[2, 0.55], [3, 0.4], [6, 0.5], [7, 0.36], [10, 0.56], [11, 0.4], [14, 0.48]],
  },
  'Club 126': {
    bpm: 126, swing: 0, compVoice: 'pluck', compStrum: 0.003, padTrim: 0.5,
    kick: [[0, 1], [4, 0.98], [8, 1], [12, 0.98]],
    clap: [[4, 0.95], [12, 1]],
    snare: [[4, 0.22], [12, 0.22]],
    hat: fullHats(0.6),
    openHat: [[2, 0.62], [6, 0.66], [10, 0.62], [14, 0.66]],
    bass: [[0, 0, 0.6], [1, 0, 0.55], [3, 2, 0.5], [5, 0, 0.55], [7, 1, 0.5], [9, 0, 0.55], [11, 2, 0.5], [13, 0, 0.55], [15, 1, 0.5]],
    comp: [[2, 0.54], [6, 0.58], [10, 0.54], [14, 0.58]],
  },
  'Jazz Swing': {
    bpm: 132, swing: 0.55, compVoice: 'pluck', compStrum: 0.008, padTrim: 0.4,
    kick: [[0, 0.34], [4, 0.38], [8, 0.34], [12, 0.38]],
    snare: [[4, 0.26], [7, 0.18], [12, 0.28], [15, 0.2]],
    hat: [[0, 0.42], [2, 0.27], [4, 0.42], [6, 0.27], [8, 0.42], [10, 0.27], [12, 0.42], [14, 0.27]],
    openHat: [[6, 0.2], [14, 0.2]],
    perc: [{ voice: 'brush', hits: [[0, 0.26], [2, 0.18], [8, 0.26], [10, 0.18]] }],
    bass: [[0, 0, 0.78], [2, 1, 0.52], [4, 2, 0.55], [6, 1, 0.48], [8, 0, 0.74], [10, 1, 0.52], [12, 2, 0.55], [14, 0, 0.48]],
    comp: [[0, 0.35], [3, 0.56], [6, 0.5], [8, 0.35], [11, 0.56], [14, 0.5]],
  },
}

// Tappeto archi caldo sintetizzato (saw detunate + filtro passa-basso con LFO lento).
interface WarmPadHandle {
  naturalEnd: number
  fadeOut: (at: number, seconds?: number) => void
}
function startWarmStringsPad(context: BaseAudioContext, destination: AudioNode, midis: readonly number[], when: number, holdSeconds: number, level: number): WarmPadHandle {
  const safeWhen = Math.max(context.currentTime, when)
  const hold = Math.max(0.4, holdSeconds)
  const out = context.createGain()
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(950, safeWhen)
  filter.frequency.linearRampToValueAtTime(1450, safeWhen + Math.min(2.4, hold * 0.6))
  filter.Q.setValueAtTime(0.6, safeWhen)
  const lfo = context.createOscillator()
  const lfoGain = context.createGain()
  lfo.type = 'sine'
  lfo.frequency.setValueAtTime(0.16, safeWhen)
  lfoGain.gain.setValueAtTime(140, safeWhen)
  lfo.connect(lfoGain)
  lfoGain.connect(filter.frequency)
  const peak = Math.max(0.12, Math.min(1, level)) * 0.42
  const attackEnd = safeWhen + 0.34
  const releaseStart = safeWhen + Math.max(0.42, hold - 0.12)
  out.gain.setValueAtTime(0.0001, safeWhen)
  out.gain.exponentialRampToValueAtTime(peak, attackEnd)
  out.gain.setValueAtTime(peak, releaseStart)
  out.gain.exponentialRampToValueAtTime(0.0001, releaseStart + 0.6)
  filter.connect(out)
  out.connect(destination)
  const nodes: AudioNode[] = [filter, out, lfo, lfoGain]
  const oscillators: OscillatorNode[] = []
  const noteGainValue = 0.2 / Math.sqrt(Math.max(1, midis.length))
  for (const midi of midis) {
    const frequency = 440 * Math.pow(2, (midi - 69) / 12)
    const noteGain = context.createGain()
    noteGain.gain.setValueAtTime(noteGainValue, safeWhen)
    noteGain.connect(filter)
    nodes.push(noteGain)
    for (const detune of [-7, 6]) {
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(frequency, safeWhen)
      osc.detune.setValueAtTime(detune, safeWhen)
      osc.connect(noteGain)
      osc.start(safeWhen)
      osc.stop(safeWhen + hold + 0.7)
      oscillators.push(osc)
    }
  }
  lfo.start(safeWhen)
  lfo.stop(safeWhen + hold + 0.72)
  const naturalEnd = safeWhen + hold + 0.75
  lfo.onended = () => {
    for (const node of nodes) {
      try {
        node.disconnect()
      } catch {
        // nodo già scollegato
      }
    }
  }
  return {
    naturalEnd,
    fadeOut: (at: number, seconds = 0.2) => {
      const startAt = Math.max(context.currentTime, at)
      const fade = Math.max(0.04, seconds)
      const endAt = Math.min(naturalEnd, startAt + fade)
      try {
        const current = Math.max(0.0001, out.gain.value)
        out.gain.cancelScheduledValues(startAt)
        out.gain.setValueAtTime(current, startAt)
        out.gain.exponentialRampToValueAtTime(0.0001, endAt)
      } catch {
        // parametro già in chiusura
      }
      for (const osc of oscillators) {
        try {
          osc.stop(endAt + 0.04)
        } catch {
          // già fermo
        }
      }
      try {
        lfo.stop(endAt + 0.04)
      } catch {
        // già fermo
      }
    },
  }
}

interface ArrangerEngineHandle {
  context: AudioContext
  buses: { drums: GainNode; bass: GainNode; accomp: GainNode; lower: GainNode }
  timer: number
}

function SynthKnob({ label, value, min, max, step, format, onChange }: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (value: number) => void
}) {
  const [dragging, setDragging] = useState(false)
  const startRef = useRef({ y: 0, value: 0 })
  const pct = (value - min) / (max - min)
  const angle = pct * 270 - 135

  const handlePointerDown = (event: React.PointerEvent) => {
    event.preventDefault()
    setDragging(true)
    startRef.current = { y: event.clientY, value }
  }

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!dragging) return
    const delta = (startRef.current.y - event.clientY) * 0.01
    const next = Math.min(max, Math.max(min, startRef.current.value + delta * (max - min)))
    onChange(next)
  }

  return (
    <div className="flex h-auto w-full min-w-0 flex-col items-center gap-1">
      <div
        className="synth-knob-wrap"
        style={{ '--angle': angle + 'deg', '--pct': String(pct) } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onBlur={() => setDragging(false)}
        role="slider"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={label}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { event.preventDefault(); onChange(Math.min(max, value + step)) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { event.preventDefault(); onChange(Math.max(min, value - step)) }
        }}
      >
        <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="sr-only" aria-label={label} />
        <div className="synth-knob-body" />
        <div className="synth-knob-needle" style={{ transform: `rotate(${angle}deg)` }} />
        <div className="synth-knob-cap" />
      </div>
      <div className="text-[7px] text-zinc-400 uppercase tracking-wider">{label}</div>
      <div className="text-[8px] font-mono text-amber-300">{format(value)}</div>
    </div>
  )
}

const KEYBOARD_OFFSETS: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6,
  KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12,
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const BLACK_NOTES = new Set([1, 3, 6, 8, 10])
const WHITE_NOTES = new Set([0, 2, 4, 5, 7, 9, 11])

function noteLabel(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
}

function whiteKeyIndex(midi: number, baseMidi: number): number {
  let count = 0
  for (let note = baseMidi; note < midi; note++) {
    if (WHITE_NOTES.has(note % 12)) count++
  }
  return count
}

interface ArrangerVerticalFaderProps {
  label: string
  value: number
  onChange: (value: number) => void
}
function ArrangerVerticalFader({ label, value, onChange }: ArrangerVerticalFaderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const safeValue = Math.min(1, Math.max(0, value))

  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    const next = Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height))
    onChange(Math.round(next * 100) / 100)
  }

  return (
    <div className="hardware-vfader" aria-label={`Fader ${label}`}>
      <span>{label}</span>
      <div ref={trackRef} className="arranger-vfader-track" role="slider" tabIndex={0} aria-label={`Fader ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(safeValue * 100)} aria-valuetext={`${Math.round(safeValue * 100)}%`} onPointerDown={(event) => {
        event.preventDefault()
        draggingRef.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        updateFromClientY(event.clientY)
      }} onPointerMove={(event) => {
        if (draggingRef.current) updateFromClientY(event.clientY)
      }} onPointerUp={() => { draggingRef.current = false }} onPointerCancel={() => { draggingRef.current = false }} onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { event.preventDefault(); onChange(Math.min(1, Math.round((safeValue + 0.01) * 100) / 100)) }
        if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { event.preventDefault(); onChange(Math.max(0, Math.round((safeValue - 0.01) * 100) / 100)) }
        if (event.key === 'Home') { event.preventDefault(); onChange(1) }
        if (event.key === 'End') { event.preventDefault(); onChange(0) }
      }}
      >
        <div className="arranger-vfader-cap" style={{ bottom: `calc(${safeValue * 100}% - ${safeValue * 10}px)` }} />
      </div>
      <output>{Math.round(safeValue * 100)}%</output>
    </div>
  )
}

// ===== RUOTE ESPRESSIVE 3D (PITCH BEND / MODULATION) CON RITORNO AUTOMATICO AL CENTRO =====
interface PerformanceWheelProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  springTo?: number
  format: (value: number) => string
}
function PerformanceWheel({ label, value, min, max, step, onChange, springTo, format }: PerformanceWheelProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const snap = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw))
    const stepped = Math.round((clamped - min) / step) * step + min
    return Math.max(min, Math.min(max, Number(stepped.toFixed(4))))
  }
  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    if (rect.height <= 0) return
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height))
    onChange(snap(min + norm * (max - min)))
  }
  const release = () => {
    if (!draggingRef.current) return
    draggingRef.current = false
    if (springTo !== undefined) onChange(springTo)
  }
  const norm = Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min)))
  return (
    <div className="hardware-joystick perf-wheel-box w-full overflow-hidden">
      <label>{label} <output>{format(value)}</output></label>
      <div
        ref={trackRef}
        className={`perf-wheel ${draggingRef.current ? 'grabbing' : ''}`}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(2))}
        aria-valuetext={format(value)}
        onPointerDown={(event) => {
          event.preventDefault()
          draggingRef.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          updateFromClientY(event.clientY)
        }}
        onPointerMove={(event) => { if (draggingRef.current) updateFromClientY(event.clientY) }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { event.preventDefault(); onChange(snap(value + step * 4)) }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { event.preventDefault(); onChange(snap(value - step * 4)) }
          else if (event.key === 'Home') { event.preventDefault(); onChange(springTo ?? min) }
        }}
        onKeyUp={(event) => {
          if (springTo !== undefined && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) onChange(springTo)
        }}
      >
        <span className="perf-wheel-well" aria-hidden="true" />
        <span className="perf-wheel-rim" aria-hidden="true" />
        <span className="perf-wheel-drum" style={{ backgroundPositionY: `${Math.round(norm * 46)}px` }} aria-hidden="true" />
        <span className="perf-wheel-glint" style={{ top: `calc(${(1 - norm) * 100}% - 2px)` }} aria-hidden="true" />
      </div>
    </div>
  )
}

// ===== FADER METALLICO 3D MASTER PA EQ =====
interface PaEqFaderProps {
  band: 'low' | 'mid' | 'high'
  value: number
  onChange: (value: number) => void
}
function PaEqFader({ band, value, onChange }: PaEqFaderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const snap = (raw: number) => Math.max(-12, Math.min(12, Math.round(raw)))
  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    if (rect.height <= 0) return
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height))
    onChange(snap(-12 + norm * 24))
  }
  const norm = Math.max(0, Math.min(1, (value + 12) / 24))
  return (
    <div className={`arranger-pa-band pa-eq-fader ${value !== 0 ? 'boost' : ''}`}>
      <span>{band.toUpperCase()}</span>
      <div
        ref={trackRef}
        className="pa-fader-track"
        role="slider"
        tabIndex={0}
        aria-label={`Master PA EQ ${band}`}
        aria-valuemin={-12}
        aria-valuemax={12}
        aria-valuenow={value}
        aria-valuetext={`${value > 0 ? '+' : ''}${value} dB`}
        onPointerDown={(event) => {
          event.preventDefault()
          draggingRef.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          updateFromClientY(event.clientY)
        }}
        onPointerMove={(event) => { if (draggingRef.current) updateFromClientY(event.clientY) }}
        onPointerUp={() => { draggingRef.current = false }}
        onPointerCancel={() => { draggingRef.current = false }}
        onLostPointerCapture={() => { draggingRef.current = false }}
        onDoubleClick={() => onChange(0)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { event.preventDefault(); onChange(snap(value + 1)) }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { event.preventDefault(); onChange(snap(value - 1)) }
          else if (event.key === 'Home' || event.key === '0') { event.preventDefault(); onChange(0) }
        }}
      >
        <span className="pa-fader-rail" aria-hidden="true" />
        <span className="pa-fader-zero" aria-hidden="true" />
        <span className="pa-fader-cap" style={{ bottom: `calc(${norm * 100}% - 7px)` }} aria-hidden="true" />
      </div>
      <output>{value > 0 ? `+${value}` : value} dB</output>
    </div>
  )
}

type PartControlId = 'drums' | 'bass' | 'chord' | 'pad'
const PART_CONTROLS: ReadonlyArray<{ id: PartControlId; label: string; bus: keyof ArrangerEngineHandle['buses'] }> = [
  { id: 'drums', label: 'DRUMS', bus: 'drums' },
  { id: 'bass', label: 'BASS', bus: 'bass' },
  { id: 'chord', label: 'CHORD', bus: 'accomp' },
  { id: 'pad', label: 'PAD', bus: 'lower' },
]

const PRESETS_MAP: Record<PianoPreset, string> = {
  grand: 'Grand Piano', rhodes: 'Electric Rhodes', strings: 'Strings / Violino', brass: 'Tromba Brass',
  sax: 'Sax Tenore', flute: 'Flauto', acousticGuitar: 'Chitarra Acustica', electricGuitar: 'Chitarra Elettrica',
  accordion: 'Fisarmonica', organ: 'Organo Hammond', technoLead: 'Techno Lead', acid303: 'Acid 303',
  supersaw: 'SuperSaw Trance', sub808: 'Sub Bass 808', drumKit: 'Drum Kit Completo',
}

// Timbri orchestrali & synth cliccabili: 13 pulsanti su 2 righe compatte (7 + 6).
const TIMBRE_BUTTONS: Array<{ preset: PianoPreset; label: string; gradient: string }> = [
  { preset: 'grand', label: 'Piano', gradient: 'linear-gradient(135deg, #1a1a2e 0%, #151524 100%)' },
  { preset: 'rhodes', label: 'Rhodes', gradient: 'linear-gradient(135deg, #2d1b1b 0%, #251512 100%)' },
  { preset: 'sax', label: 'Sax Ten.', gradient: 'linear-gradient(135deg, #3d2f1f 0%, #35281a 100%)' },
  { preset: 'brass', label: 'Tromba', gradient: 'linear-gradient(135deg, #5a2f3f 0%, #482a35 100%)' },
  { preset: 'strings', label: 'Strings', gradient: 'linear-gradient(135deg, #1f3a5f 0%, #18324a 100%)' },
  { preset: 'acousticGuitar', label: 'Chitarra', gradient: 'linear-gradient(135deg, #4a2c2c 0%, #3d2424 100%)' },
  { preset: 'accordion', label: 'Fisarmonica', gradient: 'linear-gradient(135deg, #3d3f2f 0%, #35382b 100%)' },
  { preset: 'flute', label: 'Flauto', gradient: 'linear-gradient(135deg, #2f4a5f 0%, #284258 100%)' },
  { preset: 'organ', label: 'Organo', gradient: 'linear-gradient(135deg, #5a3a1f 0%, #4a321a 100%)' },
  { preset: 'acid303', label: 'Acid 303', gradient: 'linear-gradient(135deg, #1f2a4f 0%, #18254a 100%)' },
  { preset: 'supersaw', label: 'SuperSaw', gradient: 'linear-gradient(135deg, #3a1f4f 0%, #2d1a4a 100%)' },
  { preset: 'sub808', label: 'Sub 808', gradient: 'linear-gradient(135deg, #1f3a3a 0%, #183535 100%)' },
  { preset: 'drumKit', label: 'Drum Kit', gradient: 'linear-gradient(135deg, #3d2f2f 0%, #352828 100%)' },
]

const SCOPE_MODES = [
  { id: 'neon', label: 'ONDA NEON' },
  { id: 'spectrum', label: 'SPETTRO LED' },
  { id: 'lissajous', label: 'LISSAJOUS' },
  { id: 'dual', label: 'DOPPIA ONDA' },
] as const
type ScopeMode = (typeof SCOPE_MODES)[number]['id']

// Touch Strip verticale stile Pioneer DJS-1000: 18 LED graduati, 3 modalità e rullate ritmiche.
type TouchStripMode = 'repeat' | 'filter' | 'pitch'
type RollDivision = '8' | '16' | '32'
const TOUCH_STRIP_SEGMENTS = 18
const TOUCH_STRIP_CUTOFF_MIN = 120
const TOUCH_STRIP_CUTOFF_MAX = 16000
const stripNormToCutoff = (norm: number) => TOUCH_STRIP_CUTOFF_MIN * Math.pow(TOUCH_STRIP_CUTOFF_MAX / TOUCH_STRIP_CUTOFF_MIN, Math.max(0, Math.min(1, norm)))
const cutoffToStripNorm = (hz: number) => Math.max(0, Math.min(1, Math.log(Math.max(TOUCH_STRIP_CUTOFF_MIN, hz) / TOUCH_STRIP_CUTOFF_MIN) / Math.log(TOUCH_STRIP_CUTOFF_MAX / TOUCH_STRIP_CUTOFF_MIN)))
const ROLL_DIVISION_BEATS: Record<RollDivision, number> = { '8': 0.5, '16': 0.25, '32': 0.125 }

interface ActiveVoiceGroup {
  midis: number[]
  voices: PianoNoteVoice[]
  voiceMidis: number[]
  voiceOrder: number[]
  trigger?: number
}

interface SustainedVoiceEntry {
  voice: PianoNoteVoice
  midi: number
  createdAt: number
}

interface VocoderChain {
  input: GainNode
  mixerInput: BiquadFilterNode
  dry: GainNode
  wet: GainNode
  carrier: OscillatorNode
  nodes: AudioNode[]
}

// ===== TEMI PALCO / ILLUMINAZIONE NOTTURNA =====
type ArrangerTheme = 'gold' | 'neon' | 'emerald' | 'ruby'
const ARRANGER_THEMES: ReadonlyArray<{ id: ArrangerTheme; label: string }> = [
  { id: 'gold', label: 'GOLD STUDIO' },
  { id: 'neon', label: 'NEON NIGHT' },
  { id: 'emerald', label: 'EMERALD KORG' },
  { id: 'ruby', label: 'RUBY STAGE' },
]
const ARRANGER_THEME_STORAGE_KEY = 'nc-arranger-stage-theme'

// ===== SCALE RAPIDE (KEY / SCALE) =====
type ScaleMode = 'Major' | 'Minor' | 'Dorian' | 'Phrygian' | 'Lydian' | 'Mixolydian' | 'Locrian' | 'Harmonic Minor' | 'Pentatonic Major' | 'Pentatonic Minor' | 'Blues'
const SCALE_INTERVALS: Record<ScaleMode, readonly number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  Locrian: [0, 1, 3, 5, 6, 8, 10],
  'Harmonic Minor': [0, 2, 3, 5, 7, 8, 11],
  'Pentatonic Major': [0, 2, 4, 7, 9],
  'Pentatonic Minor': [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
}
const SCALE_MODES = Object.keys(SCALE_INTERVALS) as ScaleMode[]
const CHORD_QUALITY_SUFFIX: Record<ArrangerChordQuality, string> = { maj: '', min: 'm', '7': '7', maj7: 'maj7', m7: 'm7', dim: 'dim', aug: 'aug', sus4: 'sus4', sus2: 'sus2' }
const arrangerChordLabel = (chord: ArrangerChord) => `${NOTE_NAMES[chord.root]}${CHORD_QUALITY_SUFFIX[chord.quality]}`

// ===== 16 PERFORMANCE PADS MPC: GRUPPI RGB + CAMPIONI COMPLETI SINTETIZZATI OFFLINE =====
type PadGroupId = 'drums' | 'bass' | 'fx' | 'gold'
const PAD_GROUP_BY_INDEX: readonly PadGroupId[] = [
  // Drum Kit (16 pad)
  'drums', 'drums', 'drums', 'drums', 'drums', 'drums', 'drums', 'drums',
  'drums', 'drums', 'drums', 'drums', 'drums', 'drums', 'drums', 'drums',
  // DJ FX (8 pad)
  'fx', 'fx', 'fx', 'fx', 'fx', 'fx', 'fx', 'fx',
]
const PAD_GLOW_COLORS: readonly string[] = [
  // Drum Kit - Warm/Orange/Red tones
  '#ff6b35', '#ff8c42', '#ff4d3a', '#ff3333',
  '#22d3ee', '#0891b2', '#06b6d4', '#e879f9',
  '#fbbf24', '#f59e0b', '#d97706', '#b45309',
  '#a78bfa', '#8b5cf6', '#f472b6', '#ec4899',
  // DJ FX - Neon/Cyan/Magenta
  '#ff006e', '#3a86ff', '#06ffa5', '#fb5607',
  '#ffbe0b', '#8338ec', '#ff006e', '#3a86ff',
]
const PAD_SAMPLE_DURATIONS: readonly number[] = [
  // Drum Kit
  1.2, 1.0, 0.9, 0.3,
  0.18, 0.5, 0.25, 0.5,
  0.8, 1.0, 1.2, 1.4,
  2.5, 1.8, 0.4, 0.6,
  // DJ FX
  1.5, 0.7, 3.2, 2.0,
  0.25, 1.3, 2.2, 2.8,
]
const padGlowStyle = (index: number): React.CSSProperties => {
  const color = PAD_GLOW_COLORS[index % PAD_GLOW_COLORS.length]
  const hex = color.replace('#', '')
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return { '--pad-glow': color, '--pad-rgb': `${r}, ${g}, ${b}` } as React.CSSProperties
}
const OCTAPAD_PADS: ReadonlyArray<{ label: string; index: number }> = [
  { label: 'KICK SUB', index: 0 },
  { label: 'KICK STU', index: 1 },
  { label: 'SNARE', index: 2 },
  { label: 'RIMSHOT', index: 3 },
  { label: 'CL HAT', index: 4 },
  { label: 'OP HAT', index: 5 },
  { label: 'PED HAT', index: 6 },
  { label: 'CLAP', index: 7 },
]

interface PadToneOptions {
  type?: OscillatorType
  from: number
  to?: number
  t0?: number
  dur: number
  level: number
  attack?: number
  hold?: number
  pan?: number
  detune?: number
  filterType?: BiquadFilterType
  filterFrom?: number
  filterTo?: number
  filterQ?: number
  vibratoRate?: number
  vibratoDepth?: number
  fmRatio?: number
  fmIndex?: number
  noiseMix?: number
  noiseOnly?: boolean
}

// Render offline di un one-shot completo (attacco, corpo, coda, stratificazione) per ogni pad: nessun bip tronco.
function renderPerformancePadSample(index: number, sampleRate = 44100): Promise<AudioBuffer> {
  const duration = PAD_SAMPLE_DURATIONS[index] ?? 1.5
  const ctx = new OfflineAudioContext(2, Math.ceil(sampleRate * duration), sampleRate)
  const master = ctx.createGain()
  master.gain.value = 0.78
  const glue = ctx.createDynamicsCompressor()
  glue.threshold.value = -12
  glue.knee.value = 14
  glue.ratio.value = 4
  glue.attack.value = 0.003
  glue.release.value = 0.16
  const shaper = ctx.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    curve[i] = Math.tanh(x * 1.25) * 0.92
  }
  shaper.curve = curve
  shaper.oversample = '2x'
  master.connect(glue)
  glue.connect(shaper)
  shaper.connect(ctx.destination)

  const noiseBuffer = (seconds: number) => {
    const length = Math.max(1, Math.ceil(sampleRate * seconds))
    const buffer = ctx.createBuffer(1, length, sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }
  const noise = (t0: number, seconds: number, level: number, filterType: BiquadFilterType, freqStart: number, freqEnd: number, q = 0.8, attack = 0.002, hold = 0, pan = 0) => {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(seconds)
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    const f0 = Math.max(20, freqStart)
    const f1 = Math.max(20, freqEnd)
    filter.frequency.setValueAtTime(f0, t0)
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, t0 + seconds)
    const gain = ctx.createGain()
    const peak = Math.max(0.0003, level)
    const end = t0 + seconds
    const attackEnd = t0 + Math.min(Math.max(0.001, attack), seconds * 0.6)
    const decayStart = Math.min(end - 0.005, Math.max(attackEnd + 0.002, attackEnd + hold))
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(peak, attackEnd)
    gain.gain.setValueAtTime(peak, decayStart)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    const panner = ctx.createStereoPanner()
    panner.pan.value = pan
    src.connect(filter)
    filter.connect(gain)
    gain.connect(panner)
    panner.connect(master)
    src.start(t0)
    src.stop(end + 0.02)
  }
  const tone = (options: PadToneOptions) => {
    const t0 = options.t0 ?? 0
    const dur = Math.max(0.02, options.dur)
    const attack = Math.max(0.001, options.attack ?? 0.004)
    const hold = Math.max(0, options.hold ?? dur * 0.3)
    const from = Math.max(10, options.from)
    const to = Math.max(10, options.to ?? options.from)
    const osc = ctx.createOscillator()
    osc.type = options.type ?? 'sine'
    osc.frequency.setValueAtTime(from, t0)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur)
    if (options.detune) osc.detune.setValueAtTime(options.detune, t0)
    let tail: AudioNode = osc
    if (options.filterType) {
      const filter = ctx.createBiquadFilter()
      filter.type = options.filterType
      filter.Q.value = options.filterQ ?? 0.9
      const fFrom = Math.max(20, options.filterFrom ?? from)
      const fTo = Math.max(20, options.filterTo ?? fFrom)
      filter.frequency.setValueAtTime(fFrom, t0)
      if (fTo !== fFrom) filter.frequency.exponentialRampToValueAtTime(fTo, t0 + dur)
      tail.connect(filter)
      tail = filter
    }
    const gain = ctx.createGain()
    const peak = Math.max(0.0003, options.level)
    const attackEnd = t0 + Math.min(attack, dur * 0.5)
    const holdEnd = Math.max(attackEnd + 0.002, Math.min(t0 + dur * 0.82, attackEnd + hold))
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(peak, attackEnd)
    gain.gain.setValueAtTime(peak, holdEnd)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    const panner = ctx.createStereoPanner()
    panner.pan.value = options.pan ?? 0
    tail.connect(gain)
    gain.connect(panner)
    panner.connect(master)
    osc.start(t0)
    osc.stop(t0 + dur + 0.03)
    if (options.vibratoRate && options.vibratoDepth) {
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(options.vibratoRate, t0)
      const lfoGain = ctx.createGain()
      lfoGain.gain.setValueAtTime(options.vibratoDepth, t0)
      lfo.connect(lfoGain)
      lfoGain.connect(osc.detune)
      lfo.start(t0)
      lfo.stop(t0 + dur + 0.03)
    }
    if (options.fmRatio && options.fmIndex) {
      const mod = ctx.createOscillator()
      mod.type = 'sine'
      mod.frequency.setValueAtTime(from * options.fmRatio, t0)
      if (to !== from) mod.frequency.exponentialRampToValueAtTime(to * options.fmRatio, t0 + dur)
      const modGain = ctx.createGain()
      modGain.gain.setValueAtTime(from * options.fmIndex, t0)
      if (to !== from) modGain.gain.exponentialRampToValueAtTime(Math.max(1, to * options.fmIndex), t0 + dur)
      mod.connect(modGain)
      modGain.connect(osc.frequency)
      mod.start(t0)
      mod.stop(t0 + dur + 0.03)
    }
  }
  const vowel = (t0: number, dur: number, frequency: number, formants: Array<[number, number]>, level: number, pan = 0) => {
    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, t0)
    out.gain.exponentialRampToValueAtTime(level, t0 + 0.06)
    out.gain.setValueAtTime(level, t0 + Math.min(dur * 0.7, 0.55))
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    const panner = ctx.createStereoPanner()
    panner.pan.value = pan
    out.connect(panner)
    panner.connect(master)
    for (const [formantIndex, [freq, q]] of formants.entries()) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(freq, t0)
      filter.Q.setValueAtTime(q, t0)
      const g = ctx.createGain()
      g.gain.value = 1.6 / (formantIndex + 1)
      filter.connect(g)
      g.connect(out)
      for (const detune of [-6, 7]) {
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(frequency, t0)
        osc.detune.setValueAtTime(detune + formantIndex * 2, t0)
        const lfo = ctx.createOscillator()
        lfo.frequency.value = 5.4 + formantIndex * 0.13
        const lfoGain = ctx.createGain()
        lfoGain.gain.value = 11
        lfo.connect(lfoGain)
        lfoGain.connect(osc.detune)
        lfo.start(t0)
        lfo.stop(t0 + dur + 0.03)
        osc.connect(filter)
        osc.start(t0)
        osc.stop(t0 + dur + 0.03)
      }
    }
  }

  switch (index) {
    // ===== DRUM KIT (0-15) =====
    case 0: // KICK SUB: sub profondo 808-style
      tone({ from: 160, to: 38, dur: 1.1, level: 1.1, attack: 0.002, hold: 0.06, type: 'sine', filterType: 'lowpass', filterFrom: 800, filterTo: 120, filterQ: 2.5 })
      tone({ type: 'triangle', from: 280, to: 55, dur: 0.15, level: 0.4, attack: 0.001 })
      noise(0, 0.03, 0.25, 'highpass', 2200, 1400, 0.8, 0.001)
      break
    case 1: // KICK STUDIO: kick punchy da studio
      tone({ from: 120, to: 42, dur: 0.95, level: 1.0, attack: 0.001, hold: 0.04, type: 'triangle', filterType: 'lowpass', filterFrom: 900, filterTo: 160, filterQ: 2.2 })
      tone({ from: 80, to: 35, dur: 1.0, level: 0.6, attack: 0.003, hold: 0.08, type: 'sine' })
      noise(0, 0.025, 0.2, 'bandpass', 3500, 2200, 1.2, 0.001)
      break
    case 2: // SNARE STUDIO: snare professionale con corpo e risonanza
      noise(0, 0.35, 0.7, 'bandpass', 2000, 1100, 1.5, 0.001, 0.02, -0.05)
      noise(0, 0.25, 0.45, 'highpass', 4800, 3500, 0.7, 0.001, 0.01, 0.1)
      tone({ type: 'triangle', from: 220, to: 140, dur: 0.25, level: 0.7, attack: 0.001 })
      tone({ from: 330, to: 180, dur: 0.14, level: 0.35, attack: 0.001 })
      noise(0.015, 0.45, 0.2, 'bandpass', 1400, 800, 1.2, 0.01, 0.03, 0.05)
      break
    case 3: // RIMSHOT: rimshot secco e definito
      tone({ type: 'square', from: 800, to: 400, dur: 0.18, level: 0.6, attack: 0.001, filterType: 'bandpass', filterFrom: 3500, filterTo: 2000, filterQ: 2 })
      noise(0, 0.04, 0.3, 'bandpass', 4000, 2500, 1.5, 0.001)
      tone({ from: 1000, to: 500, dur: 0.1, level: 0.25, attack: 0.001, type: 'sine' })
      break
    case 4: // CLOSED HAT: closed hat metallico e preciso
      noise(0, 0.12, 0.55, 'highpass', 9000, 7000, 1.2, 0.001, 0.008, 0.05)
      noise(0, 0.08, 0.3, 'bandpass', 11000, 9500, 1.5, 0.001, 0.005, -0.1)
      tone({ type: 'square', from: 14000, to: 10000, dur: 0.06, level: 0.05, attack: 0.001, pan: 0.15 })
      break
    case 5: // OPEN HAT: open hat lungo e brillante
      noise(0, 0.45, 0.6, 'highpass', 8000, 3500, 0.9, 0.001, 0.01, -0.05)
      tone({ type: 'sawtooth', from: 12000, to: 5000, dur: 0.4, level: 0.15, attack: 0.001, filterType: 'highpass', filterFrom: 7000, filterTo: 3000, filterQ: 1 })
      noise(0.05, 0.3, 0.25, 'bandpass', 6000, 4000, 1, 0.01, 0.05, 0.1)
      break
    case 6: // PEDAL HAT: pedal hat (chiusura piede)
      tone({ type: 'square', from: 8000, to: 5000, dur: 0.2, level: 0.45, attack: 0.001, filterType: 'bandpass', filterFrom: 7000, filterTo: 4500, filterQ: 1.5 })
      noise(0, 0.08, 0.25, 'highpass', 7500, 5500, 1.2, 0.001)
      break
    case 7: // HAND CLAP: clap naturale a 4 strati
      noise(0, 0.04, 0.55, 'bandpass', 1150, 1100, 1.3, 0.001)
      noise(0.012, 0.038, 0.5, 'bandpass', 1250, 1150, 1.3, 0.001)
      noise(0.024, 0.04, 0.55, 'bandpass', 1150, 1050, 1.4, 0.001)
      noise(0.038, 0.45, 0.6, 'bandpass', 1200, 800, 1.2, 0.002, 0.04, 0.04)
      noise(0.038, 0.3, 0.22, 'highpass', 3600, 2800, 0.7, 0.002, 0.02, -0.15)
      break
    case 8: // HIGH TOM: tom alto
      tone({ from: 350, to: 140, dur: 0.7, level: 0.9, attack: 0.002, hold: 0.05, type: 'sine', filterType: 'lowpass', filterFrom: 2000, filterTo: 400, filterQ: 2 })
      tone({ type: 'triangle', from: 600, to: 250, dur: 0.15, level: 0.25, attack: 0.001 })
      noise(0, 0.03, 0.15, 'bandpass', 2200, 1200, 1, 0.001)
      break
    case 9: // MID TOM: tom medio
      tone({ from: 220, to: 100, dur: 0.85, level: 0.95, attack: 0.002, hold: 0.07, type: 'sine', filterType: 'lowpass', filterFrom: 1500, filterTo: 300, filterQ: 2.2 })
      tone({ type: 'triangle', from: 400, to: 180, dur: 0.2, level: 0.3, attack: 0.001 })
      noise(0, 0.03, 0.18, 'bandpass', 1800, 900, 1, 0.001)
      break
    case 10: // LOW TOM: tom basso
      tone({ from: 150, to: 70, dur: 1.0, level: 1.0, attack: 0.003, hold: 0.1, type: 'sine', filterType: 'lowpass', filterFrom: 1000, filterTo: 200, filterQ: 2.5 })
      tone({ type: 'triangle', from: 280, to: 130, dur: 0.25, level: 0.35, attack: 0.001 })
      noise(0, 0.035, 0.2, 'bandpass', 1400, 700, 1, 0.001)
      break
    case 11: // FLOOR TOM: floor tom profondo
      tone({ from: 100, to: 45, dur: 1.2, level: 1.05, attack: 0.004, hold: 0.15, type: 'sine', filterType: 'lowpass', filterFrom: 700, filterTo: 140, filterQ: 3 })
      tone({ type: 'triangle', from: 180, to: 80, dur: 0.3, level: 0.4, attack: 0.001 })
      noise(0, 0.04, 0.22, 'bandpass', 1000, 500, 1, 0.001)
      break
    case 12: // CRASH: crash cymbal lungo e brillante
      noise(0, 2.5, 0.5, 'highpass', 5500, 3500, 0.7, 0.002, 0.1, -0.18)
      noise(0, 2.2, 0.4, 'bandpass', 7800, 6000, 1, 0.004, 0.08, 0.2)
      noise(0.01, 1.5, 0.28, 'highpass', 9500, 7500, 0.8, 0.002, 0.05, 0.05)
      for (const [freq, pan] of [[450, -0.2], [600, 0.18], [830, -0.08], [1200, 0.12], [1600, -0.15], [2100, 0.2]] as Array<[number, number]>) {
        tone({ type: 'square', from: freq, dur: 2.0, level: 0.07, attack: 0.002, hold: 0.05, pan, filterType: 'highpass', filterFrom: 2800, filterQ: 0.7 })
      }
      break
    case 13: // RIDE BELL: ride bell FM brillante
      tone({ from: 1800, dur: 1.8, level: 0.35, attack: 0.002, hold: 0.02, type: 'square', filterType: 'bandpass', filterFrom: 2500, filterTo: 1800, filterQ: 3, fmRatio: 2.5, fmIndex: 3 })
      tone({ from: 900, dur: 1.5, level: 0.15, attack: 0.003, hold: 0.05, type: 'sine', filterType: 'lowpass', filterFrom: 2000, filterQ: 1 })
      noise(0, 0.02, 0.1, 'bandpass', 6500, 5500, 1.2, 0.001)
      break
    case 14: // TAMBOURINE: tamburello con campanelle
      noise(0, 0.4, 0.5, 'highpass', 6000, 4000, 0.8, 0.001, 0.02)
      for (let i = 0; i < 4; i++) {
        tone({ type: 'square', from: 8000 + i * 500, dur: 0.1, level: 0.12, attack: 0.001, pan: (i % 2 === 0 ? -0.2 : 0.2) })
      }
      break
    case 15: // COWBELL: cowbell FM classico
      tone({ from: 850, dur: 0.55, level: 0.45, attack: 0.001, hold: 0.02, type: 'square', filterType: 'bandpass', filterFrom: 1200, filterTo: 850, filterQ: 4, fmRatio: 1.5, fmIndex: 2 })
      tone({ from: 1700, dur: 0.35, level: 0.18, attack: 0.001, hold: 0.01, type: 'sine', filterType: 'highpass', filterFrom: 2000 })
      noise(0, 0.015, 0.08, 'bandpass', 3500, 2500, 1.5, 0.001)
      break

    // ===== DJ PERFORMANCE FX (16-23) =====
    case 16: // SIREN: sirena salita/discesa con vibrato
      tone({ type: 'sawtooth', from: 350, to: 950, dur: 1.4, level: 0.35, attack: 0.05, hold: 0.8, vibratoRate: 5.5, vibratoDepth: 28, filterType: 'bandpass', filterFrom: 1000, filterTo: 1800, filterQ: 1.8, pan: -0.1 })
      tone({ type: 'sawtooth', from: 950, to: 450, t0: 1.3, dur: 1.5, level: 0.35, attack: 0.04, hold: 0.8, vibratoRate: 5.5, vibratoDepth: 28, filterType: 'bandpass', filterFrom: 1700, filterTo: 900, filterQ: 1.8, pan: 0.1 })
      tone({ type: 'square', from: 180, to: 480, dur: 1.4, level: 0.12, attack: 0.05, hold: 0.75, filterType: 'lowpass', filterFrom: 1100, filterTo: 1900, filterQ: 1.1 })
      break
    case 17: // LASER: laser FM zapping
      tone({ type: 'sawtooth', from: 2800, to: 150, dur: 0.6, level: 0.5, attack: 0.001, hold: 0.02, fmRatio: 1.4, fmIndex: 2.5, filterType: 'bandpass', filterFrom: 2600, filterTo: 500, filterQ: 2, pan: -0.12 })
      tone({ type: 'square', from: 4000, to: 600, t0: 0.08, dur: 0.5, level: 0.22, attack: 0.001, hold: 0.02, pan: 0.16, filterType: 'lowpass', filterFrom: 6500, filterTo: 1200, filterQ: 2.2 })
      noise(0, 0.35, 0.2, 'highpass', 7500, 1500, 0.8, 0.001, 0.02, -0.1)
      break
    case 18: // RISER: riser epico con sweep e impatto
      noise(0, 3.0, 0.6, 'bandpass', 240, 8200, 1.6, 2.0, 0, -0.12)
      noise(0, 2.7, 0.28, 'highpass', 800, 5500, 0.8, 1.8, 0, 0.15)
      tone({ type: 'sawtooth', from: 100, to: 2200, dur: 3.0, level: 0.25, attack: 2.0, hold: 0.05, filterType: 'lowpass', filterFrom: 300, filterTo: 8500, filterQ: 2.5, vibratoRate: 5, vibratoDepth: 10, pan: -0.15 })
      tone({ type: 'sawtooth', from: 150, to: 2800, dur: 3.0, level: 0.2, attack: 2.1, hold: 0.05, filterType: 'lowpass', filterFrom: 400, filterTo: 9000, filterQ: 2.5, pan: 0.15, detune: 9 })
      noise(2.85, 0.5, 0.45, 'highpass', 5200, 3600, 0.8, 0.003, 0.02)
      break
    case 19: // AIR HORN: air horn a 3 voci stile stadio
      for (const [frequency, pan] of [[320, -0.22], [380, 0.05], [480, 0.24]] as Array<[number, number]>) {
        tone({ type: 'sawtooth', from: frequency, dur: 1.8, level: 0.32, attack: 0.02, hold: 0.35, pan, detune: -8, vibratoRate: 5.8, vibratoDepth: 8, filterType: 'lowpass', filterFrom: 2400, filterTo: 1300, filterQ: 1.5 })
        tone({ type: 'sawtooth', from: frequency, dur: 1.8, level: 0.28, attack: 0.025, hold: 0.35, pan: pan + 0.06, detune: 9, vibratoRate: 5.8, vibratoDepth: 8, filterType: 'lowpass', filterFrom: 2400, filterTo: 1300, filterQ: 1.5 })
        tone({ type: 'square', from: frequency / 2, dur: 1.7, level: 0.1, attack: 0.03, hold: 0.3, filterType: 'lowpass', filterFrom: 900, filterTo: 600 })
      }
      noise(0, 1.8, 0.05, 'bandpass', 1500, 1100, 0.8, 0.05, 0.3)
      break
    case 20: // SCRATCH: scratch wicki-wicki
      tone({ type: 'sawtooth', from: 800, to: 120, dur: 0.18, level: 0.5, attack: 0.002, hold: 0.03, filterType: 'bandpass', filterFrom: 2400, filterTo: 600, filterQ: 4.5, pan: -0.1 })
      tone({ type: 'sawtooth', from: 120, to: 950, t0: 0.15, dur: 0.22, level: 0.5, attack: 0.002, hold: 0.03, filterType: 'bandpass', filterFrom: 650, filterTo: 2700, filterQ: 4.5, pan: 0.1 })
      tone({ type: 'sawtooth', from: 950, to: 200, t0: 0.36, dur: 0.2, level: 0.48, attack: 0.002, hold: 0.03, filterType: 'bandpass', filterFrom: 2600, filterTo: 750, filterQ: 4.5, pan: -0.08 })
      tone({ type: 'sawtooth', from: 220, to: 1400, t0: 0.55, dur: 0.26, level: 0.5, attack: 0.002, hold: 0.03, filterType: 'bandpass', filterFrom: 800, filterTo: 3400, filterQ: 4.5, pan: 0.12 })
      noise(0, 0.13, 0.3, 'bandpass', 2600, 1400, 1.3, 0.001, 0.01)
      noise(0.16, 0.15, 0.3, 'bandpass', 1400, 3000, 1.3, 0.001, 0.01)
      noise(0.38, 0.14, 0.26, 'bandpass', 3000, 1300, 1.3, 0.001, 0.01)
      noise(0.57, 0.16, 0.28, 'bandpass', 1200, 3600, 1.3, 0.001, 0.01)
      break
    case 21: // VINYL STOP: vinile che si ferma
      tone({ type: 'sawtooth', from: 1200, to: 40, dur: 1.2, level: 0.3, attack: 0.005, hold: 0.02, filterType: 'lowpass', filterFrom: 4000, filterTo: 100, filterQ: 2 })
      noise(0, 1.0, 0.2, 'lowpass', 800, 60, 0.8, 0.01, 0.2)
      tone({ type: 'square', from: 600, to: 30, dur: 0.8, level: 0.15, attack: 0.01, hold: 0.02, filterType: 'lowpass', filterFrom: 2000, filterTo: 80, filterQ: 1.5 })
      break
    case 22: // VOCAL HYPE: vocal formanti "yeah/woo"
      // Formanti "YEAH"
      const out1 = ctx.createGain()
      out1.gain.setValueAtTime(0.0001, 0)
      out1.gain.exponentialRampToValueAtTime(0.7, 0.06)
      out1.gain.setValueAtTime(0.7, 1.2)
      out1.gain.exponentialRampToValueAtTime(0.0001, 2.0)
      const panner1 = ctx.createStereoPanner()
      panner1.pan.value = -0.05
      out1.connect(panner1)
      panner1.connect(master)
      for (const [freq, q] of [[720, 8], [1220, 9], [2600, 11]] as Array<[number, number]>) {
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.setValueAtTime(freq, 0)
        filter.Q.setValueAtTime(q, 0)
        const g = ctx.createGain()
        g.gain.value = 1.6 / (freq / 720)
        filter.connect(g)
        g.connect(out1)
        for (const detune of [-6, 7]) {
          const osc = ctx.createOscillator()
          osc.type = 'sawtooth'
          osc.frequency.setValueAtTime(220, 0)
          osc.detune.setValueAtTime(detune, 0)
          const lfo = ctx.createOscillator()
          lfo.frequency.value = 5.4
          const lfoGain = ctx.createGain()
          lfoGain.gain.value = 11
          lfo.connect(lfoGain)
          lfoGain.connect(osc.detune)
          lfo.start(0)
          lfo.stop(2.1)
          osc.connect(filter)
          osc.start(0)
          osc.stop(2.1)
        }
      }
      // Secondo formante "WOO" 
      const out2 = ctx.createGain()
      out2.gain.setValueAtTime(0.0001, 0.8)
      out2.gain.exponentialRampToValueAtTime(0.55, 0.86)
      out2.gain.setValueAtTime(0.55, 2.0)
      out2.gain.exponentialRampToValueAtTime(0.0001, 2.5)
      const panner2 = ctx.createStereoPanner()
      panner2.pan.value = 0.08
      out2.connect(panner2)
      panner2.connect(master)
      for (const [freq, q] of [[660, 8], [1720, 9], [2410, 11]] as Array<[number, number]>) {
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.setValueAtTime(freq, 0.8)
        filter.Q.setValueAtTime(q, 0.8)
        const g = ctx.createGain()
        g.gain.value = 1.6 / (freq / 660)
        filter.connect(g)
        g.connect(out2)
        for (const detune of [-6, 7]) {
          const osc = ctx.createOscillator()
          osc.type = 'sawtooth'
          osc.frequency.setValueAtTime(246.9, 0.8)
          osc.detune.setValueAtTime(detune, 0.8)
          const lfo = ctx.createOscillator()
          lfo.frequency.value = 5.2
          const lfoGain = ctx.createGain()
          lfoGain.gain.value = 11
          lfo.connect(lfoGain)
          lfoGain.connect(osc.detune)
          lfo.start(0.8)
          lfo.stop(2.6)
          osc.connect(filter)
          osc.start(0.8)
          osc.stop(2.6)
        }
      }
      noise(0, 2.5, 0.06, 'bandpass', 1400, 2200, 1.2, 0.1, 0.6)
      break
    case 23: // SUB IMPACT: sub boom cinematografico
      tone({ from: 85, to: 28, dur: 2.5, level: 1.0, attack: 0.004, hold: 0.25, type: 'sine', filterType: 'lowpass', filterFrom: 200, filterTo: 60, filterQ: 1.5 })
      tone({ type: 'sawtooth', from: 150, to: 38, dur: 0.7, level: 0.35, attack: 0.003, hold: 0.08, filterType: 'lowpass', filterFrom: 550, filterTo: 120, filterQ: 1.4 })
      noise(0, 1.6, 0.5, 'lowpass', 500, 80, 0.9, 0.004, 0.1, 0.05)
      noise(0, 2.5, 0.28, 'highpass', 4500, 3500, 0.7, 0.003, 0.1, -0.15)
      tone({ type: 'triangle', from: 330, to: 72, dur: 0.36, level: 0.3, attack: 0.002, pan: 0.12 })
      break
    default:
      tone({ from: 330, dur: 0.4, level: 0.5, attack: 0.002, hold: 0.05 })
  }
  return ctx.startRendering()
}

// Encoder PCM 16-bit: trasforma il loop renderizzato in un WAV caricabile sui deck DJ.
function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const channelCount = Math.min(2, buffer.numberOfChannels)
  const frameCount = buffer.length
  const bytesPerSample = 2
  const blockAlign = channelCount * bytesPerSample
  const dataSize = frameCount * blockAlign
  const view = new DataView(new ArrayBuffer(44 + dataSize))
  const writeString = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index))
  }
  writeString(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channelCount, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeString(36, 'data')
  view.setUint32(40, dataSize, true)
  const channels: Float32Array[] = []
  for (let channel = 0; channel < channelCount; channel++) channels.push(buffer.getChannelData(channel))
  let offset = 44
  for (let frame = 0; frame < frameCount; frame++) {
    for (let channel = 0; channel < channelCount; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][frame]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' })
}

const ARRANGER_DESIGN_W = 1360
const ARRANGER_DESIGN_H = 740

export function PianoSynthModal({
  mode,
  onModeChange,
  bpm,
  activeKey,
  syncDeck,
  syncPlayhead,
  guidedPitchClasses,
  onAIMixLive,
  onSendToDeck,
  onClose,
}: PianoSynthModalProps) {
  const [layers, setLayers] = useState<[PianoLayerSettings, PianoLayerSettings]>([
    { preset: 'grand', volume: 0.85, low: 0, mid: 0, high: 0 },
    { preset: 'supersaw', volume: 0.65, low: 0, mid: 0, high: 0 },
  ])
  const [activeLayers, setActiveLayers] = useState<[boolean, boolean]>([true, false])
  const [cutoff, setCutoff] = useState(12000)
  const [effects, setEffects] = useState({ chorus: 0.12, delay: 0.18, reverb: 0.22 })
  const [q, setQ] = useState(0.7)
  const [attack, setAttack] = useState(0.008)
  const [release, setRelease] = useState(0.12)
  const [detune, setDetune] = useState(0)
  const [drive, setDrive] = useState(0)
  const [decay, setDecay] = useState(0.35)
  const [sustainLevel, setSustainLevel] = useState(0.85)
  const [glide, setGlide] = useState(0)
  const [unison, setUnison] = useState(1)
  const [vocoder, setVocoder] = useState(false)
  const [scopeMode, setScopeMode] = useState<ScopeMode>('neon')
  const [sendingDeck, setSendingDeck] = useState<DeckId | null>(null)
  const [loopSentDeck, setLoopSentDeck] = useState<DeckId | null>(null)
  const [loopNoteCount, setLoopNoteCount] = useState(0)
  const [pitchBend, setPitchBend] = useState(0)
  const [modulation, setModulation] = useState(0)
  const [octaveShift, setOctaveShift] = useState<-1 | 0 | 1>(0)
  const octave = 3 + octaveShift
  const [arrangerTheme, setArrangerTheme] = useState<ArrangerTheme>(() => {
    try {
      const saved = window.localStorage.getItem(ARRANGER_THEME_STORAGE_KEY)
      if (saved && ARRANGER_THEMES.some((theme) => theme.id === saved)) return saved as ArrangerTheme
    } catch {
      // localStorage non disponibile
    }
    return 'gold'
  })
  const [scaleMode, setScaleMode] = useState<ScaleMode>('Major')
  const [partMute, setPartMute] = useState<Record<PartControlId, boolean>>({ drums: false, bass: false, chord: false, pad: false })
  const [partSolo, setPartSolo] = useState<Record<PartControlId, boolean>>({ drums: false, bass: false, chord: false, pad: false })
  const [autoFill, setAutoFill] = useState(false)
  const [splitEnabled, setSplitEnabled] = useState(false)
  const [harmony, setHarmony] = useState(false)
  const [chordMemory, setChordMemory] = useState(false)
  const [fadeInOut, setFadeInOut] = useState(false)
  const [drumPanelOpen, setDrumPanelOpen] = useState(false)
  const [activePads, setActivePads] = useState<Set<number>>(() => new Set())
  const [sustain, setSustain] = useState(false)
  const [smartChord, setSmartChord] = useState(false)
  const [loopBars, setLoopBars] = useState<1 | 2 | 4>(2)
  const [loopPlaying, setLoopPlaying] = useState(false)
  const [loopRecording, setLoopRecording] = useState(false)
  const [arpDivision, setArpDivision] = useState<1 | 2 | 4>(2)
  const [arpeggiator, setArpeggiator] = useState(false)
  const [fxCategory, setFxCategory] = useState<'synth' | 'fx'>('synth')
  const [recording, setRecording] = useState(false)
  const [samplerSlot, setSamplerSlot] = useState(0)
  const [stripMode, setStripMode] = useState<TouchStripMode>('repeat')
  const [stripHold, setStripHold] = useState(false)
  const [rollDivision, setRollDivision] = useState<RollDivision>('16')
  const [stripValue, setStripValue] = useState(0.75)
  const [stripTouching, setStripTouching] = useState(false)
  const [instrumentBankOpen, setInstrumentBankOpen] = useState(false)
  const [activeNotes, setActiveNotes] = useState<Set<number>>(() => new Set())
  // ===== NUOVO: Step Sequencer 16-step =====
  const [stepSeqActive, setStepSeqActive] = useState<Set<number>>(() => new Set())
  const [stepSeqPlaying, setStepSeqPlaying] = useState(false)
  const [stepSeqCurrentStep, setStepSeqCurrentStep] = useState(0)
  // ===== NUOVO: DJ FX Pads state =====
  const [djFxPadsOpen, setDjFxPadsOpen] = useState(false)
  const waveformRef = useRef<HTMLCanvasElement>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [slotSize, setSlotSize] = useState<{ w: number; h: number } | null>(null)
  const waveformAnimRef = useRef<number | null>(null)
  const [partLevels, setPartLevels] = useState(() => Array.from({ length: 8 }, (_, index) => audioEngine.getArrangerPartLevel(index)))
  const [masterLevel, setMasterLevel] = useState(() => audioEngine.getArrangerPartLevel(0))
  const [dataDialValue, setDataDialValue] = useState(0)
  const [arrangerStyle, setArrangerStyle] = useState<(typeof ARRANGER_STYLES)[number] | null>(null)
  const [transpose, setTranspose] = useState(0)
  const [arrangerPlaying, setArrangerPlaying] = useState(false)
  const [aiAccompaniment, setAIAccompaniment] = useState(false)
  const [arrangerBpm, setArrangerBpm] = useState(() => Math.max(40, Math.min(240, Math.round(bpm))))
  const [arrangerBandStyle, setArrangerBandStyle] = useState<ArrangerBandStyle>('Pop Dance')
  const [syncStartArmed, setSyncStartArmed] = useState(false)
  const [paEq, setPaEq] = useState({ low: 0, mid: 0, high: 0 })
  const [error, setError] = useState<string | null>(null)
  const activeInputs = useRef(new Set<string>())
  const voices = useRef(new Map<string, ActiveVoiceGroup>())
  const pendingNotes = useRef(new Map<string, number[]>())
  const sustainedVoices = useRef<SustainedVoiceEntry[]>([])
  const voiceSeqRef = useRef(0)
  const mixer = useRef<PianoMixer | null>(null)
  const vocoderChain = useRef<VocoderChain | null>(null)
  const vocoderRef = useRef(vocoder)
  vocoderRef.current = vocoder

  const arrangerScale = useMemo(() => {
    if (!slotSize) return 1
    if (mode !== 'split' && mode !== 'fullscreen') return 1
    return Math.max(0.01, Math.min(slotSize.w / ARRANGER_DESIGN_W, slotSize.h / ARRANGER_DESIGN_H))
  }, [slotSize, mode])

  const rootStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    zIndex: 1,
    padding: 0,
    background: '#0c0d10',
    overflow: 'hidden',
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (!entry) return
      const { width, height } = entry.contentRect
      setSlotSize((current) => current?.w === width && current?.h === height ? current : { w: width, h: height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const loopVoices = useRef<Array<{ voice: PianoNoteVoice; endsAt: number }>>([])
  const loopStartRef = useRef(0)
  const lastTriggeredMidi = useRef<number | null>(null)
  const scopeModeRef = useRef<ScopeMode>(scopeMode)
  scopeModeRef.current = scopeMode
  const jogNeedleRef = useRef<HTMLSpanElement>(null)
  const jogDragRef = useRef({ active: false, startY: 0, bend: 0 })
  const layerSettings = useRef(layers)
  layerSettings.current = layers
  const enabledLayers = useRef(activeLayers)
  enabledLayers.current = activeLayers
  const expressiveness = useRef({ pitchBend, modulation })
  expressiveness.current = { pitchBend, modulation }
  const octaveRef = useRef(octave)
  octaveRef.current = octave
  const chordRef = useRef(smartChord)
  chordRef.current = smartChord
  const sustainRef = useRef(sustain)
  sustainRef.current = sustain
  const synthSettings = useRef({ cutoff, effects, q, attack, release, detune, drive, decay, sustainLevel, glide, unison })
  synthSettings.current = { cutoff, effects, q, attack, release, detune, drive, decay, sustainLevel, glide, unison }
  const transposeRef = useRef(transpose)
  transposeRef.current = transpose
  const bpmRef = useRef(bpm)
  bpmRef.current = bpm
  const syncPlayheadRef = useRef(syncPlayhead)
  syncPlayheadRef.current = syncPlayhead
  const sequence = useRef<PianoSequenceNote[]>([])
  const noteEvents = useRef(new Map<string, PianoSequenceNote[]>())
  const loopSequence = useRef<PianoSequenceNote[]>([])
  const loopDuration = useRef(0)
  const recordingStartedAt = useRef<number | null>(null)
  const recordingOrigin = useRef<number | null>(null)
  const arrangerRunning = useRef(false)
  const arrangerBpmRef = useRef(arrangerBpm)
  arrangerBpmRef.current = arrangerBpm
  const arrangerBandStyleRef = useRef(arrangerBandStyle)
  arrangerBandStyleRef.current = arrangerBandStyle
  const arrangerVariationRef = useRef(0)
  const arrangerModeRef = useRef<'normal' | 'intro' | 'break' | 'ending'>('normal')
  const partLevelsRef = useRef(partLevels)
  partLevelsRef.current = partLevels
  const syncStartArmedRef = useRef(syncStartArmed)
  syncStartArmedRef.current = syncStartArmed
  const currentChordRef = useRef<ArrangerChord>({ root: 0, quality: 'maj' })
  const heldLeftMidisRef = useRef(new Map<string, number>())
  const lastPadVoicingRef = useRef<number[]>([])
  const lastAccompVoicingRef = useRef<number[]>([])
  const accompVoicingRef = useRef<number[]>([])
  const accompChordKeyRef = useRef('')
  const arrangerPadRef = useRef<WarmPadHandle | null>(null)
  const arrangerEngineRef = useRef<ArrangerEngineHandle | null>(null)
  const arrangerFillRequestedRef = useRef(false)
  const arrangerCrashPendingRef = useRef(false)
  const startArrangerRef = useRef<(style: (typeof ARRANGER_STYLES)[number]) => Promise<void>>(async () => {})
  const refreshArrangerPadRef = useRef<() => void>(() => {})
  const paAnalyserRef = useRef<AnalyserNode | null>(null)
  const paSafeLedRef = useRef<HTMLSpanElement>(null)
  const paSafeTextRef = useRef<HTMLSpanElement>(null)
  const paStripLedRef = useRef<HTMLSpanElement>(null)
  const tapTimesRef = useRef<number[]>([])
  const lastPlayedMidisRef = useRef<number[]>([])
  const stripValueRef = useRef(stripValue)
  stripValueRef.current = stripValue
  const stripRailRef = useRef<HTMLDivElement>(null)
  const stripDragRef = useRef(false)
  const stripBaseCutoffRef = useRef(cutoff)
  const rollNotesRef = useRef<number[]>([60])
  const rollVoicesRef = useRef<Array<{ voice: PianoNoteVoice; endsAt: number }>>([])
  // ===== NUOVO STAGE WORKSTATION: riferimenti per temi, scale, mute/solo, pad RGB e glissando =====
  const partMuteRef = useRef(partMute)
  partMuteRef.current = partMute
  const partSoloRef = useRef(partSolo)
  partSoloRef.current = partSolo
  const autoFillRef = useRef(autoFill)
  autoFillRef.current = autoFill
  const harmonyRef = useRef(harmony)
  harmonyRef.current = harmony
  const chordMemoryRef = useRef(chordMemory)
  chordMemoryRef.current = chordMemory
  const chordMemoryIntervalsRef = useRef<number[]>([0, 4, 7])
  const fadeInOutRef = useRef(fadeInOut)
  fadeInOutRef.current = fadeInOut
  const keyRootPcRef = useRef(0)
  const scalePitchClassesRef = useRef<number[]>([])
  const padBuffersRef = useRef<Map<number, AudioBuffer>>(new Map())
  const padRenderPromisesRef = useRef<Map<number, Promise<AudioBuffer>>>(new Map())
  const customPadBuffersRef = useRef<Map<number, AudioBuffer>>(new Map())
  const padSourcesRef = useRef<Map<number, { source: AudioBufferSourceNode; gain: GainNode }>>(new Map())
  const padFlashTimersRef = useRef<Map<number, number>>(new Map())
  const paVuLRef = useRef<HTMLDivElement>(null)
  const paVuRRef = useRef<HTMLDivElement>(null)
  const paVuSplitterRef = useRef<ChannelSplitterNode | null>(null)
  const paVuAnalyserLRef = useRef<AnalyserNode | null>(null)
  const paVuAnalyserRRef = useRef<AnalyserNode | null>(null)
  const paVuLevelRef = useRef({ l: 0, r: 0 })
  const glissPointersRef = useRef<Map<number, { noteId: string; midi: number }>>(new Map())

  useEffect(() => {
    try {
      window.localStorage.setItem(ARRANGER_THEME_STORAGE_KEY, arrangerTheme)
    } catch {
      // localStorage non disponibile
    }
  }, [arrangerTheme])

  const MAX_SUSTAIN_VOICES = 8
  const SUSTAIN_STEAL_FADE = 0.025
  const countSoundVoices = useCallback(() => {
    let count = sustainedVoices.current.length
    for (const group of voices.current.values()) count += group.voices.length
    return count
  }, [])
  const evictOldestSustainVoice = useCallback(() => {
    let oldestSustainedIndex = -1
    let oldestSustainedOrder = Infinity
    sustainedVoices.current.forEach((entry, index) => {
      if (entry.createdAt < oldestSustainedOrder) {
        oldestSustainedOrder = entry.createdAt
        oldestSustainedIndex = index
      }
    })
    let oldestActiveId: string | null = null
    let oldestActiveIndex = -1
    let oldestActiveOrder = Infinity
    for (const [id, group] of voices.current) {
      for (let index = 0; index < group.voiceOrder.length; index++) {
        if (group.voiceOrder[index] < oldestActiveOrder) {
          oldestActiveOrder = group.voiceOrder[index]
          oldestActiveId = id
          oldestActiveIndex = index
        }
      }
    }
    const evictSustained = oldestSustainedIndex >= 0 && (oldestActiveId === null || oldestSustainedOrder <= oldestActiveOrder)
    if (evictSustained) {
      const [entry] = sustainedVoices.current.splice(oldestSustainedIndex, 1)
      entry?.voice.fadeOut(SUSTAIN_STEAL_FADE)
      return true
    }
    if (oldestActiveId !== null && oldestActiveIndex >= 0) {
      const group = voices.current.get(oldestActiveId)
      if (!group) return false
      const [voice] = group.voices.splice(oldestActiveIndex, 1)
      group.voiceMidis?.splice(oldestActiveIndex, 1)
      group.voiceOrder?.splice(oldestActiveIndex, 1)
      voice?.fadeOut(SUSTAIN_STEAL_FADE)
      return true
    }
    return false
  }, [SUSTAIN_STEAL_FADE])

  const stopArrangerEngine = useCallback(() => {
    const engine = arrangerEngineRef.current
    arrangerEngineRef.current = null
    arrangerFillRequestedRef.current = false
    arrangerCrashPendingRef.current = false
    if (engine) {
      window.clearInterval(engine.timer)
      const now = engine.context.currentTime
      for (const bus of Object.values(engine.buses)) {
        try {
          bus.gain.cancelScheduledValues(now)
          bus.gain.setTargetAtTime(0, now, 0.03)
        } catch {
          // bus già chiuso
        }
      }
      window.setTimeout(() => {
        for (const bus of Object.values(engine.buses)) {
          try {
            bus.disconnect()
          } catch {
            // bus già scollegato
          }
        }
      }, 280)
    }
    arrangerPadRef.current?.fadeOut(engine?.context.currentTime ?? 0, 0.15)
    arrangerPadRef.current = null
    audioEngine.stopSamplerLoop()
    arrangerRunning.current = false
  }, [])

  const endNote = useCallback((id: string) => {
    activeInputs.current.delete(id)
    heldLeftMidisRef.current.delete(id)
    const active = voices.current.get(id)
    const releasedMidis = active?.midis ?? pendingNotes.current.get(id) ?? []
    pendingNotes.current.delete(id)
    if (active) {
      voices.current.delete(id)
      if (sustainRef.current) {
        active.voices.forEach((voice, index) => {
          sustainedVoices.current.push({
            voice,
            midi: active.voiceMidis?.[index] ?? releasedMidis[0] ?? 0,
            createdAt: active.voiceOrder?.[index] ?? ++voiceSeqRef.current,
          })
        })
        // Limite polifonico assoluto di 8 voci anche sulle code sostenute.
        while (countSoundVoices() > MAX_SUSTAIN_VOICES) {
          if (!evictOldestSustainVoice()) break
        }
      } else if (fadeInOutRef.current) {
        // FADE IN/OUT: rilascio con dissolvenza morbida (160 ms) invece del rilascio naturale.
        active.voices.forEach((voice) => voice.fadeOut(0.16))
      } else {
        active.voices.forEach((voice) => voice.release())
      }
    }
    if (releasedMidis.length > 0) {
      setActiveNotes((current) => {
        const next = new Set(current)
        for (const midi of releasedMidis) {
          const stillActive = [...voices.current.values()].some((item) => item.midis.includes(midi))
            || [...pendingNotes.current.values()].some((midis) => midis.includes(midi))
          if (!stillActive) next.delete(midi)
        }
        return next
      })
    }
    const event = noteEvents.current.get(id)
    const origin = recordingOrigin.current
    if (event && origin !== null) {
      const duration = Math.max(0.05, (performance.now() - origin) / 1000 - (event[0]?.start ?? 0))
      event.forEach((note) => { note.duration = duration })
      noteEvents.current.delete(id)
    }
  }, [])

  // Catena VOCODER: ring-modulator + banco di formanti, inserita tra il mixer synth e il master.
  // L'interruttore VOCODER esegue un crossfade dry/wet con setTargetAtTime (15 ms), quindi zero click.
  const ensureVocoderChain = useCallback((context: BaseAudioContext): VocoderChain => {
    if (vocoderChain.current) return vocoderChain.current
    const output = audioEngine.masterGain
    if (!output) throw new Error('Uscita audio non disponibile.')
    const input = context.createGain()
    const dry = context.createGain()
    const wet = context.createGain()
    dry.gain.value = vocoderRef.current ? 0 : 1
    wet.gain.value = vocoderRef.current ? 0.9 : 0
    const carrier = context.createOscillator()
    carrier.type = 'sawtooth'
    carrier.frequency.value = 112
    const carrierGain = context.createGain()
    carrierGain.gain.value = 1
    const ringMod = context.createGain()
    ringMod.gain.value = 0
    const formants = [720, 1220, 2600].map((frequency, index) => {
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = frequency
      filter.Q.value = 7 + index * 2
      return filter
    })
    // Filtro passa-alto morbido a 75 Hz: protegge le code sostenute dall'accumulo di sub-basse frequenze.
    const sustainHighpass = context.createBiquadFilter()
    sustainHighpass.type = 'highpass'
    sustainHighpass.frequency.value = 75
    sustainHighpass.Q.value = 0.707
    sustainHighpass.connect(input)
    const formantGain = context.createGain()
    formantGain.gain.value = 0.5
    carrier.connect(carrierGain)
    carrierGain.connect(ringMod.gain)
    input.connect(dry)
    dry.connect(output)
    input.connect(ringMod)
    for (const filter of formants) {
      ringMod.connect(filter)
      filter.connect(formantGain)
    }
    formantGain.connect(wet)
    wet.connect(output)
    carrier.start()
    const chain: VocoderChain = {
      input,
      mixerInput: sustainHighpass,
      dry,
      wet,
      carrier,
      nodes: [sustainHighpass, input, dry, wet, carrier, carrierGain, ringMod, ...formants, formantGain],
    }
    vocoderChain.current = chain
    return chain
  }, [])

  const ensurePianoMixer = useCallback((context: BaseAudioContext): PianoMixer => {
    if (!mixer.current) {
      const chain = ensureVocoderChain(context)
      mixer.current = MathSoundLab.createPianoMixer(context, chain.mixerInput)
      mixer.current.setLayer(0, layerSettings.current[0])
      mixer.current.setLayer(1, layerSettings.current[1])
      mixer.current.setEffects({ ...synthSettings.current.effects, bpm: bpmRef.current })
    }
    return mixer.current
  }, [ensureVocoderChain])

  const startNote = useCallback(async (id: string, midi: number, velocity = 0.78) => {
    if (activeInputs.current.has(id)) return
    activeInputs.current.add(id)
    const leftZoneMidi = midi >= 36 && midi <= 59
    if (leftZoneMidi) heldLeftMidisRef.current.set(id, midi)
    const scale = [...new Set(scalePitchClassesRef.current)].sort((a, b) => a - b)
    const aiChordNotes = chordRef.current
      ? (() => {
          if (scale.length < 3) return [midi, midi + 4, midi + 7]
          const pitchClass = midi % 12
          const rootPitchClass = scale.reduce((nearest, current) => {
            const distance = Math.abs(((current - pitchClass + 18) % 12) - 6)
            const nearestDistance = Math.abs(((nearest - pitchClass + 18) % 12) - 6)
            return distance < nearestDistance ? current : nearest
          }, scale[0])
          const rootMidi = midi + ((rootPitchClass - pitchClass + 18) % 12) - 6
          const index = scale.indexOf(rootPitchClass)
          const degree = (offset: number) => {
            const scaleIndex = index + offset
            return rootMidi + scale[scaleIndex % scale.length] - scale[index] + Math.floor(scaleIndex / scale.length) * 12
          }
          return [rootMidi, degree(2), degree(4)]
        })()
      : [midi]
    // CHORD MEMORY: memorizza una forma di accordo (intervalli) e la ripropone da ogni tasto premuto.
    const memorizedIntervals = chordMemoryRef.current ? chordMemoryIntervalsRef.current : null
    const baseChordNotes = memorizedIntervals && memorizedIntervals.length > 0
      ? [...new Set(memorizedIntervals.map((interval) => midi + interval))]
      : aiChordNotes
    // HARMONY: aggiunge una terza diatona rispetto alla scala selezionata.
    const harmonyThird = (note: number) => {
      const pitchClass = ((note % 12) + 12) % 12
      if (scale.length < 3) return note + 4
      let index = scale.indexOf(pitchClass)
      let rootNote = note
      if (index < 0) {
        index = scale.reduce((best, current, scaleIndex) => {
          const distance = Math.abs(((current - pitchClass + 18) % 12) - 6)
          const bestDistance = Math.abs(((scale[best] - pitchClass + 18) % 12) - 6)
          return distance < bestDistance ? scaleIndex : best
        }, 0)
        rootNote = note + ((scale[index] - pitchClass + 18) % 12) - 6
      }
      const scaleIndex = index + 2
      const offset = scale[scaleIndex % scale.length] - scale[index] + Math.floor(scaleIndex / scale.length) * 12
      return rootNote + offset
    }
    const chordNotes = harmonyRef.current
      ? [...new Set([...baseChordNotes, ...baseChordNotes.map(harmonyThird)])].sort((a, b) => a - b)
      : baseChordNotes
    // Accordo per il motore arranger: zona sinistra C2-B3 (note reali) oppure accordo rilevato da CHORD AI.
    if (leftZoneMidi || chordRef.current) {
      const heldLeftNotes = [...heldLeftMidisRef.current.values()]
      const detected = detectArrangerChord(heldLeftNotes.length > 0 ? heldLeftNotes : chordNotes)
      if (detected) {
        const previous = currentChordRef.current
        if (previous.root !== detected.root || previous.quality !== detected.quality) {
          currentChordRef.current = detected
          if (arrangerEngineRef.current) refreshArrangerPadRef.current()
        }
      }
    }
    // SYNC START: l'accompagnamento parte al primo accordo premuto nella zona sinistra / CHORD AI.
    if (syncStartArmedRef.current && !arrangerRunning.current && (leftZoneMidi || chordRef.current)) {
      syncStartArmedRef.current = false
      setSyncStartArmed(false)
      void startArrangerRef.current('VAR 1')
    }
    pendingNotes.current.set(id, chordNotes)
    setActiveNotes((current) => new Set([...current, ...chordNotes]))
    const startedAt = recordingStartedAt.current
    const noteEventsForKey = chordNotes.map((noteMidi) => ({
      midi: noteMidi,
      start: startedAt === null ? 0 : (performance.now() - startedAt) / 1000,
      duration: 0.12,
      velocity,
    }))
    if (startedAt !== null) {
      sequence.current.push(...noteEventsForKey)
      noteEvents.current.set(id, noteEventsForKey)
    }
    try {
      const context = await audioEngine.getSharedAudioContext()
      if (!activeInputs.current.has(id)) {
        const event = noteEvents.current.get(id)
        const origin = recordingOrigin.current
        if (event && origin !== null) {
          const duration = Math.max(0.05, (performance.now() - origin) / 1000 - (event[0]?.start ?? 0))
          event.forEach((note) => { note.duration = duration })
          noteEvents.current.delete(id)
          return
        }
        return
      }
      if (!audioEngine.masterGain) throw new Error('Uscita audio non disponibile.')
      const mixerNode = ensurePianoMixer(context)
      const currentSettings = synthSettings.current
      const currentLayers = layerSettings.current
      const playingVoices: PianoNoteVoice[] = []
      const playedMidis: number[] = []
      const playedOrder: number[] = []
      const layersToPlay = ([0, 1] as const).filter((layerIndex) => enabledLayers.current[layerIndex])
      // SUSTAIN attivo: tetto assoluto di 8 voci simultanee e voice stealing morbido (25 ms) sulla voce più vecchia.
      let notesToPlay: number[] = chordNotes
      if (sustainRef.current) {
        const maxNotes = Math.max(1, Math.floor(MAX_SUSTAIN_VOICES / Math.max(1, layersToPlay.length)))
        if (notesToPlay.length > maxNotes) notesToPlay = notesToPlay.slice(0, maxNotes)
      }
      const incomingVoices = notesToPlay.length * Math.max(1, layersToPlay.length)
      if (sustainRef.current) {
        // Retrigger di una nota già sostenuta: fade-out 25 ms prima di avviare la nuova voce (zero accumulo di fase).
        sustainedVoices.current = sustainedVoices.current.filter((entry) => {
          if (!notesToPlay.includes(entry.midi)) return true
          entry.voice.fadeOut(SUSTAIN_STEAL_FADE)
          return false
        })
        while (countSoundVoices() + incomingVoices > MAX_SUSTAIN_VOICES) {
          if (!evictOldestSustainVoice()) break
        }
      }
      // Auto-gain polifonico 0.35 / sqrt(voci attive): livello stabile e bus mai saturo.
      const activeVoices = countSoundVoices() + incomingVoices
      const autoGain = 0.35 / Math.sqrt(Math.max(1, activeVoices))
      for (const layerIndex of layersToPlay) {
        const layer = currentLayers[layerIndex]
        mixerNode.setLayer(layerIndex, layer)
        for (const noteMidi of notesToPlay) {
          const voice = MathSoundLab.startPianoNote(
            context,
            mixerNode.input[layerIndex],
            noteMidi,
            layer.preset,
            currentSettings.cutoff,
            0,
            velocity,
            context.currentTime,
            autoGain,
            currentSettings.q,
            currentSettings.attack,
            currentSettings.release,
            currentSettings.detune,
            currentSettings.drive,
            currentSettings.decay,
            currentSettings.sustainLevel,
            currentSettings.glide,
            currentSettings.glide > 0 ? (lastTriggeredMidi.current ?? undefined) : undefined,
            currentSettings.unison,
          )
          voice.setExpressive(expressiveness.current.pitchBend, expressiveness.current.modulation)
          playingVoices.push(voice)
          playedMidis.push(noteMidi)
          playedOrder.push(++voiceSeqRef.current)
        }
      }
      voices.current.set(id, { midis: chordNotes, voices: playingVoices, voiceMidis: playedMidis, voiceOrder: playedOrder, trigger: midi })
      lastTriggeredMidi.current = midi
      lastPlayedMidisRef.current = [...chordNotes]
      pendingNotes.current.delete(id)
    } catch (audioError) {
      activeInputs.current.delete(id)
      heldLeftMidisRef.current.delete(id)
      pendingNotes.current.delete(id)
      setActiveNotes((current) => {
        const next = new Set(current)
        chordNotes.forEach((noteMidi) => next.delete(noteMidi))
        return next
      })
      if (startedAt !== null) {
        noteEvents.current.delete(id)
      }
      console.error('Unable to play piano synth note', audioError)
      setError(audioError instanceof Error ? audioError.message : 'Impossibile avviare il pianoforte.')
    }
  }, [ensurePianoMixer])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))) return
      if (event.code === 'Space' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault()
        // Evita il click da tastiera sul pulsante eventualmente focalizzato (niente doppio toggle).
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        setSustain((enabled) => !enabled)
        return
      }
      const offset = KEYBOARD_OFFSETS[event.code]
      if (offset === undefined || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      const midi = 24 + (octaveRef.current - 1) * 12 + offset + transposeRef.current
      void startNote(`key:${event.code}`, midi)
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (KEYBOARD_OFFSETS[event.code] !== undefined) endNote(`key:${event.code}`)
    }
    const handleBlur = () => {
      for (const id of [...activeInputs.current]) endNote(id)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
      for (const active of voices.current.values()) active.voices.forEach((voice) => voice.release())
      sustainedVoices.current.forEach((entry) => entry.voice.release())
      sustainedVoices.current = []
      for (const entry of loopVoices.current) entry.voice.fadeOut(0.012)
      loopVoices.current = []
      stopArrangerEngine()
      heldLeftMidisRef.current.clear()
      glissPointersRef.current.clear()
      voices.current.clear()
      activeInputs.current.clear()
      pendingNotes.current.clear()
      if (vocoderChain.current) {
        try {
          vocoderChain.current.carrier.stop()
        } catch {
          // Il carrier potrebbe essere già fermo.
        }
        for (const node of vocoderChain.current.nodes) {
          try {
            node.disconnect()
          } catch {
            // Nodo già scollegato.
          }
        }
        vocoderChain.current = null
      }
      mixer.current?.disconnect()
      mixer.current = null
    }
  }, [endNote, startNote])

  // ===== GLISSANDO MOUSE / TOUCH: ogni tasto attraversato suona e si illumina, la voce precedente sfuma dolcemente =====
  const releaseGlissPointer = useCallback((pointerId: number) => {
    const tracked = glissPointersRef.current.get(pointerId)
    if (!tracked) return
    glissPointersRef.current.delete(pointerId)
    endNote(tracked.noteId)
  }, [endNote])

  const beginGlissAt = useCallback((pointerId: number, midi: number) => {
    const existing = glissPointersRef.current.get(pointerId)
    if (existing && existing.midi === midi) return
    if (existing) {
      const previous = voices.current.get(existing.noteId)
      if (previous) {
        // Chiusura morbida della voce precedente: fade 40 ms + rimozione, nessun accumulo di voci.
        previous.voices.forEach((voice) => voice.fadeOut(0.04))
        voices.current.delete(existing.noteId)
        pendingNotes.current.delete(existing.noteId)
      }
      endNote(existing.noteId)
    }
    const noteId = `gliss:${pointerId}:${++voiceSeqRef.current}`
    glissPointersRef.current.set(pointerId, { noteId, midi })
    void startNote(noteId, midi + transposeRef.current + (octaveRef.current - 3) * 12)
  }, [endNote, startNote])

  const handlePianoKeyDown = useCallback((event: React.PointerEvent<HTMLButtonElement>, midi: number) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    beginGlissAt(event.pointerId, midi)
  }, [beginGlissAt])

  const handlePianoKeyEnter = useCallback((event: React.PointerEvent<HTMLButtonElement>, midi: number) => {
    if (event.pointerType === 'mouse' && event.buttons !== 1) return
    if (glissPointersRef.current.has(event.pointerId)) beginGlissAt(event.pointerId, midi)
  }, [beginGlissAt])

  const handlePianoKeyUp = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    releaseGlissPointer(event.pointerId)
  }, [releaseGlissPointer])

  const handlePianoKeyLeave = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const tracked = glissPointersRef.current.get(event.pointerId)
    if (!tracked) return
    // Mouse con tasto premuto: il passaggio al tasto adiacente è gestito da onPointerMove/onPointerEnter (glissando continuo).
    if (event.pointerType === 'mouse' && event.buttons === 1) return
    const under = document.elementFromPoint(event.clientX, event.clientY)
    const keyUnder = under instanceof Element ? under.closest<HTMLElement>('[data-piano-midi]') : null
    if (keyUnder && keyUnder.dataset.pianoMidi === String(tracked.midi)) return
    releaseGlissPointer(event.pointerId)
  }, [releaseGlissPointer])

  const handleKeyboardPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!glissPointersRef.current.has(event.pointerId)) return
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      releaseGlissPointer(event.pointerId)
      return
    }
    const under = document.elementFromPoint(event.clientX, event.clientY)
    const keyEl = under instanceof Element ? under.closest<HTMLElement>('[data-piano-midi]') : null
    if (!keyEl || !event.currentTarget.contains(keyEl)) {
      releaseGlissPointer(event.pointerId)
      return
    }
    const midi = Number(keyEl.dataset.pianoMidi)
    if (Number.isFinite(midi)) beginGlissAt(event.pointerId, midi)
  }, [beginGlissAt, releaseGlissPointer])

  const handleKeyboardPointerLeave = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!glissPointersRef.current.has(event.pointerId)) return
    if (event.pointerType === 'mouse' && event.buttons === 1) {
      const under = document.elementFromPoint(event.clientX, event.clientY)
      if (under instanceof Element && under.closest('[data-piano-midi]')) return
    }
    releaseGlissPointer(event.pointerId)
  }, [releaseGlissPointer])

  useEffect(() => {
    const handlePointerEnd = (event: PointerEvent) => releaseGlissPointer(event.pointerId)
    const handleReleaseAll = () => {
      for (const pointerId of [...glissPointersRef.current.keys()]) releaseGlissPointer(pointerId)
    }
    window.addEventListener('pointerup', handlePointerEnd)
    window.addEventListener('pointercancel', handlePointerEnd)
    window.addEventListener('blur', handleReleaseAll)
    return () => {
      window.removeEventListener('pointerup', handlePointerEnd)
      window.removeEventListener('pointercancel', handlePointerEnd)
      window.removeEventListener('blur', handleReleaseAll)
    }
  }, [releaseGlissPointer])

  // ===== 16 PERFORMANCE PADS: campioni completi sintetizzati offline, cache, choke e flash RGB =====
  const getPadSample = useCallback((index: number): Promise<AudioBuffer> => {
    const cached = padBuffersRef.current.get(index)
    if (cached) return Promise.resolve(cached)
    const pending = padRenderPromisesRef.current.get(index)
    if (pending) return pending
    const promise = renderPerformancePadSample(index)
      .then((buffer) => {
        padBuffersRef.current.set(index, buffer)
        padRenderPromisesRef.current.delete(index)
        return buffer
      })
      .catch((renderError) => {
        padRenderPromisesRef.current.delete(index)
        throw renderError
      })
    padRenderPromisesRef.current.set(index, promise)
    return promise
  }, [])

  const flashPad = useCallback((index: number) => {
    setActivePads((current) => new Set(current).add(index))
    const existingTimer = padFlashTimersRef.current.get(index)
    if (existingTimer !== undefined) window.clearTimeout(existingTimer)
    const timer = window.setTimeout(() => {
      padFlashTimersRef.current.delete(index)
      setActivePads((current) => {
        const next = new Set(current)
        next.delete(index)
        return next
      })
    }, 240)
    padFlashTimersRef.current.set(index, timer)
  }, [])

  const triggerPerformancePad = useCallback(async (index: number) => {
    const padIndex = ((index % RHYTHM_PAD_LABELS.length) + RHYTHM_PAD_LABELS.length) % RHYTHM_PAD_LABELS.length
    flashPad(padIndex)
    try {
      const context = await audioEngine.getSharedAudioContext()
      const output = audioEngine.masterGain
      if (!output) return
      let buffer = customPadBuffersRef.current.get(padIndex)
      if (!buffer) buffer = await getPadSample(padIndex)
      if (!buffer) return
      const now = context.currentTime
      const previous = padSourcesRef.current.get(padIndex)
      if (previous) {
        padSourcesRef.current.delete(padIndex)
        try {
          previous.gain.gain.cancelScheduledValues(now)
          previous.gain.gain.setTargetAtTime(0.0001, now, 0.006)
          previous.source.stop(now + 0.04)
        } catch {
          // sorgente già terminata
        }
      }
      const source = context.createBufferSource()
      source.buffer = buffer
      const gain = context.createGain()
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.86, now + 0.006)
      gain.gain.setValueAtTime(0.86, Math.max(now + 0.007, now + Math.max(0.05, buffer.duration - 0.04)))
      gain.gain.linearRampToValueAtTime(0.0001, now + buffer.duration + 0.02)
      source.connect(gain)
      gain.connect(output)
      const entry = { source, gain }
      padSourcesRef.current.set(padIndex, entry)
      source.onended = () => {
        if (padSourcesRef.current.get(padIndex) === entry) padSourcesRef.current.delete(padIndex)
        try {
          source.disconnect()
          gain.disconnect()
        } catch {
          // nodi già scollegati
        }
      }
      source.start(now)
    } catch (padError) {
      console.error('Unable to play performance pad', padError)
      setError(padError instanceof Error ? padError.message : 'Impossibile riprodurre il performance pad.')
    }
  }, [flashPad, getPadSample])

  useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    RHYTHM_PAD_LABELS.forEach((_, index) => {
      const timer = window.setTimeout(() => {
        if (!cancelled) void getPadSample(index).catch(() => { /* preload silenzioso */ })
      }, 300 + index * 85)
      timers.push(timer)
    })
    return () => {
      cancelled = true
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [getPadSample])

  useEffect(() => () => {
    for (const timer of padFlashTimersRef.current.values()) window.clearTimeout(timer)
    padFlashTimersRef.current.clear()
    for (const entry of padSourcesRef.current.values()) {
      try {
        entry.gain.gain.cancelScheduledValues(0)
        entry.gain.gain.value = 0
        entry.source.stop()
      } catch {
        // sorgente già terminata
      }
    }
    padSourcesRef.current.clear()
  }, [])

  useEffect(() => {
    if (!mixer.current) return
    mixer.current.setLayer(0, layers[0])
    mixer.current.setLayer(1, layers[1])
  }, [layers])

  useEffect(() => {
    mixer.current?.setEffects({ ...effects, bpm })
  }, [bpm, effects])

  useEffect(() => {
    for (const active of voices.current.values()) {
      active.voices.forEach((voice) => voice.setExpressive(pitchBend, modulation))
    }
  }, [pitchBend, modulation])

  useEffect(() => {
    if (sustain) return
    // Rilascio morbido del pedale: dissolvenza 60 ms via setTargetAtTime, mai un taglio secco.
    for (const entry of sustainedVoices.current) entry.voice.fadeOut(0.06)
    sustainedVoices.current = []
  }, [sustain])

  // VOCODER ON/OFF: crossfade dry/wet a 15 ms (setTargetAtTime) sulle voci in corso.
  useEffect(() => {
    const chain = vocoderChain.current
    if (!chain) return
    const now = chain.input.context.currentTime
    chain.dry.gain.setTargetAtTime(vocoder ? 0 : 1, now, 0.015)
    chain.wet.gain.setTargetAtTime(vocoder ? 0.9 : 0, now, 0.015)
  }, [vocoder])

  // MASTER PA EQ: 3 bande LOW/MID/HIGH applicate al bus master (default 0 dB = trasparente).
  useEffect(() => {
    audioEngine.setPaEq(paEq)
  }, [paEq])

  // PA SAFE LIMITER: LED in tempo reale che misura il vero output post-tetto (-1.5 dBFS) + VU-METRO STEREO L/R a 12 LED.
  useEffect(() => {
    let frame = 0
    const floatSamples = new Float32Array(512)
    const byteSamples = new Uint8Array(512)
    const vuSamples = new Float32Array(512)
    const updateVuBar = (container: HTMLDivElement | null, level: number) => {
      if (!container) return
      const lit = Math.round(Math.max(0, Math.min(1, level)) * container.children.length)
      for (let index = 0; index < container.children.length; index++) {
        const led = container.children[index] as HTMLElement
        led.classList.toggle('on', index < lit)
      }
    }
    const readVuLevel = (analyser: AnalyserNode): number => {
      if (typeof analyser.getFloatTimeDomainData === 'function') {
        analyser.getFloatTimeDomainData(vuSamples)
        let sum = 0
        for (let index = 0; index < vuSamples.length; index++) sum += vuSamples[index] * vuSamples[index]
        const rms = Math.sqrt(sum / vuSamples.length)
        const db = 20 * Math.log10(rms + 0.000001)
        return Math.max(0, Math.min(1, (db + 42) / 42))
      }
      analyser.getByteTimeDomainData(byteSamples)
      let peak = 0
      for (let index = 0; index < byteSamples.length; index++) peak = Math.max(peak, Math.abs(byteSamples[index] - 128) / 128)
      const db = 20 * Math.log10(peak + 0.000001)
      return Math.max(0, Math.min(1, (db + 42) / 42))
    }
    const poll = () => {
      let analyser = paAnalyserRef.current
      if (!analyser) {
        analyser = audioEngine.createProtectedOutputAnalyser()
        if (analyser) paAnalyserRef.current = analyser
      }
      if (!paVuSplitterRef.current) {
        const master = audioEngine.masterGain
        if (master) {
          try {
            const context = master.context
            const splitter = context.createChannelSplitter(2)
            const analyserL = context.createAnalyser()
            analyserL.fftSize = 512
            analyserL.smoothingTimeConstant = 0.2
            const analyserR = context.createAnalyser()
            analyserR.fftSize = 512
            analyserR.smoothingTimeConstant = 0.2
            master.connect(splitter)
            splitter.connect(analyserL, 0)
            splitter.connect(analyserR, 1)
            paVuSplitterRef.current = splitter
            paVuAnalyserLRef.current = analyserL
            paVuAnalyserRRef.current = analyserR
          } catch {
            // VU meter non disponibile in questo contesto audio
          }
        }
      }
      const analyserL = paVuAnalyserLRef.current
      const analyserR = paVuAnalyserRRef.current
      if (analyserL && analyserR) {
        const vu = paVuLevelRef.current
        vu.l = Math.max(readVuLevel(analyserL), vu.l * 0.88 - 0.006)
        vu.r = Math.max(readVuLevel(analyserR), vu.r * 0.88 - 0.006)
        updateVuBar(paVuLRef.current, vu.l)
        updateVuBar(paVuRRef.current, vu.r)
      }
      if (analyser) {
        let peak = 0
        if (typeof analyser.getFloatTimeDomainData === 'function') {
          analyser.getFloatTimeDomainData(floatSamples)
          for (let index = 0; index < floatSamples.length; index++) peak = Math.max(peak, Math.abs(floatSamples[index]))
        } else {
          analyser.getByteTimeDomainData(byteSamples)
          for (let index = 0; index < byteSamples.length; index++) peak = Math.max(peak, Math.abs(byteSamples[index] - 128) / 128)
        }
        const db = peak > 0.00001 ? 20 * Math.log10(peak) : -90
        const safe = db <= -1.5 + 0.03
        const led = paSafeLedRef.current
        const readout = paSafeTextRef.current
        if (led) {
          led.classList.toggle('idle', peak <= 0.002)
          led.classList.toggle('safe', peak > 0.002 && safe && peak <= 0.76)
          led.classList.toggle('hot', peak > 0.76 && safe)
          led.classList.toggle('over', !safe)
        }
        const stripLed = paStripLedRef.current
        if (stripLed) {
          stripLed.classList.toggle('idle', peak <= 0.002)
          stripLed.classList.toggle('safe', peak > 0.002 && safe && peak <= 0.76)
          stripLed.classList.toggle('hot', peak > 0.76 && safe)
          stripLed.classList.toggle('over', !safe)
        }
        if (readout) {
          readout.textContent = peak <= 0.002
            ? 'SAFE · STANDBY'
            : safe
              ? (peak > 0.76 ? `LIMITER OK ${db.toFixed(1)} dBFS` : `SAFE ${db.toFixed(1)} dBFS`)
              : `OVER ${db.toFixed(1)} dBFS`
        }
      }
      frame = window.requestAnimationFrame(poll)
    }
    frame = window.requestAnimationFrame(poll)
    return () => {
      window.cancelAnimationFrame(frame)
      audioEngine.releaseProtectedOutputAnalyser(paAnalyserRef.current)
      paAnalyserRef.current = null
      const splitter = paVuSplitterRef.current
      if (splitter) {
        try {
          audioEngine.masterGain?.disconnect(splitter)
        } catch {
          // già scollegato
        }
        try {
          splitter.disconnect()
        } catch {
          // già scollegato
        }
        paVuSplitterRef.current = null
      }
      try {
        paVuAnalyserLRef.current?.disconnect()
        paVuAnalyserRRef.current?.disconnect()
      } catch {
        // già scollegati
      }
      paVuAnalyserLRef.current = null
      paVuAnalyserRRef.current = null
    }
  }, [])

  // ===== TOUCH STRIP VERTICALE (REPEAT / FILTER / PITCH + HOLD) =====
  const applyCutoffSweep = useCallback((nextCutoff: number) => {
    const clamped = Math.max(TOUCH_STRIP_CUTOFF_MIN, Math.min(TOUCH_STRIP_CUTOFF_MAX, nextCutoff))
    setCutoff(clamped)
    for (const active of voices.current.values()) active.voices.forEach((voice) => voice.setCutoff(clamped))
    for (const entry of sustainedVoices.current) entry.voice.setCutoff(clamped)
    for (const entry of loopVoices.current) entry.voice.setCutoff(clamped)
    for (const entry of rollVoicesRef.current) entry.voice.setCutoff(clamped)
  }, [])

  const applyPitchStrip = useCallback((nextBend: number) => {
    const clamped = Math.max(-2, Math.min(2, nextBend))
    setPitchBend(clamped)
    for (const active of voices.current.values()) active.voices.forEach((voice) => voice.setExpressive(clamped, modulation))
    for (const entry of sustainedVoices.current) entry.voice.setExpressive(clamped, modulation)
    for (const entry of loopVoices.current) entry.voice.setExpressive(clamped, 0)
    for (const entry of rollVoicesRef.current) entry.voice.setExpressive(clamped, 0)
  }, [modulation])

  const collectRollNotes = useCallback((): number[] => {
    const held = [...new Set([...voices.current.values()].flatMap((group) => group.voiceMidis?.length ? group.voiceMidis : group.midis))]
    if (held.length) return held
    const sustained = [...new Set(sustainedVoices.current.map((entry) => entry.midi))]
    if (sustained.length) return sustained
    if (lastPlayedMidisRef.current.length) return [...lastPlayedMidisRef.current]
    return [60]
  }, [])

  const updateStripFromPointer = (clientY: number) => {
    const rail = stripRailRef.current
    if (!rail) return
    const rect = rail.getBoundingClientRect()
    if (rect.height <= 0) return
    const next = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height))
    setStripValue(next)
    if (stripMode === 'filter') applyCutoffSweep(stripNormToCutoff(next))
    else if (stripMode === 'pitch') applyPitchStrip((next - 0.5) * 4)
  }

  const handleStripDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    stripDragRef.current = true
    if (!stripHold && stripMode === 'filter') stripBaseCutoffRef.current = cutoff
    if (stripMode === 'repeat') rollNotesRef.current = collectRollNotes()
    setStripTouching(true)
    updateStripFromPointer(event.clientY)
  }

  const handleStripMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!stripDragRef.current) return
    updateStripFromPointer(event.clientY)
  }

  const handleStripUp = () => {
    if (!stripDragRef.current) return
    stripDragRef.current = false
    setStripTouching(false)
    if (stripHold) return
    if (stripMode === 'filter') {
      applyCutoffSweep(stripBaseCutoffRef.current)
      setStripValue(cutoffToStripNorm(stripBaseCutoffRef.current))
    } else if (stripMode === 'pitch') {
      applyPitchStrip(0)
      setStripValue(0.5)
    }
  }

  const adjustStripValue = (next: number) => {
    const clamped = Math.max(0, Math.min(1, next))
    setStripValue(clamped)
    if (stripMode === 'filter') applyCutoffSweep(stripNormToCutoff(clamped))
    else if (stripMode === 'pitch') applyPitchStrip((clamped - 0.5) * 4)
  }

  const handleStripKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault()
      adjustStripValue(stripValue + 0.05)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault()
      adjustStripValue(stripValue - 0.05)
    } else if (event.key === 'Home') {
      event.preventDefault()
      adjustStripValue(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      adjustStripValue(1)
    }
  }

  const handleStripKeyUp = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (stripHold) return
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    if (stripMode === 'filter') {
      applyCutoffSweep(stripBaseCutoffRef.current)
      setStripValue(cutoffToStripNorm(stripBaseCutoffRef.current))
    } else if (stripMode === 'pitch') {
      applyPitchStrip(0)
      setStripValue(0.5)
    }
  }

  const handleToggleStripHold = () => {
    const next = !stripHold
    if (next) {
      if (!stripTouching && stripMode === 'filter') stripBaseCutoffRef.current = cutoff
      if (stripMode === 'repeat') rollNotesRef.current = collectRollNotes()
    } else if (!stripTouching) {
      if (stripMode === 'filter') {
        applyCutoffSweep(stripBaseCutoffRef.current)
        setStripValue(cutoffToStripNorm(stripBaseCutoffRef.current))
      } else if (stripMode === 'pitch') {
        applyPitchStrip(0)
        setStripValue(0.5)
      }
    }
    setStripHold(next)
  }

  const handleStripModeChange = (mode: TouchStripMode) => {
    if (mode === stripMode) return
    if (stripMode === 'filter' && stripHold) applyCutoffSweep(stripBaseCutoffRef.current)
    if (stripMode === 'pitch') applyPitchStrip(0)
    stripDragRef.current = false
    setStripTouching(false)
    setStripHold(false)
    setStripMode(mode)
    if (mode === 'filter') {
      stripBaseCutoffRef.current = cutoff
      setStripValue(cutoffToStripNorm(cutoff))
    } else if (mode === 'pitch') setStripValue(0.5)
    else {
      rollNotesRef.current = collectRollNotes()
      setStripValue(0.75)
    }
  }

  const rollActive = stripMode === 'repeat' && (stripTouching || stripHold)

  // REPEAT: rullate ritmiche sincronizzate (1/8, 1/16, 1/32) con auto-gain anti-saturazione.
  useEffect(() => {
    if (!rollActive) return
    let cancelled = false
    let nextTime = 0
    let step = 0
    const scheduler = window.setInterval(() => {
      if (cancelled) return
      const context = audioEngine.masterGain?.context
      const layerIndex: 0 | 1 | null = enabledLayers.current[0] ? 0 : enabledLayers.current[1] ? 1 : null
      if (!context || layerIndex === null) return
      let mixerNode: PianoMixer
      try {
        mixerNode = ensurePianoMixer(context)
      } catch {
        return
      }
      const notes = rollNotesRef.current.length ? rollNotesRef.current : [60]
      const stepSeconds = (60 / Math.max(40, Math.min(240, bpmRef.current))) * ROLL_DIVISION_BEATS[rollDivision]
      const now = context.currentTime
      rollVoicesRef.current = rollVoicesRef.current.filter((entry) => entry.endsAt > now - 0.25)
      if (!nextTime || nextTime < now - 0.05) nextTime = Math.ceil((now + 0.025) / stepSeconds) * stepSeconds
      while (nextTime < now + 0.1) {
        const settings = synthSettings.current
        const layer = layerSettings.current[layerIndex]
        const intensity = 0.35 + 0.65 * stripValueRef.current
        const autoGain = 0.35 / Math.sqrt(Math.max(1, countSoundVoices() + loopVoices.current.length + rollVoicesRef.current.length + 1))
        const voice = MathSoundLab.startPianoNote(
          context,
          mixerNode.input[layerIndex],
          notes[step % notes.length],
          layer.preset,
          settings.cutoff,
          0,
          Math.min(0.95, 0.52 + intensity * 0.32),
          nextTime,
          autoGain,
          settings.q,
          settings.attack,
          settings.release,
          settings.detune,
          settings.drive,
          settings.decay,
          settings.sustainLevel,
          settings.glide,
          undefined,
          settings.unison,
        )
        voice.setExpressive(expressiveness.current.pitchBend, 0)
        voice.release(nextTime + Math.max(0.035, stepSeconds * 0.72))
        rollVoicesRef.current.push({ voice, endsAt: nextTime + stepSeconds + Math.max(0.3, settings.release) })
        nextTime += stepSeconds
        step++
      }
    }, 25)
    return () => {
      cancelled = true
      window.clearInterval(scheduler)
      for (const entry of rollVoicesRef.current) entry.voice.fadeOut(0.02)
      rollVoicesRef.current = []
    }
  }, [rollActive, rollDivision, ensurePianoMixer, countSoundVoices])

  // ===== STEP SEQUENCER 16-STEP: riproduce gli step attivi sincronizzati col BPM =====
  useEffect(() => {
    if (!stepSeqPlaying || stepSeqActive.size === 0 || !arrangerPlaying) return
    let cancelled = false
    let nextTime = 0
    let currentStep = 0
    const scheduler = window.setInterval(() => {
      if (cancelled) return
      const context = audioEngine.masterGain?.context
      if (!context) return
      const now = context.currentTime
      const stepSeconds = (60 / Math.max(40, Math.min(240, arrangerBpmRef.current))) / 4
      if (!nextTime || nextTime < now - 0.05) nextTime = Math.ceil((now + 0.025) / stepSeconds) * stepSeconds
      while (nextTime < now + 0.1) {
        const step = currentStep % 16
        setStepSeqCurrentStep(step)
        if (stepSeqActive.has(step)) {
          // Trigger drum hit on active step
          const drumPadIndex = step % DRUM_KIT_PADS.length
          const pad = DRUM_KIT_PADS[drumPadIndex]
          if (pad) {
            const settings = synthSettings.current
            const layerIndex: 0 | 1 | null = enabledLayers.current[0] ? 0 : enabledLayers.current[1] ? 1 : null
            if (layerIndex !== null) {
              try {
                const mixerNode = ensurePianoMixer(context)
                const autoGain = 0.35 / Math.sqrt(Math.max(1, countSoundVoices() + 1))
                const voice = MathSoundLab.startPianoNote(
                  context,
                  mixerNode.input[layerIndex],
                  36 + (step % 12), // Map step to a drum note
                  'drumKit',
                  settings.cutoff,
                  0,
                  0.7,
                  nextTime,
                  autoGain,
                  settings.q,
                  settings.attack,
                  settings.release,
                  settings.detune,
                  settings.drive,
                  settings.decay,
                  settings.sustainLevel,
                  settings.glide,
                  undefined,
                  settings.unison,
                )
                voice.release(nextTime + stepSeconds * 0.5)
              } catch {
                // Ignore mixer errors
              }
            }
          }
        }
        nextTime += stepSeconds
        currentStep++
      }
    }, 25)
    return () => {
      cancelled = true
      window.clearInterval(scheduler)
      setStepSeqCurrentStep(0)
    }
  }, [stepSeqPlaying, stepSeqActive, arrangerPlaying, arrangerBpm])

  const effectiveStripValue = stripMode === 'pitch'
    ? Math.max(0, Math.min(1, 0.5 + pitchBend / 4))
    : stripMode === 'filter'
      ? cutoffToStripNorm(cutoff)
      : (stripTouching || stripHold ? stripValue : 0)

  const stripReadout = stripMode === 'repeat'
    ? `${rollActive ? 'ROLL' : 'READY'} · 1/${rollDivision}`
    : stripMode === 'filter'
      ? (cutoff >= 1000 ? `${(cutoff / 1000).toFixed(1)} kHz` : `${Math.round(cutoff)} Hz`)
      : `${pitchBend > 0 ? '+' : ''}${pitchBend.toFixed(2)} st`

  // Cambio timbro / layer: fade-out 12 ms delle voci precedenti e riattacco immediato col nuovo timbro.
  const restrikeVoices = useCallback(() => {
    const held = [...voices.current.entries()]
    if (held.length === 0) return
    if (recordingStartedAt.current !== null) return
    for (const [, group] of held) group.voices.forEach((voice) => voice.fadeOut(0.012))
    voices.current.clear()
    for (const [id, group] of held) {
      if (group.trigger === undefined) continue
      activeInputs.current.delete(id)
      void startNote(id, group.trigger, 0.78)
    }
  }, [startNote])

  const applyLayerPreset = useCallback((layerIndex: 0 | 1, preset: PianoPreset) => {
    setLayers((current) => {
      const next: [PianoLayerSettings, PianoLayerSettings] = [{ ...current[0] }, { ...current[1] }]
      next[layerIndex] = { ...next[layerIndex], preset }
      return next
    })
    restrikeVoices()
  }, [restrikeVoices])

  const selectTimbre = useCallback((preset: PianoPreset) => {
    applyLayerPreset(activeLayers[0] ? 0 : 1, preset)
  }, [activeLayers, applyLayerPreset])

  useEffect(() => {
    if (!arpeggiator) return
    let nextTime = 0
    let step = 0
    const scheduler = window.setInterval(() => {
      const context = audioEngine.masterGain?.context
      const notes = [...new Set([...voices.current.values()].flatMap((active) => active.midis))].sort((a, b) => a - b)
      const layerIndex = enabledLayers.current[0] ? 0 : enabledLayers.current[1] ? 1 : null
      if (!context || !mixer.current || layerIndex === null || notes.length === 0) return
      const stepSeconds = (60 / Math.max(40, Math.min(240, bpm)) / arpDivision)
      if (!nextTime || nextTime < context.currentTime) {
        nextTime = Math.ceil((context.currentTime + 0.03) / stepSeconds) * stepSeconds
      }
      while (nextTime < context.currentTime + 0.1) {
        const midi = notes[step % notes.length]
        const layer = layerSettings.current[layerIndex]
        const arpSettings = synthSettings.current
        const arpGain = 0.35 / Math.sqrt(Math.max(1, countSoundVoices() + loopVoices.current.length + 1))
        const voice = MathSoundLab.startPianoNote(context, mixer.current.input[layerIndex], midi, layer.preset, arpSettings.cutoff, 0, 0.56, nextTime, arpGain, arpSettings.q, arpSettings.attack, arpSettings.release, arpSettings.detune, arpSettings.drive, arpSettings.decay, arpSettings.sustainLevel, arpSettings.glide, undefined, arpSettings.unison)
        voice.release(nextTime + stepSeconds * 0.82)
        nextTime += stepSeconds
        step++
      }
    }, 25)
    return () => {
      window.clearInterval(scheduler)
      nextTime = 0
    }
  }, [arpeggiator, arpDivision, bpm])

  // PLAY LOOP: riproduce la melodia registrata in sincrono, con auto-gain anti-saturazione.
  useEffect(() => {
    if (!loopPlaying || loopSequence.current.length === 0) return
    let cancelled = false
    loopStartRef.current = 0
    const scheduler = window.setInterval(() => {
      if (cancelled) return
      const context = audioEngine.masterGain?.context
      const mixerNode = mixer.current
      if (!context || !mixerNode) return
      const now = context.currentTime
      const barSeconds = 240 / Math.max(40, Math.min(240, bpmRef.current))
      const duration = Math.max(0.3, loopDuration.current || barSeconds * loopBars)
      loopVoices.current = loopVoices.current.filter((entry) => entry.endsAt > now - 0.5)
      if (loopStartRef.current === 0 || loopStartRef.current < now - 0.05) loopStartRef.current = now + 0.06
      while (loopStartRef.current < now + 0.12) {
        const settings = synthSettings.current
        const layerIndex: 0 | 1 | null = enabledLayers.current[0] ? 0 : enabledLayers.current[1] ? 1 : null
        if (layerIndex !== null) {
          const layer = layerSettings.current[layerIndex]
          for (const note of loopSequence.current) {
            const noteStart = loopStartRef.current + note.start
            if (noteStart < now - 0.02) continue
            const autoGain = 0.35 / Math.sqrt(Math.max(1, countSoundVoices() + loopVoices.current.length + 1))
            const voice = MathSoundLab.startPianoNote(
              context,
              mixerNode.input[layerIndex],
              note.midi,
              layer.preset,
              settings.cutoff,
              Math.max(settings.effects.delay, settings.effects.reverb),
              note.velocity * 0.9,
              noteStart,
              autoGain,
              settings.q,
              settings.attack,
              settings.release,
              settings.detune,
              settings.drive,
              settings.decay,
              settings.sustainLevel,
              settings.glide,
              undefined,
              settings.unison,
            )
            voice.release(noteStart + Math.max(0.06, note.duration))
            loopVoices.current.push({ voice, endsAt: noteStart + note.duration + Math.max(0.6, settings.release) })
          }
        }
        loopStartRef.current += duration
      }
    }, 25)
    return () => {
      cancelled = true
      window.clearInterval(scheduler)
      for (const entry of loopVoices.current) entry.voice.fadeOut(0.012)
      loopVoices.current = []
    }
  }, [loopPlaying, loopBars, bpm])

  // MINI-JOG SCRATCH: trascinando in verticale si applica un pitch-bend/scratch alle voci del loop.
  const handleJogDown = (event: React.PointerEvent) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    jogDragRef.current = { active: true, startY: event.clientY, bend: 0 }
  }
  const handleJogMove = (event: React.PointerEvent) => {
    const drag = jogDragRef.current
    if (!drag.active) return
    const delta = drag.startY - event.clientY
    const bend = Math.max(-2, Math.min(2, delta / 26))
    drag.bend = bend
    if (jogNeedleRef.current) jogNeedleRef.current.style.transform = `translate(-50%, -100%) rotate(${delta * 2.4}deg)`
    for (const entry of loopVoices.current) entry.voice.setExpressive(bend, 0)
  }
  const handleJogUp = () => {
    if (!jogDragRef.current.active) return
    jogDragRef.current = { active: false, startY: 0, bend: 0 }
    if (jogNeedleRef.current) jogNeedleRef.current.style.transform = 'translate(-50%, -100%) rotate(0deg)'
    for (const entry of loopVoices.current) entry.voice.setExpressive(0, 0)
  }

  // Oscilloscopio live sul master con 4 modalità: ONDA NEON, SPETTRO LED, LISSAJOUS, DOPPIA ONDA.
  useEffect(() => {
    const timeBuffer = new Uint8Array(1024)
    let frequencyBuffer: Uint8Array<ArrayBuffer> | null = null
    let previousBuffer: Uint8Array<ArrayBuffer> | null = null
    let connectedSource: GainNode | null = null

    const draw = () => {
      const canvas = waveformRef.current
      const source = audioEngine.masterGain
      if (source && !analyserRef.current) {
        try {
          const analyser = source.context.createAnalyser()
          analyser.fftSize = timeBuffer.length
          analyser.smoothingTimeConstant = 0.55
          source.connect(analyser)
          connectedSource = source
          analyserRef.current = analyser
        } catch (analyserError) {
          console.warn('Oscilloscopio non disponibile', analyserError)
        }
      }

      const ctx = canvas?.getContext('2d')
      if (canvas && ctx) {
        const parent = canvas.parentElement
        const parentRect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect()
        const width = Math.max(300, Math.floor((parentRect.width || canvas.clientWidth || 640)))
        const height = Math.max(1, Math.floor(parentRect.height || canvas.clientHeight || 48))
        const pixelRatio = Math.min(2, window.devicePixelRatio || 1)
        const pixelWidth = Math.round(width * pixelRatio)
        const pixelHeight = Math.round(height * pixelRatio)
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }
        ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
        ctx.clearRect(0, 0, width, height)
        ctx.fillStyle = '#07090d'
        ctx.fillRect(0, 0, width, height)

        ctx.strokeStyle = 'rgba(34, 211, 238, 0.07)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let column = 1; column < 8; column++) {
          const x = Math.round((width / 8) * column) + 0.5
          ctx.moveTo(x, 0)
          ctx.lineTo(x, height)
        }
        ctx.moveTo(0, height / 2 + 0.5)
        ctx.lineTo(width, height / 2 + 0.5)
        ctx.stroke()

        const analyser = analyserRef.current
        const mode = scopeModeRef.current
        let peak = 0
        if (analyser) {
          analyser.getByteTimeDomainData(timeBuffer)
          for (const sample of timeBuffer) peak = Math.max(peak, Math.abs(sample - 128) / 128)
        }

        if (mode === 'spectrum' && analyser) {
          // SPETTRO LED: barre a segmenti con scala logaritmica - MULTI-COLORE NEON (Ciano, Oro, Magenta/Viola, Verde Smeraldo con glow)
          if (!frequencyBuffer || frequencyBuffer.length !== analyser.frequencyBinCount) {
            frequencyBuffer = new Uint8Array(analyser.frequencyBinCount)
          }
          analyser.getByteFrequencyData(frequencyBuffer)
          const barCount = 48
          const gap = 1.2
          const barWidth = Math.max(1, (width - gap * (barCount - 1)) / barCount)
          for (let bar = 0; bar < barCount; bar++) {
            const binStart = Math.floor(Math.pow(bar / barCount, 1.6) * frequencyBuffer.length * 0.75)
            const binEnd = Math.max(binStart + 1, Math.floor(Math.pow((bar + 1) / barCount, 1.6) * frequencyBuffer.length * 0.75))
            let value = 0
            for (let bin = binStart; bin < binEnd && bin < frequencyBuffer.length; bin++) value = Math.max(value, frequencyBuffer[bin])
            const level = Math.max(0.02, value / 255)
            const barHeight = level * height * 0.94
            const x = bar * (barWidth + gap)
            // Multi-color gradient based on bar position - ciano, oro, magenta/viola, verde smeraldo
            const hue = (bar / barCount) * 360
            const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight)
            if (hue < 90) { // Ciano to Verde
              gradient.addColorStop(0, '#06b6d4')
              gradient.addColorStop(0.4, '#22d3ee')
              gradient.addColorStop(0.7, '#10b981')
              gradient.addColorStop(1, '#34d399')
            } else if (hue < 180) { // Verde to Giallo/Oro
              gradient.addColorStop(0, '#10b981')
              gradient.addColorStop(0.4, '#34d399')
              gradient.addColorStop(0.7, '#fbbf24')
              gradient.addColorStop(1, '#fcd34d')
            } else if (hue < 270) { // Oro to Magenta/Viola
              gradient.addColorStop(0, '#fbbf24')
              gradient.addColorStop(0.4, '#f472b6')
              gradient.addColorStop(0.7, '#c084fc')
              gradient.addColorStop(1, '#a855f7')
            } else { // Viola to Ciano
              gradient.addColorStop(0, '#a855f7')
              gradient.addColorStop(0.4, '#c084fc')
              gradient.addColorStop(0.7, '#22d3ee')
              gradient.addColorStop(1, '#06b6d4')
            }
            ctx.save()
            ctx.shadowColor = hue < 90 ? '#22d3ee' : hue < 180 ? '#34d399' : hue < 270 ? '#c084fc' : '#22d3ee'
            ctx.shadowBlur = 10
            ctx.fillStyle = gradient
            const segments = Math.max(1, Math.floor(barHeight / 3.5))
            for (let segment = 0; segment < segments; segment++) {
              ctx.fillRect(x, height - (segment + 1) * 3.5 + 0.5, barWidth, 2.2)
            }
            ctx.restore()
          }
        } else if (mode === 'lissajous' && analyser && peak > 0.01) {
          // LISSAJOUS: diagramma di fase X/Y - MULTI-COLORE NEON con gradiente animato
          const lag = Math.max(1, Math.floor(timeBuffer.length / 16))
          const time = performance.now() / 3000
          ctx.save()
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          // Multiple passes for rich neon glow effect
          for (let pass = 0; pass < 3; pass++) {
            const gradient = ctx.createLinearGradient(0, 0, width, height)
            const phase = time + pass * 0.33
            gradient.addColorStop(0, `hsl(${Math.sin(phase) * 60 + 180}, 100%, 60%)`) // Ciano-Viola
            gradient.addColorStop(0.5, `hsl(${Math.sin(phase + 1) * 60 + 300}, 100%, 65%)`) // Magenta
            gradient.addColorStop(1, `hsl(${Math.sin(phase + 2) * 60 + 120}, 100%, 60%)`) // Verde
            ctx.strokeStyle = gradient
            ctx.shadowColor = pass === 0 ? '#22d3ee' : pass === 1 ? '#c084fc' : '#34d399'
            ctx.shadowBlur = 16 - pass * 4
            ctx.lineWidth = 2.5 - pass * 0.6
            ctx.globalAlpha = 1 - pass * 0.25
            ctx.beginPath()
            for (let index = 0; index < timeBuffer.length - lag; index++) {
              const x = (timeBuffer[index] - 128) / 128
              const y = (timeBuffer[index + lag] - 128) / 128
              const px = width / 2 + x * width * 0.44
              const py = height / 2 - y * height * 0.44
              if (index === 0) ctx.moveTo(px, py)
              else ctx.lineTo(px, py)
            }
            ctx.stroke()
          }
          ctx.restore()
        } else {
          // ONDA NEON / DOPPIA ONDA: onda a tempo reale con MULTI-COLORE NEON GLOW
          const drawWave = (buffer: Uint8Array, stroke: string | CanvasGradient, glow: string, lineWidth: number, alpha: number) => {
            ctx.save()
            ctx.globalAlpha = alpha
            ctx.strokeStyle = stroke
            ctx.shadowColor = glow
            ctx.shadowBlur = 16
            ctx.lineWidth = lineWidth
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'
            ctx.beginPath()
            for (let index = 0; index < buffer.length; index++) {
              const sample = (buffer[index] - 128) / 128
              const x = (index / (buffer.length - 1)) * width
              const y = height / 2 - sample * height * 0.45
              if (index === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            }
            ctx.stroke()
            ctx.restore()
          }
          ctx.save()
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          if (analyser && peak > 0.015) {
            const time = performance.now() / 2000
            // Main wave - multi-color animated gradient
            const mainGlow = ctx.createLinearGradient(0, 0, width, 0)
            mainGlow.addColorStop(0, `hsl(${Math.sin(time) * 30 + 190}, 100%, 55%)`) // Ciano
            mainGlow.addColorStop(0.33, `hsl(${Math.sin(time + 1) * 30 + 320}, 100%, 60%)`) // Magenta/Viola
            mainGlow.addColorStop(0.66, `hsl(${Math.sin(time + 2) * 30 + 60}, 100%, 55%)`) // Giallo/Oro
            mainGlow.addColorStop(1, `hsl(${Math.sin(time + 3) * 30 + 150}, 100%, 55%)`) // Verde Smeraldo
            drawWave(timeBuffer, mainGlow, '#22d3ee', 2.2, 1)
            // Secondary glow layer
            const subGlow = ctx.createLinearGradient(0, 0, width, 0)
            subGlow.addColorStop(0, '#06b6d4')
            subGlow.addColorStop(0.5, '#c084fc')
            subGlow.addColorStop(1, '#34d399')
            drawWave(timeBuffer, subGlow, '#c084fc', 1.2, 0.5)
            if (mode === 'dual' && previousBuffer && previousBuffer.length === timeBuffer.length) {
              const dualGlow = ctx.createLinearGradient(0, 0, width, 0)
              dualGlow.addColorStop(0, '#fbbf24')
              dualGlow.addColorStop(0.5, '#f472b6')
              dualGlow.addColorStop(1, '#a855f7')
              drawWave(previousBuffer, dualGlow, '#f472b6', 1.4, 0.45)
            }
          } else {
            // Idle state - pulsing multi-color line
            const time = performance.now() / 1500
            const pulse = 0.5 + Math.sin(time) * 0.3
            const idleGlow = ctx.createLinearGradient(0, 0, width, 0)
            idleGlow.addColorStop(0, `hsl(${Math.sin(time) * 40 + 180}, 100%, ${50 + pulse * 10}%)`)
            idleGlow.addColorStop(0.5, `hsl(${Math.sin(time + 1.5) * 40 + 300}, 100%, ${50 + pulse * 10}%)`)
            idleGlow.addColorStop(1, `hsl(${Math.sin(time + 3) * 40 + 120}, 100%, ${50 + pulse * 10}%)`)
            ctx.globalAlpha = pulse
            ctx.strokeStyle = idleGlow
            ctx.lineWidth = 1.8
            ctx.shadowBlur = 12 + pulse * 8
            ctx.shadowColor = '#22d3ee'
            ctx.beginPath()
            ctx.moveTo(0, height / 2)
            ctx.lineTo(width, height / 2)
            ctx.stroke()
          }
          ctx.restore()
        }

        if (!previousBuffer || previousBuffer.length !== timeBuffer.length) {
          previousBuffer = new Uint8Array(timeBuffer.length)
        }
        previousBuffer.set(timeBuffer)
      }
      waveformAnimRef.current = window.requestAnimationFrame(draw)
    }

    waveformAnimRef.current = window.requestAnimationFrame(draw)
    return () => {
      if (waveformAnimRef.current !== null) window.cancelAnimationFrame(waveformAnimRef.current)
      if (connectedSource && analyserRef.current) {
        try {
          connectedSource.disconnect(analyserRef.current)
        } catch {
          // Il nodo potrebbe essere già stato scollegato dal motore audio.
        }
      }
      analyserRef.current?.disconnect()
      analyserRef.current = null
    }
  }, [])

  const recordToPad = async () => {
    const startedAt = recordingStartedAt.current
    if (startedAt !== null) {
      recordingStartedAt.current = null
      setRecording(false)
      for (const id of [...activeInputs.current]) endNote(id)
      try {
        const currentSettings = synthSettings.current
        const rendered = await MathSoundLab.renderPianoSequence(sequence.current, layerSettings.current[0].preset, currentSettings.cutoff, Math.max(currentSettings.effects.delay, currentSettings.effects.reverb))
        await audioEngine.getSharedAudioContext()
        // Il campione registrato viene riprodotto dal pad corrispondente (1-16) e resta anche nel sampler deck.
        customPadBuffersRef.current.set(samplerSlot, rendered)
        audioEngine.setSamplerBuffer(samplerSlot % SAMPLER_PADS.length, rendered)
        setError(null)
        sequence.current = []
        noteEvents.current.clear()
        recordingOrigin.current = null
      } catch (recordError) {
        console.error('Unable to render piano melody to sampler', recordError)
        setError(recordError instanceof Error ? recordError.message : 'Impossibile registrare la melodia nel pad.')
      }
      return
    }
    sequence.current = []
    const now = performance.now()
    recordingStartedAt.current = now
    recordingOrigin.current = now
    setRecording(true)
    setError(null)
  }

  const toggleLoopRecording = () => {
    if (!loopRecording) {
      sequence.current = []
      noteEvents.current.clear()
      const now = performance.now()
      recordingStartedAt.current = now
      recordingOrigin.current = now
      loopSequence.current = []
      setLoopPlaying(false)
      setLoopRecording(true)
      setLoopNoteCount(0)
      setError(null)
      return
    }
    recordingStartedAt.current = null
    for (const id of [...activeInputs.current]) endNote(id)
    const barSeconds = 240 / Math.max(40, Math.min(240, bpm))
    loopDuration.current = barSeconds * loopBars
    loopSequence.current = sequence.current
      .filter((note) => note.start < loopDuration.current)
      .map((note) => { const start = note.start; return { ...note, start, duration: Math.max(0.05, Math.min(note.duration, loopDuration.current - start)) } })
    setLoopRecording(false)
    setLoopPlaying(loopSequence.current.length > 0)
    setLoopNoteCount(loopSequence.current.length)
    if (loopSequence.current.length === 0) setError('Suona almeno una nota per creare il loop.')
  }

  // INVIA A DECK A / B: renderizza il loop in WAV e lo carica istantaneamente sul deck DJ.
  const sendLoopToDeck = async (deck: DeckId) => {
    if (sendingDeck) return
    if (loopSequence.current.length === 0) {
      setError('Registra prima un loop (REC LOOP) da inviare ai deck.')
      return
    }
    setSendingDeck(deck)
    try {
      const settings = synthSettings.current
      const rendered = await MathSoundLab.renderPianoSequence(
        loopSequence.current,
        layerSettings.current[0].preset,
        settings.cutoff,
        Math.max(settings.effects.delay, settings.effects.reverb),
      )
      const blob = audioBufferToWavBlob(rendered)
      const file = new File([blob], `NC Live Loop ${Math.round(bpmRef.current)} BPM.wav`, { type: 'audio/wav' })
      if (onSendToDeck) await onSendToDeck(deck, file)
      else await audioEngine.loadTrack(deck, file)
      setError(null)
      setLoopSentDeck(deck)
      window.setTimeout(() => setLoopSentDeck((current) => current === deck ? null : current), 2400)
    } catch (sendError) {
      console.error('Unable to send live loop to deck', sendError)
      setError(sendError instanceof Error ? sendError.message : `Impossibile inviare il loop al Deck ${deck}.`)
    } finally {
      setSendingDeck(null)
    }
  }

  // Tastiera fissa C2-C6: 49 tasti (29 bianchi + 20 neri), come un arranger Pa5X.
  const baseMidi = 36
  const pianoNotes = Array.from({ length: 49 }, (_, index) => baseMidi + index)
  const whiteKeys = pianoNotes.filter((midi) => WHITE_NOTES.has(midi % 12))
  // ===== TONALITÀ / SCALA ATTIVA (KEY + SCALE) PER LIGHT GUIDE, ACCORDI AI E MINI-TASTIERA =====
  const keyRootPc = (() => {
    if (typeof activeKey === 'string') {
      const match = activeKey.trim().match(/^([A-Ga-g])([#b]?)/)
      if (match) {
        const base = NOTE_NAMES.indexOf(match[1].toUpperCase())
        if (base >= 0) return (base + (match[2] === '#' ? 1 : match[2] === 'b' ? 11 : 0)) % 12
      }
    }
    return 0
  })()
  const scalePitchClasses = guidedPitchClasses.length > 0
    ? [...new Set(guidedPitchClasses.map((pitchClass) => ((pitchClass % 12) + 12) % 12))].sort((a, b) => a - b)
    : SCALE_INTERVALS[scaleMode].map((interval) => (keyRootPc + interval) % 12).sort((a, b) => a - b)
  keyRootPcRef.current = keyRootPc
  scalePitchClassesRef.current = scalePitchClasses
  const keyDisplayLabel = activeKey ?? `${NOTE_NAMES[keyRootPc]} ${scaleMode}`
  const miniKeyboardNotes = Array.from({ length: 25 }, (_, index) => 60 + index)
  const octaveRangeLabel = `C${2 + octaveShift}-C${6 + octaveShift} · 4 OTTAVE`
  const keyboardSemitoneOffset = transpose + octaveShift * 12
  const isKeySounding = (midi: number) => activeNotes.has(midi + keyboardSemitoneOffset)
    || [...glissPointersRef.current.values()].some((tracked) => tracked.midi === midi)
  const togglePartMute = (id: PartControlId) => setPartMute((current) => ({ ...current, [id]: !current[id] }))
  const togglePartSolo = (id: PartControlId) => setPartSolo((current) => ({ ...current, [id]: !current[id] }))
  const toggleChordMemory = () => {
    if (!chordMemory) {
      const last = [...lastPlayedMidisRef.current].sort((a, b) => a - b)
      chordMemoryIntervalsRef.current = last.length >= 2
        ? [...new Set(last.map((note) => note - last[0]))]
        : [0, 4, 7]
    }
    setChordMemory((enabled) => !enabled)
  }
  const toggleDualLayer = () => {
    setActiveLayers((current) => {
      const bothActive = current[0] && current[1]
      return bothActive ? [true, false] : [true, true]
    })
  }
  const dualLayerActive = activeLayers[0] && activeLayers[1]
  const detectedChord = (() => {
    if (activeNotes.size < 3) return null
    const roots = [...new Set([...activeNotes].map((midi) => midi % 12))].sort((a, b) => a - b)
    const qualities: Array<[string, number[]]> = [['maj', [0, 4, 7]], ['m', [0, 3, 7]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['maj7', [0, 4, 7, 11]],]
    for (const pc of roots) {
      const intervals = roots.map((note) => (note - pc + 12) % 12)
      const match = qualities.find(([, pattern]) => pattern.every((step) => intervals.includes(step)))
      if (match) return `${NOTE_NAMES[pc]}${match[0]}`
      return roots.map((pc) => NOTE_NAMES[pc]).join(' ')
    }
  })()

  // Monitor accordi live: accordo rilevato dalle note tenute oppure accordo corrente del motore arranger.
  const monitorChordLabel = detectedChord ?? arrangerChordLabel(currentChordRef.current)
  const monitorChord = (() => {
    const label = monitorChordLabel
    const rootMatch = label.match(/^([A-G][#b]?)(.*)$/)
    if (!rootMatch) return { rootPc: keyRootPc, suffix: '', label, notes: [] as number[] }
    const rootPc = NOTE_NAMES.indexOf(rootMatch[1])
    const suffix = rootMatch[2] ?? ''
    const qualityByLabel = (Object.keys(CHORD_QUALITY_SUFFIX) as ArrangerChordQuality[]).find((quality) => CHORD_QUALITY_SUFFIX[quality] === suffix)
    const intervals = qualityByLabel ? CHORD_INTERVALS[qualityByLabel] : suffix === 'm' ? CHORD_INTERVALS.min : CHORD_INTERVALS.maj
    return { rootPc: rootPc >= 0 ? rootPc : keyRootPc, suffix, label: rootPc >= 0 ? label : '', notes: intervals.map((interval) => (rootPc + interval) % 12) }
  })()
  const activeTimbrePreset = activeLayers[0] ? layers[0].preset : layers[1].preset
  const dataDialStyleIndex = ((dataDialValue % ARRANGER_STYLES.length) + ARRANGER_STYLES.length) % ARRANGER_STYLES.length
  const turnDataDial = (delta: number) => {
    const next = Math.max(0, Math.min(ARRANGER_STYLES.length - 1, dataDialStyleIndex + delta))
    setDataDialValue(next)
  }

  // ===== MOTORE AI AUTO-ACCOMP A 4 TRACCE (Drums / Bass / Accomp / Lower Strings Pad) =====
  const clampArrangerBpm = (value: number) => Math.max(40, Math.min(240, Math.round(Number.isFinite(value) ? value : 120)))

  const applyBusLevels = (context: AudioContext, buses: ArrangerEngineHandle['buses']) => {
    const levels = partLevelsRef.current
    const master = Math.max(0, Math.min(1, levels[0] ?? 1))
    const mute = partMuteRef.current
    const solo = partSoloRef.current
    const anySolo = solo.drums || solo.bass || solo.chord || solo.pad
    // MUTE/SOLO per sezione: in SOLO ascolti solo le parti in solo; altrimenti le parti in mute sono escluse.
    const audible = (id: PartControlId) => (anySolo ? solo[id] : true) && !mute[id]
    const targets: Record<keyof ArrangerEngineHandle['buses'], number> = {
      drums: master * (levels[1] ?? 1) * 0.95 * (audible('drums') ? 1 : 0),
      bass: master * (levels[2] ?? 1) * 0.95 * (audible('bass') ? 1 : 0),
      accomp: master * (levels[3] ?? 1) * 0.92 * (audible('chord') ? 1 : 0),
      lower: master * (levels[4] ?? 1) * 0.9 * (audible('pad') ? 1 : 0),
    }
    for (const key of Object.keys(targets) as Array<keyof typeof targets>) {
      const param = buses[key].gain
      const target = Math.max(0, Math.min(1.25, targets[key]))
      if (Math.abs(param.value - target) > 0.004) param.setTargetAtTime(target, context.currentTime, 0.03)
    }
  }

  const startArrangerPad = (chord: ArrangerChord, when: number, holdSeconds: number, fadePrevious = true) => {
    const engine = arrangerEngineRef.current
    if (!engine) return
    const voicing = buildChordVoicing(chord, lastPadVoicingRef.current, 50, 40, 64)
    lastPadVoicingRef.current = voicing
    if (fadePrevious) arrangerPadRef.current?.fadeOut(when, 0.28)
    const def = ARRANGER_STYLE_DEFS[arrangerBandStyleRef.current]
    arrangerPadRef.current = startWarmStringsPad(engine.context, engine.buses.lower, voicing, when, holdSeconds, def.padTrim)
  }
  refreshArrangerPadRef.current = () => {
    const engine = arrangerEngineRef.current
    if (!engine) return
    startArrangerPad(currentChordRef.current, engine.context.currentTime + 0.05, 1.5, true)
  }

  const hitLevel = (hits: readonly ArrangerHit[] | undefined, step: number): number => {
    if (!hits) return 0
    let level = 0
    for (const [hitStep, hitValue] of hits) if (hitStep === step && hitValue > level) level = hitValue
    return level
  }

  const prepareArrangerBar = (context: AudioContext, engine: ArrangerEngineHandle, barStart: number, stepDur: number, seed: number) => {
    if (arrangerCrashPendingRef.current) {
      arrangerCrashPendingRef.current = false
      // Crash/impact automatico all'avvio e dopo ogni FILL o cambio VAR.
      MathSoundLab.play(context, engine.buses.drums, 'cymbal', barStart, 0.125, seed + 500)
      MathSoundLab.play(context, engine.buses.drums, 'impact', barStart, 0.075, seed + 501)
    }
    startArrangerPad(currentChordRef.current, barStart, 16 * stepDur, true)
  }

  const scheduleArrangerStep = (context: AudioContext, engine: ArrangerEngineHandle, time: number, step: number, _stepDur: number, seed: number) => {
    const def = ARRANGER_STYLE_DEFS[arrangerBandStyleRef.current]
    const variation = arrangerVariationRef.current
    const mode = arrangerModeRef.current
    const chord = currentChordRef.current
    const { buses } = engine
    const playingFill = arrangerFillRequestedRef.current && step >= 12
    let kick = hitLevel(def.kick, step)
    let snare = hitLevel(def.snare, step)
    let clap = hitLevel(def.clap, step)
    let hat = hitLevel(def.hat, step)
    let openHat = hitLevel(def.openHat, step)

    // Dinamica accentata: ogni variazione aumenta densità e accenti.
    if (variation >= 1) {
      if (step === 7 || step === 15) snare = Math.max(snare, 0.16)
      if (step % 2 === 1) hat = Math.max(hat, 0.28 + variation * 0.03)
    }
    if (variation >= 2) {
      if (step === 2 || step === 6 || step === 10 || step === 14) openHat = Math.max(openHat, 0.42 + variation * 0.04)
      if (step === 10) kick = Math.max(kick, 0.38)
      if (step === 14) kick = Math.max(kick, 0.42)
    }
    if (variation >= 3) {
      if (step >= 13) snare = Math.max(snare, step === 13 ? 0.22 : step === 14 ? 0.28 : 0.34)
      if (step === 7 || step === 11) openHat = Math.max(openHat, 0.45)
    }
    if (mode === 'intro') {
      kick *= 0.78
      snare *= 0.45
      clap *= 0.35
      hat *= 0.82
      openHat *= 0.6
    } else if (mode === 'break') {
      kick = step === 0 ? 0.72 : 0
      snare = 0
      clap = 0
      hat *= 0.5
      openHat = 0
    } else if (mode === 'ending') {
      kick = step === 0 ? 0.78 : step === 8 ? 0.45 : 0
      snare = 0
      clap = 0
      hat *= 0.45
      openHat = step === 14 ? 0.3 : 0
    }

    const drumSeed = seed + step * 17
    if (playingFill) {
      kick = step === 12 ? 0.78 : step === 15 ? 0.42 : 0
      snare = step === 12 ? 0.46 : step === 13 ? 0.3 : step === 14 ? 0.24 : 0.62
      clap = 0
      hat = 0
      openHat = 0
      if (step === 13) MathSoundLab.play(context, buses.drums, 'tom', time, 0.2, drumSeed, 52)
      if (step === 14) MathSoundLab.play(context, buses.drums, 'tom', time, 0.23, drumSeed, 47)
      if (step === 15) {
        MathSoundLab.play(context, buses.drums, 'tom', time, 0.26, drumSeed, 43)
        arrangerFillRequestedRef.current = false
        arrangerCrashPendingRef.current = true
      }
    }
    if (kick > 0.001) MathSoundLab.play(context, buses.drums, 'kick', time, Math.min(0.42, kick * 0.34), drumSeed)
    if (clap > 0.001) MathSoundLab.play(context, buses.drums, 'clap', time, Math.min(0.28, clap * 0.21), drumSeed + 1)
    if (snare > 0.001) MathSoundLab.play(context, buses.drums, 'snare', time, Math.min(0.28, snare * 0.22), drumSeed + 2)
    if (hat > 0.001) MathSoundLab.play(context, buses.drums, 'hat', time, Math.min(0.14, hat * 0.105), drumSeed + 3)
    if (openHat > 0.001) MathSoundLab.play(context, buses.drums, 'openHat', time, Math.min(0.16, openHat * 0.12), drumSeed + 4)
    if (!playingFill && def.perc) {
      for (const perc of def.perc) {
        const percLevel = hitLevel(perc.hits, step)
        if (percLevel <= 0.001) continue
        const trim = perc.voice === 'shaker' ? 0.075 : perc.voice === 'brush' ? 0.11 : 0.18
        MathSoundLab.play(context, buses.drums, perc.voice, time, Math.min(0.24, percLevel * trim), drumSeed + 5)
      }
    }

    // BASS: tonica, quinta e ottava dell'accordo attivo.
    const fifthInterval = CHORD_INTERVALS[chord.quality][2] ?? 7
    const rootMidi = 36 + chord.root
    const fifthMidi = rootMidi + fifthInterval
    const octaveMidi = rootMidi + 12
    for (const [hitStep, degree, accent] of def.bass) {
      if (hitStep !== step) continue
      let level = accent
      if (variation >= 2 && degree === 2) level += 0.05
      if (mode === 'intro') level *= 0.86
      if (mode === 'break') level *= 0.72
      const midi = degree === 0 ? rootMidi : degree === 1 ? fifthMidi : octaveMidi
      MathSoundLab.play(context, buses.bass, 'bass', time, Math.min(0.34, level * 0.25), seed + hitStep * 13, midi)
    }
    if (variation >= 3 && step === 15 && !def.bass.some(([hitStep]) => hitStep === 15)) {
      MathSoundLab.play(context, buses.bass, 'bass', time, 0.09, seed + 211, octaveMidi)
    }

    // ACCOMP (Piano/Chitarra): comping sincopato con rivolti armonici reali (Maj, Min, 7, Maj7, m7...).
    const chordKey = `${chord.root}:${chord.quality}`
    if (accompChordKeyRef.current !== chordKey) {
      accompChordKeyRef.current = chordKey
      const voicing = buildChordVoicing(chord, lastAccompVoicingRef.current, 62, 45, 79)
      lastAccompVoicingRef.current = voicing
      accompVoicingRef.current = voicing
    }
    const compVoicing = accompVoicingRef.current.length
      ? accompVoicingRef.current
      : buildChordVoicing(chord, undefined, 62, 45, 79)
    let compLevel = hitLevel(def.comp, step)
    if (variation >= 2 && step === 14 && compLevel <= 0.001) compLevel = 0.33
    if (mode === 'intro') compLevel *= 0.7
    if (mode === 'break') compLevel *= 0.55
    if (compLevel > 0.001) {
      for (let index = 0; index < compVoicing.length; index++) {
        MathSoundLab.play(
          context,
          buses.accomp,
          def.compVoice,
          time + index * def.compStrum,
          Math.min(0.12, compLevel * 0.09),
          seed + 300 + index,
          compVoicing[index],
        )
      }
    }
  }

  const launchArrangerEngine = (context: AudioContext): ArrangerEngineHandle => {
    const master = audioEngine.masterGain
    if (!master) throw new Error('Uscita audio non disponibile.')
    const makeBus = () => {
      const gain = context.createGain()
      gain.gain.value = 0
      gain.connect(master)
      return gain
    }
    const buses = { drums: makeBus(), bass: makeBus(), accomp: makeBus(), lower: makeBus() }
    const engine: ArrangerEngineHandle = { context, buses, timer: 0 }
    arrangerEngineRef.current = engine
    let barStart = context.currentTime + 0.09
    let step = 0
    let barPrepared = false
    let barCount = 0
    let barStepDur = 60 / clampArrangerBpm(arrangerBpmRef.current) / 4
    let seed = 1
    const tick = () => {
      const now = context.currentTime
      applyBusLevels(context, buses)
      let guard = 0
      while (guard < 64) {
        guard++
        if (step === 0 && !barPrepared) {
          barPrepared = true
          barStart = Math.max(barStart, now + 0.02)
          barStepDur = 60 / clampArrangerBpm(arrangerBpmRef.current) / 4
          // AUTO FILL: ogni 4 battute l'arranger inserisce automaticamente un fill di batteria in chiusura di frase.
          if (autoFillRef.current && barCount > 0 && barCount % 4 === 3 && !arrangerFillRequestedRef.current) {
            arrangerFillRequestedRef.current = true
          }
          barCount++
          prepareArrangerBar(context, engine, barStart, barStepDur, seed)
        }
        const def = ARRANGER_STYLE_DEFS[arrangerBandStyleRef.current]
        const swingDelay = step % 2 === 1 ? barStepDur * def.swing : 0
        const time = barStart + step * barStepDur + swingDelay
        if (time > now + 0.14) break
        if (time >= now - 0.05) scheduleArrangerStep(context, engine, time, step, barStepDur, seed + step)
        step++
        if (step >= 16) {
          barStart += 16 * barStepDur
          step = 0
          barPrepared = false
          seed += 16
        }
      }
    }
    tick()
    engine.timer = window.setInterval(tick, 25)
    return engine
  }

  const startArranger = async (style: (typeof ARRANGER_STYLES)[number]) => {
    if (style === 'FILL') {
      if (!arrangerEngineRef.current) {
        arrangerVariationRef.current = 0
        arrangerModeRef.current = 'normal'
      }
      arrangerFillRequestedRef.current = true
    } else if (style.startsWith('VAR ')) {
      const variationIndex = Number(style.replace('VAR ', '')) - 1
      arrangerVariationRef.current = Number.isFinite(variationIndex) ? Math.max(0, Math.min(3, variationIndex)) : 0
      arrangerModeRef.current = 'normal'
    } else if (style === 'BREAK') {
      arrangerModeRef.current = 'break'
    } else if (style === 'ENDING') {
      arrangerModeRef.current = 'ending'
    } else {
      arrangerVariationRef.current = 0
      arrangerModeRef.current = 'intro'
    }
    if (arrangerEngineRef.current) {
      // Cambio VAR/stile a motore acceso: fill/crash automatico senza interrompere il groove.
      arrangerFillRequestedRef.current = true
      arrangerRunning.current = true
      setArrangerStyle(style)
      setArrangerPlaying(true)
      setError(null)
      return
    }
    try {
      const context = await audioEngine.getSharedAudioContext()
      if (arrangerEngineRef.current) {
        arrangerFillRequestedRef.current = true
        arrangerRunning.current = true
        setArrangerStyle(style)
        setArrangerPlaying(true)
        setError(null)
        return
      }
      audioEngine.stopSamplerLoop()
      arrangerPadRef.current?.fadeOut(context.currentTime, 0.12)
      arrangerPadRef.current = null
      lastPadVoicingRef.current = []
      lastAccompVoicingRef.current = []
      accompVoicingRef.current = []
      accompChordKeyRef.current = ''
      arrangerCrashPendingRef.current = true
      launchArrangerEngine(context)
      arrangerRunning.current = true
      setArrangerStyle(style)
      setArrangerPlaying(true)
      setError(null)
    } catch (arrangerError) {
      console.error('Unable to start arranger style', arrangerError)
      arrangerRunning.current = false
      setArrangerPlaying(false)
      setError(arrangerError instanceof Error ? arrangerError.message : 'Impossibile avviare lo stile arranger.')
    }
  }
  startArrangerRef.current = startArranger

  const stopArranger = () => {
    stopArrangerEngine()
    setArrangerPlaying(false)
    setAIAccompaniment(false)
    setSyncStartArmed(false)
    syncStartArmedRef.current = false
  }

  const stopAllSynthAudio = useCallback(() => {
    for (const active of voices.current.values()) active.voices.forEach((voice) => voice.fadeOut(0.08))
    voices.current.clear()
    activeInputs.current.clear()
    pendingNotes.current.clear()
    sustainedVoices.current.forEach((entry) => entry.voice.fadeOut(0.08))
    sustainedVoices.current = []
    for (const entry of loopVoices.current) entry.voice.fadeOut(0.08)
    loopVoices.current = []
    stopArrangerEngine()
    heldLeftMidisRef.current.clear()
    glissPointersRef.current.clear()
    if (vocoderChain.current) {
      try {
        vocoderChain.current.carrier.stop()
      } catch {
        // Il carrier potrebbe essere già fermo.
      }
      for (const node of vocoderChain.current.nodes) {
        try {
          node.disconnect()
        } catch {
          // Nodo già scollegato.
        }
      }
      vocoderChain.current = null
    }
    mixer.current?.disconnect()
    mixer.current = null
  }, [stopArrangerEngine])

  const handleStop = () => {
    stopAllSynthAudio()
    onClose()
  }

  const toggleAIAccompaniment = async () => {
    if (aiAccompaniment) {
      stopArranger()
      return
    }
    await startArranger('VAR 1')
    if (arrangerRunning.current) setAIAccompaniment(true)
  }

  const changeArrangerBpm = (delta: number) => {
    setArrangerBpm((current) => clampArrangerBpm(current + delta))
  }

  const handleTapTempo = () => {
    const now = performance.now()
    const taps = tapTimesRef.current.filter((tap) => now - tap < 2200)
    taps.push(now)
    tapTimesRef.current = taps.slice(-6)
    if (taps.length >= 2) {
      let total = 0
      for (let index = 1; index < taps.length; index++) total += taps[index] - taps[index - 1]
      const average = total / (taps.length - 1)
      if (average > 180 && average < 2000) setArrangerBpm(clampArrangerBpm(60000 / average))
    }
  }

  const handleToggleSyncStart = () => {
    if (arrangerPlaying) {
      stopArranger()
      return
    }
    const next = !syncStartArmedRef.current
    syncStartArmedRef.current = next
    setSyncStartArmed(next)
    if (next) setError(null)
  }

  const handleBandStyleChange = (style: ArrangerBandStyle) => {
    arrangerBandStyleRef.current = style
    setArrangerBandStyle(style)
    setArrangerBpm(clampArrangerBpm(ARRANGER_STYLE_DEFS[style].bpm))
    if (arrangerEngineRef.current) arrangerFillRequestedRef.current = true
  }

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden bg-[#0c0d10] ${mode !== 'closed' ? 'is-partitioned' : ''} ${mode === 'fullscreen' ? 'is-fullscreen' : ''}`} style={rootStyle} role="presentation">
      <div
        className="absolute left-1/2 top-0"
        style={{
          width: ARRANGER_DESIGN_W,
          height: ARRANGER_DESIGN_H,
          transform: `translateX(-50%) scale(${arrangerScale})`,
          transformOrigin: 'top center',
        }}
      >
        <section
          className={`feature-modal piano-synth-modal arranger-widescreen arranger-pa5x hardware-frame arranger-theme-${arrangerTheme} m-0 h-full max-h-none w-full max-w-none rounded-none border-0`}
          data-arranger-theme={arrangerTheme}
          style={{
            width: '100%',
            height: '100%',
            maxWidth: 'none',
            maxHeight: 'none',
            margin: 0,
            border: 0,
            borderRadius: 0,
            boxShadow: 'none',
            overflow: 'hidden',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="piano-synth-title"
        >
        <span className="arranger-wood-cheek cheek-left" aria-hidden="true" />
        <span className="arranger-wood-cheek cheek-right" aria-hidden="true" />
        <span className="hardware-screw tl" aria-hidden="true" /><span className="hardware-screw tr" aria-hidden="true" /><span className="hardware-screw bl" aria-hidden="true" /><span className="hardware-screw br" aria-hidden="true" />
        <header className="feature-modal-header">
          <div><Music2 size={19} /><div><h2 id="piano-synth-title">ARRANGER WORKSTATION</h2><p>4 ottave polifoniche - Deck {syncDeck} - {Math.round(arrangerBpm)} BPM - {arrangerBandStyle} - {keyDisplayLabel}</p></div></div>
          <div className="arranger-header-actions">
            <div className="arranger-theme-switch" role="group" aria-label="Tema palco">
              {ARRANGER_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  className={`arranger-theme-btn arranger-theme-btn-${theme.id} ${arrangerTheme === theme.id ? 'active' : ''}`}
                  aria-pressed={arrangerTheme === theme.id}
                  title={`Tema palco ${theme.label}`}
                  onClick={() => setArrangerTheme(theme.id)}
                >{theme.label}</button>
              ))}
            </div>
            <div className="arranger-quick-controls" role="group" aria-label="Modalità Arranger">
              <button type="button" className={`quick-control-btn ${mode === 'split' ? 'active' : ''}`} aria-pressed={mode === 'split'} onClick={() => onModeChange('split')}>AFFIANCA CONSOLLE</button>
              <button type="button" className={`quick-control-btn ${mode === 'fullscreen' ? 'active' : ''}`} aria-pressed={mode === 'fullscreen'} onClick={() => onModeChange('fullscreen')}>SCHERMO INTERO</button>
              <button type="button" className={`quick-control-btn is-background ${mode === 'background' ? 'active' : ''}`} aria-pressed={mode === 'background'} onClick={() => onModeChange('background')}>IN BACKGROUND</button>
              <button type="button" className="quick-control-btn quick-control-stop" onClick={handleStop} aria-label="Stop e chiudi Arranger">X STOP</button>
            </div>
          </div>
        </header>

        <div className="arranger-body h-full min-h-0 flex-1 flex flex-col justify-between overflow-hidden" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' }}>
          {/* METÀ SUPERIORE - PANNELLO HARDWARE A 3 COLONNE */}
          <div className="arranger-hardware min-h-0 flex-1" style={{ flex: '1 1 auto', minHeight: 0 }}>
            {/* SINISTRA: 9 fader mixer verticali + pulsanti retroilluminati + joystick in basso */}
            <div className="arranger-column arranger-left-zone">
              <div className="arranger-vfaders" aria-label="Mixer arranger a 9 fader">
                {ARRANGER_PARTS.map((part, index) => (
                  <ArrangerVerticalFader key={part} label={part} value={partLevels[index]} onChange={(level) => {
                    setPartLevels((current) => current.map((value, partIndex) => partIndex === index ? level : value))
                    if (index === 0) setMasterLevel(level)
                    audioEngine.setArrangerPartLevel(index, level)
                  }} />
                ))}
                <ArrangerVerticalFader label="FX SEND" value={masterLevel} onChange={(level) => {
                  setMasterLevel(level)
                  setPartLevels((current) => current.map((value, partIndex) => partIndex === 0 ? level : value))
                  audioEngine.setArrangerPartLevel(0, level)
                }} />
              </div>
              <div className="arranger-lit-row" aria-label="Pulsanti retroilluminati">
                <button type="button" className={`arranger-lit-btn ${smartChord ? 'active' : ''}`} aria-pressed={smartChord} onClick={() => setSmartChord((enabled) => !enabled)}>CHORD AI</button>
                <button type="button" className={`arranger-lit-btn ${sustain ? 'active' : ''}`} aria-pressed={sustain} onClick={() => setSustain((enabled) => !enabled)}>SUSTAIN</button>
                <button type="button" className={`arranger-lit-btn ${arpeggiator ? 'active' : ''}`} aria-pressed={arpeggiator} onClick={() => setArpeggiator((enabled) => !enabled)}>ARP</button>
                <button type="button" className={`arranger-lit-btn ${aiAccompaniment ? 'active' : ''}`} aria-pressed={aiAccompaniment} onClick={() => void toggleAIAccompaniment()}>AUTO-ACCOMP</button>
              </div>
              <div className="arranger-joysticks" aria-label="Ruote espressive Pitch Bend e Modulation">
                <PerformanceWheel
                  label="PITCH BEND"
                  value={pitchBend}
                  min={-2}
                  max={2}
                  step={0.01}
                  springTo={0}
                  format={(value) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`}
                  onChange={setPitchBend}
                />
                <PerformanceWheel
                  label="MODULATION"
                  value={modulation}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(value) => `${Math.round(value * 100)}%`}
                  onChange={setModulation}
                />
              </div>
              <div className="arranger-left-cards flex-1 flex flex-col justify-between gap-3" aria-label="Controlli rapidi stile, tempo e master PA">
                <div className="arranger-console-card arranger-style-tempo-card flex-1 flex flex-col justify-between">
                  <div className="arranger-card-head">
                    <span className="arranger-card-title">ARRANGER STYLE</span>
                    <span className="arranger-card-value">{arrangerBandStyle}</span>
                  </div>
                  <select
                    className="arranger-card-select"
                    aria-label="Stile base del gruppo arrangiatore"
                    value={arrangerBandStyle}
                    onChange={(event) => handleBandStyleChange(event.target.value as ArrangerBandStyle)}
                  >
                    {ARRANGER_BAND_STYLES.map((style) => (
                      <option key={style} value={style}>{style.toUpperCase()} · {ARRANGER_STYLE_DEFS[style].bpm} BPM</option>
                    ))}
                  </select>
                  <div className="arranger-tempo-row flex-1 flex flex-col justify-between gap-2">
                    <div className="flex gap-1">
                      <button type="button" className="arranger-mini-btn flex-1" aria-label="Diminuisci BPM" onClick={() => changeArrangerBpm(-1)}>BPM -</button>
                      <button type="button" className="arranger-mini-btn flex-1" aria-label="Aumenta BPM" onClick={() => changeArrangerBpm(1)}>BPM +</button>
                    </div>
                    <output className="arranger-bpm-readout text-center" aria-live="off" style={{ paddingTop: 0, paddingBottom: 0, fontSize: '9px' }}>{Math.round(arrangerBpm)}<small>BPM</small></output>
                    <div className="flex gap-1">
                      <button type="button" className="arranger-mini-btn flex-1" aria-label="Tap tempo" onClick={handleTapTempo}>TAP</button>
                      <button
                        type="button"
                        className={`arranger-mini-btn arranger-sync-start-btn flex-1 ${syncStartArmed || arrangerPlaying ? 'active' : ''}`}
                        aria-pressed={syncStartArmed || arrangerPlaying}
                        title="SYNC START: al primo accordo parte l'accompagnamento"
                        onClick={handleToggleSyncStart}
                      >{arrangerPlaying ? 'STOP' : syncStartArmed ? 'ARMED' : 'SYNC'}</button>
                    </div>
                    <div className="arranger-sync-hint">{arrangerPlaying ? 'ARRANGER IN PLAY' : syncStartArmed ? 'PRONTO · SUONA UN ACCORDO' : 'SYNC START PRONTO'}</div>
                    <div className="arranger-part-mix flex-1 flex flex-col justify-between gap-1" role="group" aria-label="Mute e Solo sezioni arrangiatore">
                      {PART_CONTROLS.map((part) => (
                        <div key={part.id} className={`arranger-part-cell flex-1 flex flex-col justify-center ${partMute[part.id] ? 'muted' : ''} ${partSolo[part.id] ? 'soloed' : ''}`}>
                          <span className="arranger-part-name">{part.label}</span>
                          <div className="arranger-part-btns flex gap-1">
                            <button type="button" className={`arranger-part-btn mute flex-1 ${partMute[part.id] ? 'active' : ''}`} aria-pressed={partMute[part.id]} aria-label={`Mute ${part.label}`} title={`Mute ${part.label}`} onClick={() => togglePartMute(part.id)}>M</button>
                            <button type="button" className={`arranger-part-btn solo flex-1 ${partSolo[part.id] ? 'active' : ''}`} aria-pressed={partSolo[part.id]} aria-label={`Solo ${part.label}`} title={`Solo ${part.label}`} onClick={() => togglePartSolo(part.id)}>S</button>
                          </div>
                        </div>
                      ))}
                      <button type="button" className={`arranger-mini-btn arranger-autofill-btn ${autoFill ? 'active' : ''}`} aria-pressed={autoFill} title="AUTO FILL: fill di batteria automatico ogni 4 battute" onClick={() => setAutoFill((enabled) => !enabled)}>AUTO FILL</button>
                    </div>
                  </div>
                </div>
                <div className="arranger-console-card arranger-pa-card flex-1 flex flex-col justify-between">
                  <div className="arranger-card-head">
                    <span className="arranger-card-title">MASTER PA EQ</span>
                    <span className="arranger-card-value">SAFE LIMITER</span>
                  </div>
                  <div className="arranger-pa-eq-wrap flex-1 flex flex-col justify-between">
                    <div className="arranger-pa-eq-row flex-1">
                      {(['low', 'mid', 'high'] as const).map((band) => (
                        <PaEqFader
                          key={band}
                          band={band}
                          value={paEq[band]}
                          onChange={(value) => setPaEq((current) => ({ ...current, [band]: value }))}
                        />
                      ))}
                    </div>
                    <div className="arranger-pa-vu flex-1 flex flex-row gap-3 justify-end items-end" role="img" aria-label="VU meter stereo L e R">
                      <div className="pa-vu-channel flex-1 flex flex-col justify-end items-center gap-1 min-w-0">
                        <span className="pa-vu-tag text-[11px] font-semibold text-cyan-300">L</span>
                        <div ref={paVuLRef} className="pa-vu-ladder flex-1 flex flex-col-reverse justify-end w-full" style={{ minWidth: '36px' }}>
                          {Array.from({ length: 12 }, (_, index) => <span key={index} className={`pa-vu-led ${index >= 10 ? 'red' : index >= 8 ? 'amber' : 'green'}`} style={{ height: '8px', minHeight: '8px', borderRadius: '2px' }} />)}
                        </div>
                      </div>
                      <div className="pa-vu-channel flex-1 flex flex-col justify-end items-center gap-1 min-w-0">
                        <span className="pa-vu-tag text-[11px] font-semibold text-cyan-300">R</span>
                        <div ref={paVuRRef} className="pa-vu-ladder flex-1 flex flex-col-reverse justify-end w-full" style={{ minWidth: '36px' }}>
                          {Array.from({ length: 12 }, (_, index) => <span key={index} className={`pa-vu-led ${index >= 10 ? 'red' : index >= 8 ? 'amber' : 'green'}`} style={{ height: '8px', minHeight: '8px', borderRadius: '2px' }} />)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="arranger-pa-limiter-row">
                    <span ref={paSafeLedRef} className="pa-safe-led idle" aria-hidden="true" />
                    <span className="pa-safe-label">PA SAFE LIMITER</span>
                    <span ref={paSafeTextRef} className="pa-safe-readout">SAFE · STANDBY</span>
                  </div>
                </div>
              </div>
            </div>
            {/* CENTRO: Display touch + Data Dial + matrice stili */}
            <div className="arranger-column arranger-center-zone">
              <div className="arranger-display-row">
                <div className="arranger-display">
                  <div className="arranger-readout">
                    <div className="arranger-readout-lines">
                      <span>STYLE - {arrangerStyle ?? 'READY'} · {arrangerBandStyle.toUpperCase()}</span>
                      <strong>{Math.round(arrangerBpm)} BPM</strong>
                      <span>KEY - {keyDisplayLabel} - DECK {syncDeck}</span>
                      <span>CHORD - {detectedChord ?? arrangerChordLabel(currentChordRef.current)}</span>
                    </div>
                    <div className="arranger-chord-monitor-live" aria-label="Monitor accordi e mini tastiera live">
                      <div className="arranger-chord-monitor-head">
                        <span className="arranger-chord-live-title">Monitor Accordi &amp; Mini-Tastiera Interattiva</span>
                        <strong className="arranger-chord-live-value">{monitorChord.label || '—'}</strong>
                      </div>
                      <div className="arranger-chord-notes-display" style={{ fontSize: '10px', color: '#22d3ee', marginBottom: '4px', fontFamily: 'monospace' }}>
                        {monitorChord.notes.length > 0 ? monitorChord.notes.map((pc, i) => <span key={i}>{NOTE_NAMES[pc]}{i < monitorChord.notes.length - 1 ? ' · ' : ''}</span>) : '—'}
                      </div>
                      <div className="arranger-mini-keys interactive" role="application" aria-label="Mini-tastiera interattiva per suonare accordi">
                        <div className="arranger-mini-whites">
                          {miniKeyboardNotes.filter((midi) => !BLACK_NOTES.has(midi % 12)).map((midi) => {
                            const pitchClass = midi % 12
                            const active = monitorChord.notes.includes(pitchClass) || [...activeNotes].some((note) => ((note % 12) + 12) % 12 === pitchClass)
                            const inScale = scalePitchClasses.includes(pitchClass)
                            const isChordNote = monitorChord.notes.includes(pitchClass)
                            return (
                              <button
                                key={midi}
                                type="button"
                                className={`arranger-mini-key white ${inScale ? 'in-scale' : ''} ${active ? 'chord' : ''} ${isChordNote ? 'chord-note' : ''}`}
                                onClick={() => {
                                  // Suona l'accordo completo quando si clicca una nota dell'accordo
                                  if (isChordNote && monitorChord.notes.length > 0) {
                                    const baseMidi = 60 + pitchClass
                                    const chordMidis = monitorChord.notes.map((pc) => baseMidi + ((pc - pitchClass + 12) % 12))
                                    chordMidis.forEach((m, idx) => setTimeout(() => void startNote(`mini-chord-${idx}`, m), idx * 30))
                                  } else {
                                    // Imposta la tonica dell'accompagnamento
                                    keyRootPcRef.current = pitchClass
                                    scalePitchClassesRef.current = SCALE_INTERVALS[scaleMode].map((interval) => (pitchClass + interval) % 12).sort((a, b) => a - b)
                                  }
                                }}
                                onContextMenu={(e) => e.preventDefault()}
                                aria-label={`Nota ${NOTE_NAMES[pitchClass]}${isChordNote ? ' (nota accordo)' : ''}`}
                              />
                            )
                          })}
                        </div>
                        {miniKeyboardNotes.filter((midi) => BLACK_NOTES.has(midi % 12)).map((midi) => {
                          const pitchClass = midi % 12
                          const whiteBefore = miniKeyboardNotes.filter((note) => note < midi && !BLACK_NOTES.has(note % 12)).length
                          const whiteTotal = miniKeyboardNotes.filter((note) => !BLACK_NOTES.has(note % 12)).length
                          const active = monitorChord.notes.includes(pitchClass) || [...activeNotes].some((note) => ((note % 12) + 12) % 12 === pitchClass)
                          const inScale = scalePitchClasses.includes(pitchClass)
                          const isChordNote = monitorChord.notes.includes(pitchClass)
                          return (
                            <button
                              key={midi}
                              type="button"
                              className={`arranger-mini-key black ${inScale ? 'in-scale' : ''} ${active ? 'chord' : ''} ${isChordNote ? 'chord-note' : ''}`}
                              style={{ left: `calc(${(whiteBefore / whiteTotal) * 100}% - 2.4%)` }}
                              onClick={() => {
                                if (isChordNote && monitorChord.notes.length > 0) {
                                  const baseMidi = 60 + pitchClass
                                  const chordMidis = monitorChord.notes.map((pc) => baseMidi + ((pc - pitchClass + 12) % 12))
                                  chordMidis.forEach((m, idx) => setTimeout(() => void startNote(`mini-chord-${idx}`, m), idx * 30))
                                } else {
                                  keyRootPcRef.current = pitchClass
                                  scalePitchClassesRef.current = SCALE_INTERVALS[scaleMode].map((interval) => (pitchClass + interval) % 12).sort((a, b) => a - b)
                                }
                              }}
                              onContextMenu={(e) => e.preventDefault()}
                              aria-label={`Nota ${NOTE_NAMES[pitchClass]}#${isChordNote ? ' (nota accordo)' : ''}`}
                            />
                          )
                        })}
                      </div>
                    </div>
                  </div>
                  {/* Griglia rapida dei Timbri Orchestrali & Synth: 2 righe compatte (7 + 6), tutti cliccabili */}
                  <div className="arranger-timbri-grid grid grid-cols-7 gap-1 pt-2">
                    {TIMBRE_BUTTONS.map((timbre) => (
                      <button
                        key={timbre.preset}
                        type="button"
                        className={`arranger-timbre-btn ${activeTimbrePreset === timbre.preset ? 'active' : ''}`}
                        style={{ background: timbre.gradient }}
                        data-preset={timbre.preset}
                        aria-pressed={activeTimbrePreset === timbre.preset}
                        onClick={() => selectTimbre(timbre.preset)}
                      >{timbre.label}</button>
                    ))}
                  </div>
                  <div className="arranger-oscilloscope-zone">
                    <div className="arranger-scope-tabs" role="group" aria-label="Modalità visive oscilloscopio">
                      {SCOPE_MODES.map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          className={`arranger-fx-tab ${scopeMode === mode.id ? 'active' : ''}`}
                          aria-pressed={scopeMode === mode.id}
                          onClick={() => setScopeMode(mode.id)}
                        >{mode.label}</button>
                      ))}
                    </div>
                    <div className="relative w-full self-stretch block" style={{ width: '100%', minWidth: '100%', maxWidth: '100%', display: 'block', alignSelf: 'stretch' }}>
                      <canvas ref={waveformRef} className="arranger-oscilloscope h-12 w-full bg-[#07090d] border border-cyan-500/20 rounded" aria-label="Oscilloscopio live dell'arranger" style={{ width: '100%', height: '48px', display: 'block' }} />
                      <span className="arranger-oscilloscope-label absolute left-2 top-0.5 block w-full text-left whitespace-nowrap text-[10px] font-mono text-cyan-400/90 pointer-events-none uppercase tracking-wider" style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'nowrap' }}>LIVE WAVEFORM</span>
                    </div>
                  </div>
                  <div
                    className="arranger-16step-sequencer grid grid-cols-16 gap-1 h-6 shrink-0 cursor-pointer"
                    style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}
                    role="group"
                    aria-label="Step Sequencer ritmico 16-step cliccabile"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      const stepWidth = rect.width / 16
                      const stepIndex = Math.min(15, Math.max(0, Math.floor((e.clientX - rect.left) / stepWidth)))
                      setStepSeqActive((current) => {
                        const next = new Set(current)
                        if (next.has(stepIndex)) next.delete(stepIndex)
                        else next.add(stepIndex)
                        return next
                      })
                    }}
                  >
                    {Array.from({ length: 16 }, (_, step) => {
                      const accent = step % 4 === 0
                      const isActive = stepSeqActive.has(step)
                      const isCurrentStep = stepSeqPlaying && stepSeqCurrentStep === step
                      return (
                        <button
                          key={step}
                          type="button"
                          className={`arranger-step-indicator ${accent ? 'accent' : ''} ${isActive ? 'active' : ''} ${isCurrentStep ? 'current-step' : ''} h-full min-w-0 rounded-[1px] border border-transparent hover:border-cyan-400/50 transition-all duration-50`}
                          title={`Step ${step + 1}${accent ? ' · accento' : ''}${isActive ? ' · ATTIVO' : ''}`}
                          aria-pressed={isActive}
                          aria-label={`Step ${step + 1}${accent ? ', accento' : ''}${isActive ? ', attivo' : ', inattivo'}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setStepSeqActive((current) => {
                              const next = new Set(current)
                              if (next.has(step)) next.delete(step)
                              else next.add(step)
                              return next
                            })
                          }}
                          onContextMenu={(e) => e.preventDefault()}
                        />
                      )
                    })}
                  </div>
                  <div className="arranger-chord-monitor flex flex-wrap items-center gap-2">
                    <span className="arranger-key-chip"><span className="text-zinc-400">KEY:</span> <strong>{NOTE_NAMES[keyRootPc]}</strong> {activeKey ? '' : scaleMode}</span>
                    <label className="arranger-scale-select-wrap">
                      <span className="text-zinc-400">SCALE:</span>
                      <select
                        className="arranger-scale-select"
                        aria-label="Seleziona scala rapida"
                        value={scaleMode}
                        onChange={(event) => setScaleMode(event.target.value as ScaleMode)}
                      >
                        {SCALE_MODES.map((mode) => <option key={mode} value={mode}>{mode.toUpperCase()}</option>)}
                      </select>
                    </label>
                    <span className="arranger-scale-notes" aria-hidden="true">{scalePitchClasses.map((pitchClass) => NOTE_NAMES[pitchClass]).join(' · ')}</span>
                    <button
                      type="button"
                      className={`hardware-btn ${stepSeqPlaying ? 'live' : ''} ml-auto`}
                      aria-pressed={stepSeqPlaying}
                      aria-label="Attiva/Disattiva Step Sequencer"
                      onClick={() => setStepSeqPlaying((playing) => !playing)}
                    >
                      <Square size={13} /> STEP SEQ {stepSeqPlaying ? 'ON' : 'OFF'}
                    </button>
                  </div>
                <div className="arranger-layers">
                  <button
                    type="button"
                    className={`arranger-layer-btn ${activeLayers[0] ? 'active' : ''} relative flex items-center gap-1 px-2`}
                    aria-pressed={activeLayers[0]}
                    onClick={() => setActiveLayers((current) => [true, current[1]] as [boolean, boolean])}
                  >
                    <span>LAYER A</span>
                    <span className="text-[8px] font-mono text-amber-300">{PRESETS_MAP[layers[0].preset]}</span>
                    <span className={`arranger-layer-badge ${activeLayers[0] ? 'on' : 'off'}`} onClick={(e) => { e.stopPropagation(); setActiveLayers((c) => [!c[0], c[1]]) }}>
                      {activeLayers[0] ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`arranger-layer-btn ${activeLayers[1] ? 'active' : ''} relative flex items-center gap-1 px-2`}
                    aria-pressed={activeLayers[1]}
                    onClick={() => setActiveLayers((current) => [current[0], true] as [boolean, boolean])}
                  >
                    <span>LAYER B</span>
                    <span className="text-[8px] font-mono text-amber-300">{PRESETS_MAP[layers[1].preset]}</span>
                    <span className={`arranger-layer-badge ${activeLayers[1] ? 'on' : 'off'}`} onClick={(e) => { e.stopPropagation(); setActiveLayers((c) => [c[0], !c[1]]) }}>
                      {activeLayers[1] ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
                <div className="arranger-layer-presets">
                  <label>LAYER A
                    <select aria-label="Preset Layer A" value={layers[0].preset} onChange={(event) => applyLayerPreset(0, event.target.value as PianoPreset)}>{PRESETS_MAP[layers[0].preset] ? <option key={layers[0].preset} value={layers[0].preset}>{PRESETS_MAP[layers[0].preset]}</option> : ''}{PRESETS_MAP[layers[1].preset] ? <option key={layers[1].preset} value={layers[1].preset}>{PRESETS_MAP[layers[1].preset]}</option> : ''}</select>
                  </label>
                  <label>LAYER B
                    <select aria-label="Preset Layer B" value={layers[1].preset} onChange={(event) => applyLayerPreset(1, event.target.value as PianoPreset)}> {PRESETS_MAP[layers[1].preset] ? <option key={layers[1].preset} value={layers[1].preset}>{PRESETS_MAP[layers[1].preset]}</option> : ''}</select>
                  </label>
                  <label>CHORD AI
                    <select aria-label="Accordi intelligenti" value={smartChord ? 'on' : 'off'} onChange={(event) => setSmartChord(event.target.value === 'on')}> <option value="off">OFF</option><option value="on">ON</option></select>
                  </label>
                </div>
                  <div className="arranger-transport">
                    <button type="button" className={`hardware-btn ${aiAccompaniment ? 'live' : ''}`} aria-pressed={aiAccompaniment} onClick={() => void toggleAIAccompaniment()}>
                      <Zap size={15} /> AI AUTO-ACCOMP
                    </button>
                    <button type="button" className="hardware-btn" onClick={() => void onAIMixLive?.()}>
                      <Zap size={15} /> AI MIX LIVE
                    </button>
                    <button type="button" className={`hardware-btn ${instrumentBankOpen ? 'live' : ''}`} aria-pressed={instrumentBankOpen} onClick={() => { setInstrumentBankOpen((open) => !open); setDrumPanelOpen(false) }}>
                      <Music2 size={13} /> BANCHI STRUMENTI
                    </button>
                    <button type="button" className={`hardware-btn arranger-style-pads-btn ${drumPanelOpen ? 'live' : ''}`} aria-pressed={drumPanelOpen} onClick={() => { setDrumPanelOpen((open) => !open); setInstrumentBankOpen(false) }}>
                      <Music2 size={13} /> STYLE &amp; RHYTHM LIBRARY
                    </button>
                  </div>
                  {/* DJ PERFORMANCE FX RACK - 8 Pad (2×4) */}
                  <div className="arranger-dj-fx-rack shrink-0" aria-label="DJ Performance FX Rack">
                    <div className="arranger-pads-label text-[9px] mb-1">DJ PERFORMANCE FX</div>
                    <div className="grid grid-cols-4 grid-rows-2 gap-1.5" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gridTemplateRows: 'repeat(2, minmax(0, 1fr))' }}>
                      {DJ_FX_PADS.map((pad) => (
                        <button
                          type="button"
                          key={`${pad.shortLabel}-${pad.index + 16}`}
                          className={`hardware-pad arranger-pad arranger-dj-fx-pad pad-g-${pad.group} h-6 shrink-0 text-[9px] font-bold ${activePads.has(pad.index + 16) ? 'pad-active' : ''}`}
                          style={padGlowStyle(pad.index + 16)}
                          data-pad-group={pad.group}
                          data-pad-index={pad.index + 16}
                          aria-label={`FX Pad ${pad.index + 1} ${pad.label}`}
                          title={pad.label}
                          onPointerDown={(event) => {
                            if (event.pointerType === 'mouse' && event.button !== 0) return
                            event.preventDefault()
                            void triggerPerformancePad(pad.index + 16)
                          }}
                          onContextMenu={(event) => event.preventDefault()}
                        >{pad.shortLabel}</button>
                      ))}
                    </div>
                  </div>
                  {instrumentBankOpen && (
                    <div className="arranger-instrument-bank arranger-overlay-panel arranger-overlay-bank">
                      <div className="arranger-overlay-head">
                        <span className="arranger-instrument-bank-title">BANCHI STRUMENTI</span>
                        <button type="button" className="arranger-overlay-close" aria-label="Chiudi banchi strumenti" onClick={() => setInstrumentBankOpen(false)}><X size={12} /></button>
                      </div>
                      <div className="arranger-instrument-grid">
                        {PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={`arranger-instrument-btn ${layers[0].preset === preset.id ? 'active' : ''}`}
                            onClick={() => {
                              applyLayerPreset(0, preset.id)
                              setInstrumentBankOpen(false)
                            }}
                          >
                            {PRESETS_MAP[preset.id]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {drumPanelOpen && (
                    <div className="arranger-drum-panel arranger-overlay-panel arranger-overlay-drums">
                      <div className="arranger-overlay-head">
                        <span className="arranger-instrument-bank-title">STYLE &amp; RHYTHM LIBRARY</span>
                        <button type="button" className="arranger-overlay-close" aria-label="Chiudi pannello stile e rhythm library" onClick={() => setDrumPanelOpen(false)}><X size={12} /></button>
                      </div>
                      <div className="arranger-drum-panel-subtitle">STILI ARRANGER</div>
                      <div className="arranger-drum-style-grid">
                        {ARRANGER_BAND_STYLES.map((style) => (
                          <button
                            key={style}
                            type="button"
                            className={`arranger-instrument-btn ${arrangerBandStyle === style ? 'active' : ''}`}
                            onClick={() => handleBandStyleChange(style)}
                          >{style.toUpperCase()}</button>
                        ))}
                      </div>
                      <div className="arranger-drum-panel-subtitle">SEZIONI ARRANGER</div>
                      <div className="arranger-drum-section-grid">
                        {ARRANGER_STYLES.map((style) => (
                          <button
                            key={style}
                            type="button"
                            className={`arranger-style-btn ${arrangerStyle === style ? 'active' : ''}`}
                            onClick={() => { setDataDialValue(ARRANGER_STYLES.indexOf(style)); void startArranger(style) }}
                          >{style}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="arranger-dial-column" aria-label="Colonna Data Dial, Transpose, Touch Strip, Loop e Sampler Rec">
                  {/* ALTO COLONNA DATA DIAL: blocco compatto TRANSPOSE */}
                  <section className="arranger-dial-panel arranger-dial-transpose" aria-label="Trasposizione e ottava tastiera">
                    <div className="arranger-dial-panel-title">TRANSPOSE &amp; OCTAVE</div>
                    <div className="arranger-transpose-block">
                      <button type="button" className="arranger-dial-btn" aria-label="Transpose meno" onClick={() => setTranspose((value) => Math.max(-12, value - 1))}>TRANS -</button>
                      <output className="arranger-transpose-readout" aria-live="off">{transpose > 0 ? `+${transpose}` : transpose} st</output>
                      <button type="button" className="arranger-dial-btn" aria-label="Transpose più" onClick={() => setTranspose((value) => Math.min(12, value + 1))}>TRANS +</button>
                    </div>
                    <div className="arranger-octave-block" role="group" aria-label="Ottava tastiera">
                      <span className="arranger-octave-caption">OCTAVE</span>
                      {([-1, 0, 1] as const).map((shift) => (
                        <button
                          key={shift}
                          type="button"
                          className={`arranger-octave-btn ${octaveShift === shift ? 'active' : ''}`}
                          aria-pressed={octaveShift === shift}
                          aria-label={`Ottava ${shift > 0 ? `più ${shift}` : shift < 0 ? `meno ${-shift}` : 'zero'}`}
                          onClick={() => setOctaveShift(shift)}
                        >{shift > 0 ? `+${shift}` : shift}</button>
                      ))}
                      <output className="arranger-octave-readout">{octaveShift > 0 ? `+${octaveShift}` : octaveShift}</output>
                    </div>
                  </section>

                  {/* CENTRO COLONNA DATA DIAL: manopola dorata + Touch Strip verticale LED stile Pioneer DJS-1000 */}
                  <section className="arranger-dial-panel arranger-dial-core" aria-label="Data Dial e Touch Strip">
                    <div className="arranger-dial-core-row">
                      <div className="arranger-dial-knob">
                        <span className="arranger-dial-label">DATA DIAL</span>
                        <button
                          type="button"
                          className="arranger-data-dial"
                          style={{ '--dial-angle': `${(dataDialStyleIndex / Math.max(1, ARRANGER_STYLES.length - 1)) * 270 - 135}deg` } as React.CSSProperties}
                          aria-label={`Gira il Data Dial per selezionare lo stile, attuale ${ARRANGER_STYLES[dataDialStyleIndex]}`}
                          title="Clic: stile successivo - clic destro: precedente"
                          onClick={() => turnDataDial(1)}
                          onContextMenu={(event) => { event.preventDefault(); turnDataDial(-1) }}
                        >
                          <span className="arranger-dial-pointer" />
                        </button>
                        <output className="arranger-dial-style-readout">{ARRANGER_STYLES[dataDialStyleIndex]}</output>
                        <div className="arranger-dial-step-row">
                          <button type="button" className="arranger-dial-step" aria-label="Stile precedente" onClick={() => turnDataDial(-1)}>-</button>
                          <button type="button" className="arranger-dial-step" aria-label="Stile successivo" onClick={() => turnDataDial(1)}>+</button>
                        </div>
                        <div className="arranger-octapad-row" role="group" aria-label="Octapad percussioni">
                          {OCTAPAD_PADS.map((pad) => (
                            <button
                              key={pad.label}
                              type="button"
                              className={`arranger-octapad-btn pad-g-${PAD_GROUP_BY_INDEX[pad.index]} ${activePads.has(pad.index) ? 'pad-active' : ''}`}
                              style={padGlowStyle(pad.index)}
                              aria-label={`Octapad ${pad.label}`}
                              onPointerDown={(event) => { event.preventDefault(); void triggerPerformancePad(pad.index) }}
                              onContextMenu={(event) => event.preventDefault()}
                            >{pad.label}</button>
                          ))}
                        </div>
                      </div>
                      <div className={`arranger-touch-strip mode-${stripMode}`}>
                        <div className="arranger-touch-strip-head">
                          <span>TOUCH STRIP</span>
                          <output className="arranger-strip-readout">{stripReadout}</output>
                        </div>
                        <div className="arranger-touch-strip-body">
                          <div
                            ref={stripRailRef}
                            className={`arranger-strip-rail ${stripTouching ? 'touching' : ''} ${stripHold ? 'held' : ''}`}
                            role="slider"
                            tabIndex={0}
                            aria-label={`Touch Strip verticale modalità ${stripMode.toUpperCase()}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(effectiveStripValue * 100)}
                            aria-valuetext={stripReadout}
                            onPointerDown={handleStripDown}
                            onPointerMove={handleStripMove}
                            onPointerUp={handleStripUp}
                            onPointerCancel={handleStripUp}
                            onLostPointerCapture={() => handleStripUp()}
                            onKeyDown={handleStripKeyDown}
                            onKeyUp={handleStripKeyUp}
                            onContextMenu={(event) => event.preventDefault()}
                          >
                            <div className="arranger-strip-leds" aria-hidden="true">
                              {Array.from({ length: TOUCH_STRIP_SEGMENTS }, (_, index) => {
                                const position = (index + 0.5) / TOUCH_STRIP_SEGMENTS
                                const lit = stripMode === 'pitch'
                                  ? (effectiveStripValue >= 0.5
                                    ? position > 0.5 && position <= effectiveStripValue + 0.0001
                                    : position < 0.5 && position >= effectiveStripValue - 0.0001)
                                  : position <= effectiveStripValue + 0.0001
                                return <span key={index} className={`arranger-strip-led ${lit ? 'on' : ''}`} />
                              })}
                            </div>
                            <span className="arranger-strip-thumb" style={{ bottom: `calc(${effectiveStripValue * 100}% - 2px)` }} aria-hidden="true" />
                          </div>
                          <div className="arranger-strip-controls">
                            <div className="arranger-strip-modes" role="group" aria-label="Modalità Touch Strip">
                              {(['repeat', 'filter', 'pitch'] as const).map((mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  className={`arranger-strip-mode-btn ${stripMode === mode ? 'active' : ''}`}
                                  aria-pressed={stripMode === mode}
                                  onClick={() => handleStripModeChange(mode)}
                                >{mode.toUpperCase()}</button>
                              ))}
                            </div>
                            <button
                              type="button"
                              className={`arranger-strip-hold-btn ${stripHold ? 'active' : ''}`}
                              aria-pressed={stripHold}
                              title="HOLD: mantiene attiva la rullata o lo sweep dopo il rilascio"
                              onClick={handleToggleStripHold}
                            >HOLD</button>
                            <div className={`arranger-strip-rates ${stripMode === 'repeat' ? 'enabled' : ''}`} role="group" aria-label="Divisione rullata ritmica">
                              {(['8', '16', '32'] as const).map((rate) => (
                                <button
                                  key={rate}
                                  type="button"
                                  className={`arranger-strip-rate-btn ${rollDivision === rate ? 'active' : ''}`}
                                  aria-pressed={rollDivision === rate}
                                  aria-label={`Rullata ${rate === '8' ? '1/8' : rate === '16' ? '1/16' : '1/32'}`}
                                  onClick={() => setRollDivision(rate)}
                                >1/{rate}</button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* BASSO COLONNA DATA DIAL: LOOP & SAMPLER REC */}
                  <section className="arranger-dial-panel arranger-dial-loop" aria-label="Loop e Sampler Rec">
                    <div className="arranger-dial-panel-head">
                      <span className="arranger-dial-panel-title">LOOP &amp; SAMPLER REC</span>
                      <span className={`arranger-dial-loop-state ${loopRecording ? 'rec' : loopPlaying ? 'play' : ''}`}>{loopRecording ? 'REC' : loopPlaying ? 'PLAY' : 'READY'}</span>
                    </div>
                    <label className="arranger-dial-field">
                      <span>DURATA</span>
                      <select aria-label="Durata loop in battute" className="select-hardware arranger-dial-select" value={loopBars} onChange={(event) => setLoopBars(Number(event.target.value) as 1 | 2 | 4)}>
                        <option value={1}>1 BATTUTA</option><option value={2}>2 BATTUTE</option><option value={4}>4 BATTUTE</option>
                      </select>
                    </label>
                    <div className="arranger-dial-btn-row">
                      <button type="button" className={`hardware-btn arranger-dial-action ${loopRecording ? 'live' : ''}`} aria-pressed={loopRecording} onClick={toggleLoopRecording}>{loopRecording ? 'STOP & PLAY LOOP' : loopPlaying ? 'REC NUOVO LOOP' : 'REC LOOP'}</button>
                      <button type="button" className={`hardware-btn arranger-dial-action ${loopPlaying ? 'live' : ''}`} aria-pressed={loopPlaying} disabled={loopSequence.current.length === 0} onClick={() => setLoopPlaying((playing) => !playing)}>{loopPlaying ? 'STOP LOOP' : 'PLAY LOOP'}</button>
                    </div>
                    <label className="arranger-dial-field">
                      <span>DESTINAZ.</span>
                      <select aria-label="Pad sampler destinazione" className="select-hardware arranger-dial-select" value={samplerSlot} onChange={(event) => setSamplerSlot(Number(event.target.value))}>
                        {RHYTHM_PAD_LABELS.map((label, index) => <option key={`${label}-${index}`} value={index}>PAD {index + 1} - {label}</option>)}
                      </select>
                    </label>
                    <button type="button" className={`hardware-btn arranger-dial-action rec-to-pad-btn ${recording ? 'live' : ''}`} onClick={() => void recordToPad()}>{recording ? <><Square size={13} fill="currentColor" /> SALVA NEL PAD</> : 'REC TO PAD'}</button>
                  </section>
                </div>
              </div>
              <div className="arranger-styles" aria-label="Sezioni arranger">
                {ARRANGER_STYLES.map((style) => (
                  <button type="button" key={style} className={`arranger-style-btn text-[9px] px-1 truncate min-w-0 ${arrangerStyle === style ? 'active' : ''}`} aria-pressed={arrangerStyle === style} onClick={() => { setDataDialValue(ARRANGER_STYLES.indexOf(style)); void startArranger(style) }}>{style}</button>
                ))}
                <button type="button" key="sync" className={`arranger-style-btn arranger-sync-btn text-[9px] px-1 truncate min-w-0 ${arrangerPlaying ? 'active' : ''}`} aria-pressed={arrangerPlaying} onClick={() => arrangerPlaying ? stopArranger() : void startArranger(ARRANGER_STYLES[dataDialStyleIndex])}>{arrangerPlaying ? 'STOP' : 'SYNC START'}</button>
              </div>
            </div>
            {/* DESTRA: 16-PAD REAL DRUM KIT (4×4) + DJ PERFORMANCE FX (2×4) + Cutoff Delay Reverb */}
            <div className="arranger-column arranger-col-right flex h-full min-h-0 min-w-0 flex-col justify-between gap-2">
              {/* 16-PAD REAL DRUM KIT */}
              <div className="arranger-pads shrink-0" aria-label="16-Pad Real Drum Kit">
                <div className="arranger-pads-label">16-PAD REAL DRUM KIT</div>
                <div className="hardware-performance-pads arranger-drum-kit-grid gap-1.5" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                  {DRUM_KIT_PADS.map((pad) => (
                    <button
                      type="button"
                      key={`${pad.shortLabel}-${pad.index}`}
                      className={`hardware-pad arranger-pad arranger-drum-pad pad-g-${pad.group} h-7 min-h-[26px] shrink-0 text-[9px] font-bold ${activePads.has(pad.index) ? 'pad-active' : ''}`}
                      style={padGlowStyle(pad.index)}
                      data-pad-group={pad.group}
                      data-pad-index={pad.index}
                      aria-label={`Pad ${pad.index + 1} ${pad.label}`}
                      title={`${pad.label}${customPadBuffersRef.current.has(pad.index) ? ' · campione registrato' : ''}`}
                      onPointerDown={(event) => {
                        if (event.pointerType === 'mouse' && event.button !== 0) return
                        event.preventDefault()
                        void triggerPerformancePad(pad.index)
                      }}
                      onContextMenu={(event) => event.preventDefault()}
                    >{pad.shortLabel}{customPadBuffersRef.current.has(pad.index) && <i className="arranger-pad-rec-dot" aria-hidden="true" />}</button>
                  ))}
                </div>
              </div>
              {/* LIVE LOOP RECORDER: invio loop ai deck, mini-jog scratch e vocoder */}
              <div className="arranger-loop-rec" aria-label="Live Loop Recorder">
                <div className="arranger-loop-rec-title">LIVE LOOP RECORDER</div>
                <div className="arranger-loop-rec-status">
                  <span>{loopRecording ? 'REC' : loopPlaying ? 'PLAY' : 'READY'}</span>
                  <span><strong>{loopNoteCount}</strong> NOTE · {loopBars} BATT.</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" className={`arranger-lit-btn ${loopSentDeck === 'A' ? 'active' : ''}`} disabled={sendingDeck !== null} aria-label="Invia loop registrato a Deck A" onClick={() => void sendLoopToDeck('A')}>{sendingDeck === 'A' ? 'INVIO...' : 'INVIA A DECK A'}</button>
                  <button type="button" className={`arranger-lit-btn ${loopSentDeck === 'B' ? 'active' : ''}`} disabled={sendingDeck !== null} aria-label="Invia loop registrato a Deck B" onClick={() => void sendLoopToDeck('B')}>{sendingDeck === 'B' ? 'INVIO...' : 'INVIA A DECK B'}</button>
                </div>
                <div className="arranger-loop-rec-row">
                  <button
                    type="button"
                    className={`arranger-mini-jog ${loopPlaying ? 'spin' : ''}`}
                    aria-label="Mini jog scratch"
                    title="Mini-jog scratch: trascina su/giù per piegare il loop"
                    onPointerDown={handleJogDown}
                    onPointerMove={handleJogMove}
                    onPointerUp={handleJogUp}
                    onPointerCancel={handleJogUp}
                  >
                    <span className="arranger-mini-jog-disc" />
                    <span ref={jogNeedleRef} className="arranger-mini-jog-needle" />
                  </button>
                  <button type="button" className={`arranger-lit-btn ${vocoder ? 'active' : ''}`} aria-pressed={vocoder} aria-label="Attiva vocoder" onClick={() => setVocoder((enabled) => !enabled)}>VOCODER {vocoder ? 'ON' : 'OFF'}</button>
                </div>
              </div>
              <div className="arranger-fx p-2 text-[10px]" aria-label="Controlli filtro ed effetti">
                {/* Barra superiore: SYNTH / FREQ · FX / ARP */}
                <div className="grid grid-cols-2 gap-1.5 mb-1.5 text-[9px] uppercase tracking-wider text-zinc-500 font-semibold">
                  <button
                    type="button"
                    className={`arranger-fx-tab ${fxCategory === 'synth' ? 'active' : ''}`}
                    aria-pressed={fxCategory === 'synth'}
                    onClick={() => setFxCategory('synth')}
                  >SYNTH / FREQ</button>
                  <button
                    type="button"
                    className={`arranger-fx-tab ${fxCategory === 'fx' ? 'active' : ''}`}
                    aria-pressed={fxCategory === 'fx'}
                    onClick={() => setFxCategory('fx')}
                  >FX / ARP</button>
                </div>

                {fxCategory === 'synth' ? (
                  <div className="grid shrink-0 grid-cols-5 gap-x-1 gap-y-1 p-1 pt-2">
                    <SynthKnob label="CUTOFF" value={cutoff} min={120} max={16000} step={1} format={(v) => Math.round(v) + ' Hz'} onChange={(next) => { setCutoff(next); for (const active of voices.current.values()) active.voices.forEach((voice) => voice.setCutoff(next)) }} />
                    <SynthKnob label="RES" value={q} min={0.1} max={18} step={0.05} format={(v) => v.toFixed(2)} onChange={(next) => { setQ(next); for (const active of voices.current.values()) active.voices.forEach((voice) => voice.setResonance(next)) }} />
                    <SynthKnob label="ATTACK" value={attack} min={0.001} max={0.5} step={0.001} format={(v) => (v * 1000).toFixed(0) + ' ms'} onChange={setAttack} />
                    <SynthKnob label="DECAY" value={decay} min={0.02} max={2} step={0.01} format={(v) => (v * 1000).toFixed(0) + ' ms'} onChange={setDecay} />
                    <SynthKnob label="SUSTAIN" value={sustainLevel} min={0} max={1} step={0.01} format={(v) => Math.round(v * 100) + '%'} onChange={setSustainLevel} />
                    <SynthKnob label="RELEASE" value={release} min={0.02} max={1.5} step={0.01} format={(v) => v.toFixed(2) + ' s'} onChange={setRelease} />
                    <SynthKnob label="DETUNE" value={detune} min={-12} max={12} step={0.05} format={(v) => (v > 0 ? '+' : '') + v.toFixed(2) + ' st'} onChange={setDetune} />
                    <SynthKnob label="DRIVE" value={drive} min={0} max={1} step={0.01} format={(v) => Math.round(v * 100) + '%'} onChange={setDrive} />
                    <SynthKnob label="GLIDE" value={glide} min={0} max={0.5} step={0.005} format={(v) => (v <= 0.0001 ? 'OFF' : (v * 1000).toFixed(0) + ' ms')} onChange={setGlide} />
                    <SynthKnob label="UNISON" value={unison} min={1} max={5} step={1} format={(v) => Math.round(v) + ' VOCI'} onChange={(next) => setUnison(Math.round(next))} />
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 p-2">
                    {(['delay', 'reverb', 'chorus'] as const).map((effectName) => (
                      <label key={effectName}>{effectName.toUpperCase()} <output>{Math.round(effects[effectName] * 100)}%</output>
                        <input aria-label={effectName === 'delay' ? `Delay sincronizzato a ${Math.round(bpm)} BPM` : effectName} type="range" min="0" max="1" step="0.01" value={effects[effectName]} onChange={(event) => setEffects((current) => ({ ...current, [effectName]: Number(event.target.value) }))} />
                      </label>
                    ))}
                    <label>ARP SYNC
                      <select aria-label="Divisione arpeggiatore" value={arpDivision} onChange={(event) => setArpDivision(Number(event.target.value) as 1 | 2 | 4)}>
                        <option value={1}>1/4</option><option value={2}>1/8</option><option value={4}>1/16</option>
                      </select>
                    </label>
                    <button type="button" className={`hardware-btn ${arpeggiator ? 'live' : ''}`} aria-pressed={arpeggiator} onClick={() => setArpeggiator((enabled) => !enabled)}>ARPEGGIATORE {arpeggiator ? 'ON' : 'OFF'}</button>
                  </div>
                )}
              </div>
            </div>
          </div>
    {/* METÀ INFERIORE - TASTIERA 4 OTTAVE C2-C6 A TUTTA LARGHEZZA */}
    <div className="arranger-keyboard-half w-full shrink-0" style={{ height: 'clamp(238px, 29vh, 300px)', minHeight: 0, flex: '0 0 auto' }}>
      {/* BARRA SUPERIORE COMPATTA: intervallo tastiera + 5 funzioni performative a destra */}
      <div className="arranger-perf-bar">
        <div className="arranger-octave-control" aria-label="Intervallo tastiera">
          <strong>{octaveRangeLabel}</strong>
          {transpose !== 0 && <span className="arranger-perf-pill">TRANS {transpose > 0 ? `+${transpose}` : transpose}</span>}
          {octaveShift !== 0 && <span className="arranger-perf-pill">OCT {octaveShift > 0 ? `+${octaveShift}` : octaveShift}</span>}
          {splitEnabled && <span className="arranger-perf-pill split">SPLIT C2-B3</span>}
        </div>
        <div className="arranger-perf-buttons" role="group" aria-label="Funzioni performative tastiera">
          <button type="button" className={`arranger-perf-btn ${splitEnabled ? 'active' : ''}`} aria-pressed={splitEnabled} title="SPLIT: divide la tastiera in zona lower e upper" onClick={() => setSplitEnabled((enabled) => !enabled)}>SPLIT</button>
          <button type="button" className={`arranger-perf-btn ${dualLayerActive ? 'active' : ''}`} aria-pressed={dualLayerActive} title="DUAL LAYER: attiva entrambi i layer A + B" onClick={toggleDualLayer}>DUAL LAYER</button>
          <button type="button" className={`arranger-perf-btn ${harmony ? 'active' : ''}`} aria-pressed={harmony} title="HARMONY: aggiunge una terza diatona alla nota suonata" onClick={() => setHarmony((enabled) => !enabled)}>HARMONY</button>
          <button type="button" className={`arranger-perf-btn ${chordMemory ? 'active' : ''}`} aria-pressed={chordMemory} title="CHORD MEM: memorizza l'ultimo accordo suonato e lo ripropone da ogni tasto" onClick={toggleChordMemory}>CHORD MEM</button>
          <button type="button" className={`arranger-perf-btn ${fadeInOut ? 'active' : ''}`} aria-pressed={fadeInOut} title="FADE IN/OUT: rilascio delle note con dissolvenza morbida" onClick={() => setFadeInOut((enabled) => !enabled)}>FADE IN/OUT</button>
        </div>
      </div>
      {/* LIGHT GUIDE: barra LED sottile tra barra comandi e tastiera, allineata ai tasti */}
      <div className="arranger-light-guide" aria-hidden="true">
        {pianoNotes.map((midi) => {
          const isBlack = BLACK_NOTES.has(midi % 12)
          const position = isBlack
            ? (whiteKeyIndex(midi, baseMidi) / whiteKeys.length) * 100
            : ((whiteKeyIndex(midi, baseMidi) + 0.5) / whiteKeys.length) * 100
          const active = isKeySounding(midi)
          const inScale = scalePitchClasses.includes(midi % 12)
          const root = midi % 12 === keyRootPc
          return (
            <span
              key={midi}
              className={`light-guide-led ${isBlack ? 'black-pos' : 'white-pos'} ${inScale ? 'scale' : ''} ${root ? 'root' : ''} ${active ? 'active' : ''} ${splitEnabled && midi >= 36 && midi <= 59 ? 'split-lower' : ''}`}
              style={{ left: `${position}%` }}
            />
          )
        })}
      </div>
      <div
        className={`piano-keyboard arranger-keyboard-49 ${splitEnabled ? 'arranger-split-active' : ''}`}
        aria-label={`Tastiera da ${noteLabel(baseMidi + octaveShift * 12)} a ${noteLabel(baseMidi + 48 + octaveShift * 12)}`}
        onPointerMove={handleKeyboardPointerMove}
        onPointerLeave={handleKeyboardPointerLeave}
      >
        {whiteKeys.map((midi) => (
          <button
            type="button"
            key={midi}
            data-piano-midi={midi}
            className={`piano-key piano-white-key ${isKeySounding(midi) ? 'pressed' : ''} ${scalePitchClasses.includes(midi % 12) ? 'scale-note' : ''} ${splitEnabled && midi >= 36 && midi <= 59 ? 'split-lower' : ''} ${midi % 12 === keyRootPc ? 'key-root' : ''}`}
            aria-label={`Nota ${noteLabel(midi + octaveShift * 12)}${splitEnabled && midi >= 36 && midi <= 59 ? ' · zona split' : ''}`}
            onPointerDown={(event) => handlePianoKeyDown(event, midi)}
            onPointerEnter={(event) => handlePianoKeyEnter(event, midi)}
            onPointerUp={handlePianoKeyUp}
            onPointerCancel={handlePianoKeyUp}
            onPointerLeave={handlePianoKeyLeave}
            onContextMenu={(event) => event.preventDefault()}
          ><span>{noteLabel(midi)}</span></button>
        ))}
        {pianoNotes.filter((midi) => BLACK_NOTES.has(midi % 12)).map((midi) => (
          <button
            type="button"
            key={midi}
            data-piano-midi={midi}
            className={`piano-key piano-black-key ${isKeySounding(midi) ? 'pressed' : ''} ${scalePitchClasses.includes(midi % 12) ? 'scale-note' : ''} ${splitEnabled && midi >= 36 && midi <= 59 ? 'split-lower' : ''} ${midi % 12 === keyRootPc ? 'key-root' : ''}`}
            style={{ left: `${(whiteKeyIndex(midi, baseMidi) / whiteKeys.length) * 100}%` }}
            aria-label={`Nota ${noteLabel(midi + octaveShift * 12)}${splitEnabled && midi >= 36 && midi <= 59 ? ' · zona split' : ''}`}
            onPointerDown={(event) => handlePianoKeyDown(event, midi)}
            onPointerEnter={(event) => handlePianoKeyEnter(event, midi)}
            onPointerUp={handlePianoKeyUp}
            onPointerCancel={handlePianoKeyUp}
            onPointerLeave={handlePianoKeyLeave}
            onContextMenu={(event) => event.preventDefault()}
          ><span>{noteLabel(midi)}</span></button>
        ))}
      </div>
      {/* BARRA INFERIORE SOTTILE (h-6): solo informazioni essenziali, più spazio ai tasti */}
      <div className="arranger-perf-strip h-6">
        <div className="arranger-octave-control" aria-label="Stato tastiera">
          <strong>{octaveRangeLabel}</strong>
          {harmony && <span className="arranger-perf-flag">HARMONY ON</span>}
          {chordMemory && <span className="arranger-perf-flag">CHORD MEM</span>}
        </div>
        <div className="arranger-perf-status">
          <button
            type="button"
            className={`arranger-perf-sustain ${sustain ? 'on' : ''}`}
            aria-pressed={sustain}
            aria-label={`Sustain ${sustain ? 'attivo' : 'disattivato'}`}
            onClick={() => setSustain((enabled) => !enabled)}
          >SUSTAIN <strong>{sustain ? 'ON' : 'OFF'}</strong></button>
          <span className="arranger-perf-divider" aria-hidden="true" />
          <span className="arranger-perf-pa" aria-label="PA Safe Limiter attivo">
            <span ref={paStripLedRef} className="pa-safe-led idle" aria-hidden="true" />
            <span>PA SAFE LIMITER ACTIVE</span>
          </span>
        </div>
      </div>
    </div>
        </div>
        {error && <p className="music-modal-error" role="alert">{error}</p>}
      </section>
      </div>
  </div>
)
}