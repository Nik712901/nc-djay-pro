export type MathVoice =
  | 'kick'
  | 'snare'
  | 'hat'
  | 'openHat'
  | 'brush'
  | 'cymbal'
  | 'bass'
  | 'chord'
  | 'siren'
  | 'riser'
  | 'horn'
  | 'vocal'
  | 'bleep'
  | 'clap'
  | 'conga'
  | 'shaker'
  | 'pluck'
  | 'pad'
  | 'reese'
  | 'acid'
  | 'scratch'
  | 'strings'
  | 'clav'
  | 'arp'
  | 'impact'
  | 'laser'
  | 'bell'
  | 'tom'
  | 'organ'
  | 'fm'
  | 'vinyl'
  | 'brass'
  | 'wobble'
  | 'sub'

export interface MathPatternStep {
  beat: number
  voice: MathVoice
  level?: number
  pad?: number
  note?: number
  part?: number
}

export type PianoPreset = 'grand' | 'rhodes' | 'acid303' | 'supersaw' | 'sub808' | 'organ' | 'strings' | 'brass' | 'technoLead' | 'sax' | 'flute' | 'acousticGuitar' | 'electricGuitar' | 'accordion' | 'drumKit'

export interface PianoNoteVoice {
  release: (when?: number) => void
  /** Dissolvenza rapida anti-click (default 12 ms) usata sui cambi di timbro/funzione. */
  fadeOut: (fadeSeconds?: number) => void
  setCutoff: (frequency: number, when?: number) => void
  setResonance: (q: number, when?: number) => void
  setExpressive: (pitchBend: number, modulation: number, when?: number) => void
}

export interface PianoLayerSettings {
  preset: PianoPreset
  volume: number
  low: number
  mid: number
  high: number
}

export interface PianoEffectsSettings {
  chorus: number
  delay: number
  reverb: number
  bpm: number
}

export interface PianoMixer {
  input: readonly [AudioNode, AudioNode]
  setLayer: (layer: 0 | 1, settings: PianoLayerSettings) => void
  setEffects: (settings: PianoEffectsSettings) => void
  disconnect: () => void
}

export interface PianoSequenceNote {
  midi: number
  start: number
  duration: number
  velocity: number
}

export interface MathSoundPack {
  name: string
  bpm: number
  pads: readonly string[]
  voices: readonly MathVoice[]
  pattern: readonly MathPatternStep[]
}

export interface MathRhythmPattern {
  name: string
  pattern: readonly MathPatternStep[]
}

const chordRatios = [1, 5 / 4, 3 / 2, 2]
const kick = (beat: number, level = 0.22): MathPatternStep => ({ beat, voice: 'kick', level })
const snare = (beat: number, level = 0.2): MathPatternStep => ({ beat, voice: 'snare', level })
const hat = (beat: number, level = 0.12): MathPatternStep => ({ beat, voice: 'hat', level })
const openHat = (beat: number, level = 0.12): MathPatternStep => ({ beat, voice: 'openHat', level })
const conga = (beat: number, level = 0.22): MathPatternStep => ({ beat, voice: 'conga', level })
const bass = (beat: number, level = 0.19): MathPatternStep => ({ beat, voice: 'bass', level })
const chord = (beat: number, level = 0.12): MathPatternStep => ({ beat, voice: 'chord', level })

export const MATH_RHYTHM_PATTERNS: readonly MathRhythmPattern[] = [
  {
    name: 'Club 4/4',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), snare(1, 0.1), snare(3, 0.1)],
  },
  {
    name: 'Tech Roll',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), snare(1.5, 0.12), snare(2.5, 0.14), snare(2.75, 0.1)],
  },
  {
    name: 'Hip-Hop Break',
    pattern: [kick(0), kick(2.5), snare(1), snare(3), hat(0.5), hat(1.5), hat(2), hat(3.5)],
  },
  {
    name: 'Reggaeton Dembow',
    pattern: [kick(0), kick(2), snare(0.75), snare(2.5), hat(0.5), hat(1.5), hat(2.5), hat(3.5), { beat: 3.25, voice: 'clap', level: 0.13 }],
  },
  {
    name: 'Acid 303',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), { beat: 0.75, voice: 'acid', level: 0.13 }, { beat: 1.75, voice: 'acid', level: 0.17 }, { beat: 2.75, voice: 'acid', level: 0.14 }, { beat: 3.75, voice: 'acid', level: 0.18 }],
  },
  {
    name: 'Trap Rolls',
    pattern: [kick(0), kick(2.5), snare(2), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.25, 0.08), hat(2.5), hat(2.75, 0.08), hat(3), hat(3.25, 0.08), hat(3.5), hat(3.75, 0.08)],
  },
  {
    name: 'Pop',
    pattern: [kick(0), kick(2), snare(1), snare(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), { beat: 3.25, voice: 'clap', level: 0.14 }],
  },
  {
    name: 'Rock',
    pattern: [kick(0), kick(2), snare(1), snare(3), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), { beat: 1.25, voice: 'clap', level: 0.16 }, { beat: 3.25, voice: 'clap', level: 0.18 }],
  },
  {
    name: 'Dance',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), snare(1), snare(3), { beat: 2.75, voice: 'clap', level: 0.2 }],
  },
  {
    name: 'House',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), snare(1.5), snare(3.5), openHat(1.75), openHat(3.75)],
  },
  {
    name: 'Techno',
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), snare(2), openHat(1.75), openHat(3.75)],
  },
  {
    name: 'Latino / Salsa',
    pattern: [kick(0), kick(2.5), snare(1), snare(3), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), conga(0.5), conga(1.5), conga(2.5), conga(3.5)],
  },
  {
    name: 'Waltz',
    pattern: [kick(0), hat(0.5), snare(1), hat(1.5), kick(2), hat(2.5), snare(3), hat(3.5)],
  },
  {
    name: 'Jazz',
    pattern: [kick(0), snare(1), snare(2.5), hat(0.5), hat(1), hat(1.5), hat(2), hat(2.5), hat(3), hat(3.5), { beat: 1.25, voice: 'brush', level: 0.12 }, { beat: 3.25, voice: 'brush', level: 0.14 }],
  },
]

export const MATH_SOUND_PACKS: readonly MathSoundPack[] = [
  {
    name: 'Essentials', bpm: 124,
    pads: ['Club Kick', 'Air Horn', 'Echo Bleep', 'Chord Stab', 'Closed Hat', 'Crash', 'Riser', 'Snare'],
    voices: ['kick', 'horn', 'bleep', 'chord', 'hat', 'cymbal', 'riser', 'snare'],
    pattern: [kick(0), hat(0.5), kick(1), hat(1.5), kick(2), snare(3), hat(2.5), hat(3.5)],
  },
  {
    name: 'House Bass', bpm: 122,
    pads: ['Deep Kick', 'Sub Bass', 'Organ Chord', 'Clap', 'Open Hat', 'Ride', 'Bass Pluck', 'Shaker'],
    voices: ['kick', 'sub', 'organ', 'clap', 'hat', 'cymbal', 'pluck', 'shaker'],
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), bass(1.5), bass(3.5)],
  },
  {
    name: 'Hip Hop Vol. 4', bpm: 90,
    pads: ['808 Sub', 'Boom Bap Kick', 'Dusty Snare', 'Vinyl Bleep', 'Closed Hat', 'Rimshot', 'Scratch Hit', 'Snare Roll'],
    voices: ['sub', 'kick', 'snare', 'vinyl', 'hat', 'tom', 'scratch', 'clap'],
    pattern: [kick(0), snare(1), hat(0.5), hat(1.5), kick(2.5), snare(3), hat(2.5), hat(3.5)],
  },
  {
    name: 'Techno Peak', bpm: 132,
    pads: ['909 Kick', 'Acid 303', 'Industrial Hit', 'Rave Chord', 'Closed Hat', 'Metal Ride', 'Peak Tom', 'Factory Snare'],
    voices: ['kick', 'acid', 'impact', 'chord', 'hat', 'cymbal', 'tom', 'snare'],
    pattern: [kick(0), kick(1), kick(2), kick(3), hat(0.5), hat(1.5), hat(2.5), hat(3.5), chord(2.5)],
  },
  {
    name: 'Afro & Latin', bpm: 118,
    pads: ['Tribal Kick', 'Conga', 'Bongo', 'Shaker', 'Clave', 'Afro Bass', 'Vocal Chop', 'Hand Drum'],
    voices: ['kick', 'conga', 'tom', 'shaker', 'clap', 'bass', 'vocal', 'tom'],
    pattern: [kick(0), { beat: 0.75, voice: 'conga' }, snare(1), { beat: 1.5, voice: 'shaker' }, kick(2), { beat: 2.75, voice: 'tom' }, snare(3), { beat: 3.5, voice: 'shaker' }],
  },
  {
    name: 'EDM Festival', bpm: 128,
    pads: ['Big Room Kick', 'Supersaw Lead', 'Festival Snare', 'Impact', 'Closed Hat', 'Crash', 'Mega Riser', 'Drop Horn'],
    voices: ['kick', 'strings', 'snare', 'impact', 'hat', 'cymbal', 'riser', 'brass'],
    pattern: [kick(0), kick(1), kick(2), kick(3), snare(0.5, 0.1), snare(1.5, 0.1), snare(2.5, 0.14), { beat: 3.5, voice: 'riser', level: 0.13 }],
  },
  {
    name: 'Dubstep & Trap', bpm: 140,
    pads: ['808 Kick', 'Wobble Bass', 'Trap Snare', 'Hi-Hat Roll', 'Sub Drop', 'Laser', 'Trap Siren', 'Metal Hit'],
    voices: ['kick', 'wobble', 'snare', 'shaker', 'sub', 'laser', 'siren', 'impact'],
    pattern: [kick(0), snare(1), { beat: 1.5, voice: 'hat' }, kick(2.5), snare(3), { beat: 0.5, voice: 'hat' }, { beat: 2.75, voice: 'shaker' }, bass(3.5)],
  },
  {
    name: 'Vocal & FX', bpm: 126,
    pads: ['Vocal Chop', 'Echo Bleep', 'Sweep Up', 'Dub Siren', 'Reverse Hit', 'Air Horn', 'Noise Rise', 'Vocal Snare'],
    voices: ['vocal', 'bleep', 'riser', 'siren', 'impact', 'horn', 'riser', 'snare'],
    pattern: [kick(0, 0.12), { beat: 1, voice: 'vocal', level: 0.14 }, hat(1.5), { beat: 2, voice: 'bleep', level: 0.12 }, { beat: 3, voice: 'siren', level: 0.12 }, hat(3.5)],
  },
  {
    name: 'Deep & Melodic House', bpm: 120,
    pads: ['Warm Kick', 'Soft Pad', 'Bell Pluck', 'Organic Hat', 'Deep Bass', 'Shaker', 'Air Chord', 'Soft Snare'],
    voices: ['kick', 'pad', 'pluck', 'shaker', 'bass', 'hat', 'chord', 'snare'],
    pattern: [kick(0), hat(0.5), bass(1), hat(1.5), kick(2), { beat: 2.5, voice: 'pluck', level: 0.12 }, snare(3, 0.13), hat(3.5)],
  },
  {
    name: 'Drum & Bass / Jungle', bpm: 174,
    pads: ['Amen Kick', 'Break Snare', 'Reese Bass', 'Jungle Hat', 'Break Chop', 'Sub Drop', 'Ride', 'Ghost Snare'],
    voices: ['kick', 'snare', 'reese', 'hat', 'scratch', 'sub', 'cymbal', 'snare'],
    pattern: [kick(0), hat(0.5), snare(1), { beat: 1.5, voice: 'hat' }, { beat: 1.75, voice: 'snare', level: 0.1 }, kick(2.5), snare(3), hat(3.5)],
  },
  {
    name: 'Reggaeton & Moombahton', bpm: 108,
    pads: ['Dembow Kick', 'Reggaeton Snare', 'Brass Stab', 'Guiro Shaker', 'Low Tom', 'Sub Bass', 'Clap', 'Vocal Hit'],
    voices: ['kick', 'snare', 'brass', 'shaker', 'tom', 'sub', 'clap', 'vocal'],
    pattern: [kick(0), { beat: 0.75, voice: 'clap' }, snare(1), kick(2), { beat: 2.5, voice: 'shaker' }, snare(3), { beat: 3.5, voice: 'brass', level: 0.12 }],
  },
  {
    name: 'Tech House Grooves', bpm: 126,
    pads: ['Rolling Kick', 'Rubber Bass', 'Dry Clap', 'Minimal Bleep', 'Closed Hat', 'Open Hat', 'Perc Hit', 'Short Riser'],
    voices: ['kick', 'fm', 'clap', 'bleep', 'hat', 'shaker', 'tom', 'riser'],
    pattern: [kick(0), hat(0.5), kick(1), { beat: 1.75, voice: 'clap' }, kick(2), hat(2.5), kick(3), { beat: 3.5, voice: 'clap' }, bass(1.5)],
  },
  {
    name: 'Nu-Disco & Funk', bpm: 116,
    pads: ['Funk Kick', 'Slap Bass', 'Clavinet', 'Disco Strings', 'Cowbell', 'Open Hat', 'Funk Clap', 'Brass Shot'],
    voices: ['kick', 'bass', 'clav', 'strings', 'bell', 'hat', 'clap', 'brass'],
    pattern: [kick(0), hat(0.5), { beat: 1, voice: 'clav', level: 0.13 }, snare(1.5), kick(2), hat(2.5), { beat: 3, voice: 'strings', level: 0.12 }, snare(3.5)],
  },
  {
    name: 'Trance & Progressive', bpm: 138,
    pads: ['Trance Kick', 'Arpeggio', 'Uplifter', 'Gate Chord', 'Clap', 'Open Hat', 'Supersaw', 'Downlifter'],
    voices: ['kick', 'arp', 'riser', 'chord', 'clap', 'hat', 'strings', 'laser'],
    pattern: [kick(0), { beat: 0.5, voice: 'arp', level: 0.12 }, kick(1), { beat: 1.5, voice: 'arp', level: 0.12 }, kick(2), { beat: 2.5, voice: 'arp', level: 0.12 }, snare(3), { beat: 3.5, voice: 'arp', level: 0.12 }],
  },
  {
    name: 'Lo-Fi & Chill Beats', bpm: 84,
    pads: ['Dusty Kick', 'Lo-Fi Snare', 'Vinyl Crackle', 'Mellow Keys', 'Warm Bass', 'Soft Hat', 'Tape Bleep', 'Brush Hit'],
    voices: ['kick', 'snare', 'vinyl', 'fm', 'bass', 'shaker', 'bleep', 'clap'],
    pattern: [kick(0), hat(0.5, 0.08), snare(1.5, 0.12), { beat: 2, voice: 'vinyl', level: 0.06 }, kick(2.5, 0.16), hat(3, 0.08), snare(3.5, 0.1)],
  },
  {
    name: 'Scratch & Battle Tools', bpm: 100,
    pads: ['Scratch Tone', 'Transform Cut', 'Laser Cut', 'Battle Siren', 'Air Horn', 'Vinyl Stop', 'Scratch Chirp', 'Drop Hit'],
    voices: ['scratch', 'scratch', 'laser', 'siren', 'horn', 'vinyl', 'bleep', 'impact'],
    pattern: [{ beat: 0, voice: 'scratch', level: 0.16 }, { beat: 0.75, voice: 'scratch', level: 0.12 }, { beat: 1.5, voice: 'laser', level: 0.14 }, { beat: 2, voice: 'horn', level: 0.13 }, { beat: 3, voice: 'scratch', level: 0.16 }, { beat: 3.5, voice: 'vinyl', level: 0.1 }],
  },
]

export class MathSoundLab {
  static createPianoMixer(context: BaseAudioContext, output: AudioNode): PianoMixer {
    const inputs = ([0, 1] as const).map(() => context.createGain()) as [GainNode, GainNode]
    const layerNodes = inputs.map((input) => {
      const low = context.createBiquadFilter()
      const mid = context.createBiquadFilter()
      const high = context.createBiquadFilter()
      const chorusDry = context.createGain()
      const chorusWet = context.createGain()
      const chorusDelay = context.createDelay(0.06)
      const chorusLfo = context.createOscillator()
      const chorusDepth = context.createGain()
      const delayDry = context.createGain()
      const delayWet = context.createGain()
      const delay = context.createDelay(2)
      const delayFeedback = context.createGain()
      const reverbDry = context.createGain()
      const reverbWet = context.createGain()
      const reverbDelay = context.createDelay(1.5)
      const reverbFeedback = context.createGain()

      low.type = 'lowshelf'
      low.frequency.value = 240
      mid.type = 'peaking'
      mid.frequency.value = 1000
      mid.Q.value = 0.8
      high.type = 'highshelf'
      high.frequency.value = 4200
      input.connect(low)
      low.connect(mid)
      mid.connect(high)
      high.connect(chorusDry)
      high.connect(chorusDelay)
      chorusDry.connect(delayDry)
      chorusDelay.connect(chorusWet)
      chorusWet.connect(delayDry)
      chorusLfo.frequency.value = 0.32
      chorusDepth.gain.value = 0.008
      chorusLfo.connect(chorusDepth)
      chorusDepth.connect(chorusDelay.delayTime)
      chorusLfo.start()
      delayDry.connect(reverbDry)
      delayDry.connect(delay)
      delay.connect(delayWet)
      delayWet.connect(reverbDry)
      delay.connect(delayFeedback)
      delayFeedback.connect(delay)
      reverbDry.connect(output)
      reverbDry.connect(reverbDelay)
      reverbDelay.connect(reverbWet)
      reverbWet.connect(output)
      reverbDelay.connect(reverbFeedback)
      reverbFeedback.connect(reverbDelay)

      return {
        input,
        low,
        mid,
        high,
        chorusDry,
        chorusWet,
        chorusDelay,
        chorusLfo,
        delayDry,
        delayWet,
        delay,
        delayFeedback,
        reverbDry,
        reverbWet,
        reverbDelay,
        reverbFeedback,
      }
    })

    const setLayer = (index: 0 | 1, settings: PianoLayerSettings) => {
      const nodes = layerNodes[index]
      const now = context.currentTime
      inputs[index].gain.setTargetAtTime(Math.max(0, Math.min(1, settings.volume)), now, 0.015)
      nodes.low.gain.setTargetAtTime(Math.max(-18, Math.min(18, settings.low)), now, 0.015)
      nodes.mid.gain.setTargetAtTime(Math.max(-18, Math.min(18, settings.mid)), now, 0.015)
      nodes.high.gain.setTargetAtTime(Math.max(-18, Math.min(18, settings.high)), now, 0.015)
    }

    const setEffects = ({ chorus, delay, reverb, bpm }: PianoEffectsSettings) => {
      const safeBpm = Math.max(40, Math.min(240, Number.isFinite(bpm) ? bpm : 120))
      const beat = 60 / safeBpm
      const now = context.currentTime
      for (const nodes of layerNodes) {
        const chorusAmount = Math.max(0, Math.min(1, chorus))
        const delayAmount = Math.max(0, Math.min(1, delay))
        const reverbAmount = Math.max(0, Math.min(1, reverb))
        nodes.chorusDry.gain.setTargetAtTime(1 - chorusAmount * 0.35, now, 0.02)
        nodes.chorusWet.gain.setTargetAtTime(chorusAmount * 0.45, now, 0.02)
        nodes.chorusDelay.delayTime.setTargetAtTime(0.022, now, 0.02)
        nodes.delayDry.gain.setTargetAtTime(1 - delayAmount * 0.25, now, 0.02)
        nodes.delayWet.gain.setTargetAtTime(delayAmount * 0.42, now, 0.02)
        nodes.delay.delayTime.setTargetAtTime(Math.min(1.8, beat * 0.5), now, 0.02)
        nodes.delayFeedback.gain.setTargetAtTime(delayAmount * 0.38, now, 0.02)
        nodes.reverbDry.gain.setTargetAtTime(1 - reverbAmount * 0.2, now, 0.02)
        nodes.reverbWet.gain.setTargetAtTime(reverbAmount * 0.34, now, 0.02)
        nodes.reverbDelay.delayTime.setTargetAtTime(0.11, now, 0.02)
        nodes.reverbFeedback.gain.setTargetAtTime(reverbAmount * 0.42, now, 0.02)
      }
    }

    const disconnect = () => {
      for (const nodes of layerNodes) {
        nodes.chorusLfo.stop()
        for (const node of Object.values(nodes)) {
          if (node instanceof AudioNode) node.disconnect()
        }
      }
    }

    setEffects({ chorus: 0, delay: 0, reverb: 0, bpm: 120 })
    return { input: inputs, setLayer, setEffects, disconnect }
  }

  static getPack(name: string): MathSoundPack {
    return MATH_SOUND_PACKS.find((pack) => pack.name === name) ?? MATH_SOUND_PACKS[0]
  }

  static getRhythmPattern(name: string): MathRhythmPattern {
    return MATH_RHYTHM_PATTERNS.find((pattern) => pattern.name === name) ?? MATH_RHYTHM_PATTERNS[0]
  }

  static play(
    context: BaseAudioContext,
    output: AudioNode,
    voice: MathVoice,
    startTime = context.currentTime,
    level = 0.22,
    variation = 0,
    midiNote?: number,
  ): void {
    const time = Math.max(context.currentTime, startTime)
    const pitch = 1 + Math.sin(variation * 12.9898) * 0.1
    const short = 0.9 + Math.cos(variation * 7.3) * 0.1
    const noteFrequency = midiNote === undefined ? undefined : 440 * Math.pow(2, (midiNote - 69) / 12)
    const tone = (frequency: number, duration: number, type: OscillatorType, endFrequency?: number, detune = 0) => {
      const oscillator = context.createOscillator()
      const envelope = context.createGain()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(Math.max(1, frequency * pitch), time)
      oscillator.detune.setValueAtTime(detune + variation % 9, time)
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency * pitch), time + duration * short)
      envelope.gain.setValueAtTime(0.0001, time)
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + 0.006)
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration * short)
      oscillator.connect(envelope)
      envelope.connect(output)
      oscillator.onended = () => {
        oscillator.disconnect()
        envelope.disconnect()
      }
      oscillator.start(time)
      oscillator.stop(time + duration * short + 0.01)
    }

    const filteredTone = (frequency: number, duration: number, endFrequency: number) => {
      const oscillator = context.createOscillator()
      const filter = context.createBiquadFilter()
      const envelope = context.createGain()
      oscillator.type = 'sawtooth'
      oscillator.frequency.setValueAtTime(frequency * pitch, time)
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(2400 * pitch, time)
      filter.frequency.exponentialRampToValueAtTime(180 * pitch, time + duration * short)
      filter.Q.setValueAtTime(9, time)
      envelope.gain.setValueAtTime(0.0001, time)
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + 0.006)
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration * short)
      oscillator.connect(filter)
      filter.connect(envelope)
      envelope.connect(output)
      oscillator.onended = () => {
        oscillator.disconnect()
        filter.disconnect()
        envelope.disconnect()
      }
      oscillator.start(time)
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency * pitch, time + duration * short)
      oscillator.stop(time + duration * short + 0.01)
    }

    const fmTone = (frequency: number, duration: number) => {
      const carrier = context.createOscillator()
      const modulator = context.createOscillator()
      const modulationDepth = context.createGain()
      const envelope = context.createGain()
      carrier.type = 'sine'
      modulator.type = 'sine'
      carrier.frequency.setValueAtTime(frequency * pitch, time)
      modulator.frequency.setValueAtTime(frequency * 2.4 * pitch, time)
      modulationDepth.gain.setValueAtTime(frequency * 1.2, time)
      envelope.gain.setValueAtTime(0.0001, time)
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + 0.006)
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration * short)
      modulator.connect(modulationDepth)
      modulationDepth.connect(carrier.frequency)
      carrier.connect(envelope)
      envelope.connect(output)
      carrier.onended = () => {
        modulator.stop()
        carrier.disconnect()
        modulator.disconnect()
        modulationDepth.disconnect()
        envelope.disconnect()
      }
      carrier.start(time)
      modulator.start(time)
      carrier.stop(time + duration * short + 0.01)
      modulator.stop(time + duration * short + 0.01)
    }

    const noise = (duration: number, frequency: number, type: BiquadFilterType, q = 0.8, pink = false) => {
      const frameCount = Math.max(1, Math.ceil(context.sampleRate * duration * short))
      const buffer = context.createBuffer(1, frameCount, context.sampleRate)
      const samples = buffer.getChannelData(0)
      let b0 = 0
      let b1 = 0
      let b2 = 0
      let b3 = 0
      let b4 = 0
      let b5 = 0
      let b6 = 0
      for (let index = 0; index < frameCount; index++) {
        const white = Math.random() * 2 - 1
        if (pink) {
          b0 = 0.99886 * b0 + white * 0.0555179
          b1 = 0.99332 * b1 + white * 0.0750759
          b2 = 0.969 * b2 + white * 0.153852
          b3 = 0.8665 * b3 + white * 0.3104856
          b4 = 0.55 * b4 + white * 0.5329522
          b5 = -0.7616 * b5 - white * 0.016898
          samples[index] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
          b6 = white * 0.115926
        } else {
          samples[index] = white
        }
      }
      const source = context.createBufferSource()
      const filter = context.createBiquadFilter()
      const envelope = context.createGain()
      source.buffer = buffer
      filter.type = type
      filter.frequency.setValueAtTime(Math.max(80, frequency * pitch), time)
      filter.Q.setValueAtTime(q, time)
      envelope.gain.setValueAtTime(Math.max(0.0002, level), time)
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration * short)
      source.connect(filter)
      filter.connect(envelope)
      envelope.connect(output)
      source.onended = () => {
        source.disconnect()
        filter.disconnect()
        envelope.disconnect()
      }
      source.start(time)
      source.stop(time + duration * short + 0.01)
    }

    switch (voice) {
      case 'kick':
        tone(155, 0.42, 'sine', 38)
        tone(52, 0.16, 'triangle', 38, -7)
        break
      case 'snare':
      case 'clap':
        noise(voice === 'clap' ? 0.17 : 0.24, voice === 'clap' ? 1350 : 1850, 'bandpass', 0.9, voice === 'snare')
        tone(voice === 'clap' ? 240 : 185, 0.12, 'triangle', 95, 4)
        break
      case 'openHat':
        noise(0.32, 7800, 'highpass', 0.7)
        break
      case 'brush':
        noise(0.2, 2600, 'bandpass', 0.9, true)
        break
      case 'hat':
      case 'shaker':
      case 'vinyl':
        noise(voice === 'vinyl' ? 0.2 : 0.075, voice === 'vinyl' ? 4200 : 7800, 'highpass', 0.7)
        break
      case 'cymbal':
        noise(0.72, 6200, 'highpass', 0.45)
        for (const frequency of [4100, 5430, 6980]) tone(frequency, 0.48, 'square', frequency * 0.98, 3)
        break
      case 'bass':
      case 'sub':
      case 'reese':
      case 'wobble':
        tone(noteFrequency ?? (voice === 'sub' ? 58 : 92), 0.42, voice === 'reese' ? 'sawtooth' : 'triangle', noteFrequency ? noteFrequency * 0.82 : 44)
        tone(noteFrequency ? noteFrequency / 2 : 46, 0.42, voice === 'wobble' ? 'sawtooth' : 'sine', noteFrequency ? noteFrequency * 0.36 : 32, -5)
        break
      case 'chord':
      case 'organ':
      case 'pad':
      case 'strings': {
        const baseFreq = noteFrequency ?? 220
        for (const ratio of chordRatios) tone(baseFreq * ratio, voice === 'pad' ? 1.1 : 0.72, voice === 'strings' ? 'sawtooth' : 'triangle', undefined, ratio % 2 ? -4 : 4)
        break
      }
      case 'siren':
      case 'riser':
        tone(voice === 'siren' ? 440 : 70, voice === 'siren' ? 0.9 : 1.4, 'sawtooth', voice === 'siren' ? 880 : 1500)
        if (voice === 'riser') noise(1.4, 2400, 'bandpass', 0.4)
        break
      case 'horn':
      case 'brass':
        for (const ratio of [1, 1.26, 1.5]) tone((noteFrequency ?? 220) * ratio, 0.48, 'sawtooth', undefined, ratio * 3)
        break
      case 'vocal':
        { const baseFreq = noteFrequency ?? 185; tone(baseFreq, 0.34, 'sawtooth', baseFreq * 1.108) }
        noise(0.16, 1200, 'bandpass', 1.5)
        break
      case 'bleep':
      case 'laser':
        { const baseFreq = noteFrequency ?? (voice === 'laser' ? 1300 : 880); tone(baseFreq, 0.2, 'sine', voice === 'laser' ? 120 : baseFreq * 0.5) }
        break
      case 'bell':
        { const baseFreq = noteFrequency ?? 845; tone(baseFreq, 0.45, 'sine', undefined, 3)
        tone(baseFreq * 1.501, 0.32, 'sine', undefined, -5) }
        break
      case 'conga':
      case 'tom':
        { const baseFreq = noteFrequency ?? (voice === 'conga' ? 230 : 160); tone(baseFreq, 0.2, 'triangle', baseFreq * 0.326) }
        noise(0.06, 1100, 'bandpass', 1.2)
        break
      case 'pluck':
      case 'clav':
      case 'arp':
        { const baseFreq = noteFrequency ?? 330; tone(baseFreq, voice === 'arp' ? 0.25 : 0.34, 'triangle') }
        break
      case 'fm':
        fmTone(noteFrequency ?? 220, 0.34)
        break
      case 'acid':
        { const baseFreq = noteFrequency ?? 110; filteredTone(baseFreq, 0.34, baseFreq * 5.636) }
        break
      case 'scratch':
        { const baseFreq = noteFrequency ?? (voice === 'scratch' ? 720 : 440); tone(baseFreq, 0.32, 'sawtooth', baseFreq * 0.125) }
        noise(0.08, 1900, 'bandpass', 1.8)
        break
      case 'impact':
        tone(95, 0.7, 'sine', 22)
        noise(0.12, 900, 'lowpass', 0.6)
        break
    }
  }

  static previewPack(
    context: AudioContext,
    output: AudioNode,
    packName: string,
    mode: 'loops' | 'samples',
    bpm: number,
    startTime = context.currentTime,
  ): void {
    const pack = this.getPack(packName)
    if (mode === 'loops') {
      this.schedulePattern(context, output, bpm, pack.pattern, startTime, pack.name)
      return
    }
    const beat = 60 / Math.max(40, Math.min(240, bpm))
    pack.voices.forEach((voice, index) => {
      this.play(context, output, voice, startTime + index * beat * 0.5, 0.18, MATH_SOUND_PACKS.indexOf(pack) * 8 + index)
    })
  }

  static schedulePattern(
    context: BaseAudioContext,
    output: AudioNode,
    bpm: number,
    steps: readonly MathPatternStep[],
    startTime = context.currentTime,
    packName = 'Essentials',
  ): void {
    const safeBpm = Math.max(40, Math.min(240, Number.isFinite(bpm) ? bpm : 120))
    const beatSeconds = 60 / safeBpm
    const pack = this.getPack(packName)
    const packIndex = MATH_SOUND_PACKS.indexOf(pack)
    for (const step of steps) {
      const exactTime = startTime + Math.max(0, step.beat) * beatSeconds
      const quantizedTime = Math.round(exactTime * 1_000_000) / 1_000_000
      const voice = step.pad === undefined ? step.voice : pack.voices[step.pad % pack.voices.length]
      this.play(context, output, voice, quantizedTime, step.level ?? 0.22, packIndex * 8 + (step.pad ?? 0), step.note)
    }
  }

  static startPianoNote(
    context: BaseAudioContext,
    output: AudioNode,
    midi: number,
    preset: PianoPreset,
    cutoff: number,
    effect: number,
    velocity = 0.78,
    startTime = context.currentTime,
    outputGain = 1,
    q = 0.7,
    attack = 0.008,
    release = 0.12,
    detune = 0,
    drive = 0,
    decay = 0.35,
    sustainLevel = 1,
    glide = 0,
    glideFromMidi?: number,
    unison = 1,
  ): PianoNoteVoice {
    const time = Math.max(context.currentTime, startTime)
    const frequency = 440 * Math.pow(2, (midi - 69) / 12)
    const filter = context.createBiquadFilter()
    const envelope = context.createGain()
    const delay = context.createDelay(1)
    const feedback = context.createGain()
    const wet = context.createGain()
    const dry = context.createGain()
    const boundedCutoff = Math.max(80, Math.min(16000, cutoff))
    const boundedEffect = Math.max(0, Math.min(1, effect))
    const boundedVelocity = Math.max(0.05, Math.min(1, velocity))
    const peakGain = Math.max(0.0002, boundedVelocity * 0.16 * Math.max(0, Math.min(1, outputGain)))
    const boundedDecay = Math.max(0.02, Math.min(3, decay))
    const boundedSustainLevel = Math.max(0.0001, Math.min(1, sustainLevel))
    const hasSustainStage = sustainLevel < 0.999
    const oscillators: OscillatorNode[] = []
    const pitchedOscillators: Array<{ oscillator: OscillatorNode; frequency: number }> = []
    const modulationNodes: AudioNode[] = []
    let firstOscillatorType: OscillatorType | null = null
    const expressiveLfo = context.createOscillator()
    const expressiveDepth = context.createGain()
    expressiveLfo.frequency.setValueAtTime(5, time)
    expressiveDepth.gain.setValueAtTime(0, time)
    expressiveLfo.connect(expressiveDepth)
    expressiveLfo.start(time)
    oscillators.push(expressiveLfo)
    modulationNodes.push(expressiveLfo, expressiveDepth)

    filter.type = preset === 'acid303' ? 'lowpass' : 'lowpass'
    filter.frequency.setValueAtTime(boundedCutoff, time)
    filter.Q.setValueAtTime(q, time)
    envelope.gain.setValueAtTime(0.0001, time)
    envelope.gain.exponentialRampToValueAtTime(peakGain, time + attack)
    dry.gain.setValueAtTime(1 - boundedEffect * 0.45, time)
    wet.gain.setValueAtTime(boundedEffect * 0.38, time)
    delay.delayTime.setValueAtTime(preset === 'acid303' ? 0.16 : 0.22, time)
    feedback.gain.setValueAtTime(Math.min(0.28, boundedEffect * 0.28), time)
    envelope.connect(filter)
    filter.connect(dry)
    dry.connect(output)
    filter.connect(delay)
    delay.connect(wet)
    wet.connect(output)
    delay.connect(feedback)
    feedback.connect(delay)

    const addOscillator = (type: OscillatorType, ratio: number, gain: number, oscDetune = 0) => {
      if (firstOscillatorType === null) firstOscillatorType = type
      const oscillator = context.createOscillator()
      const partialGain = context.createGain()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency * ratio, time)
      oscillator.detune.setValueAtTime(oscDetune + detune, time)
      expressiveDepth.connect(oscillator.detune)
      partialGain.gain.setValueAtTime(gain, time)
      oscillator.connect(partialGain)
      partialGain.connect(envelope)
      oscillator.start(time)
      oscillators.push(oscillator)
      pitchedOscillators.push({ oscillator, frequency: frequency * ratio })
    }

    switch (preset) {
      case 'grand':
        for (let harmonic = 1; harmonic <= 6; harmonic++) {
          addOscillator('sine', harmonic, 1 / Math.pow(harmonic, 1.55), harmonic === 2 ? 1.5 : 0)
        }
        envelope.gain.setTargetAtTime(0.0001, time + 0.7, 0.85)
        break
      case 'rhodes':
        addOscillator('sine', 1, 0.8)
        addOscillator('sine', 2, 0.32, 2)
        addOscillator('sine', 3, 0.08, -2)
        break
      case 'acid303': {
        addOscillator('sawtooth', 1, 0.55)
        const lfo = context.createOscillator()
        const lfoDepth = context.createGain()
        lfo.type = 'sine'
        lfo.frequency.setValueAtTime(4.2, time)
        lfoDepth.gain.setValueAtTime(Math.min(600, boundedCutoff * 0.22), time)
        lfo.connect(lfoDepth)
        lfoDepth.connect(filter.frequency)
        lfo.start(time)
        oscillators.push(lfo)
        modulationNodes.push(lfoDepth)
        filter.frequency.setValueAtTime(Math.min(boundedCutoff, 420), time)
        filter.frequency.exponentialRampToValueAtTime(Math.max(100, boundedCutoff), time + 0.09)
        filter.frequency.exponentialRampToValueAtTime(Math.max(90, boundedCutoff * 0.38), time + 0.52)
        break
      }
      case 'supersaw':
        for (let voice = 0; voice < 7; voice++) {
          addOscillator('sawtooth', 1, 0.16, (voice - 3) * 8)
        }
        break
      case 'sub808':
        addOscillator('sine', 1, 0.9)
        addOscillator('triangle', 2, 0.12)
        break
      case 'organ':
        for (const [harmonic, gain] of [[1, 0.5], [2, 0.28], [3, 0.15], [4, 0.07]] as const) {
          addOscillator('sine', harmonic, gain)
        }
        break
      case 'strings':
        for (const voice of [-1, 0, 1]) addOscillator('sawtooth', 1, 0.22, voice * 7)
        envelope.gain.setTargetAtTime(0.0001, time + 1.4, 1.1)
        break
      case 'brass':
        addOscillator('sawtooth', 1, 0.42)
        addOscillator('square', 2, 0.16, 3)
        break
      case 'technoLead':
        for (const voice of [-1, 0, 1]) addOscillator('sawtooth', 1, 0.28, voice * 11)
        break
      case 'sax':
        for (let voice = -1; voice <= 1; voice++) addOscillator('sawtooth', 1, 0.34, voice * 6)
        addOscillator('sine', 2, 0.3)
        addOscillator('sine', 4, 0.12)
        for (const voice of [-1, 0, 1]) addOscillator('sine', 1, 0.16, voice * 14)
        break
      case 'flute':
        addOscillator('sine', 1, 0.85)
        addOscillator('sine', 2, 0.4)
        addOscillator('sine', 3, 0.14)
        addOscillator('sine', 4, 0.05)
        break
      case 'acousticGuitar':
        for (const voice of [-1, 0, 1]) addOscillator('triangle', 1, 0.4, voice * 3)
        addOscillator('sine', 2, 0.16)
        addOscillator('sine', 3, 0.08)
        break
      case 'electricGuitar':
        for (const voice of [-1, 0, 1]) addOscillator('sawtooth', 1, 0.5, voice * 4)
        for (const harmonic of [2, 3, 4]) addOscillator('square', harmonic, 0.22 / harmonic)
        break
      case 'accordion':
        for (const voice of [-1, 0, 1]) addOscillator('square', 1, 0.34, voice * 5)
        addOscillator('square', 2, 0.2)
        addOscillator('square', 3, 0.1)
        break
      case 'drumKit': {
        // Percussion hits for the drum kit: noise bursts at different freqs/durations
        const drums: Array<{ type: OscillatorType; freq: number; gain: number; dur: number }> = [
          { type: 'sine', freq: 150, gain: 0.5, dur: 0.3 },
          { type: 'sine', freq: 220, gain: 0.35, dur: 0.25 },
          { type: 'triangle', freq: 320, gain: 0.25, dur: 0.2 },
          { type: 'sine', freq: 420, gain: 0.2, dur: 0.15 },
          { type: 'square', freq: 530, gain: 0.15, dur: 0.12 },
          { type: 'sine', freq: 640, gain: 0.12, dur: 0.1 },
          { type: 'triangle', freq: 800, gain: 0.1, dur: 0.08 },
          { type: 'sine', freq: 950, gain: 0.08, dur: 0.06 },
        ]
        drums.forEach((drum) => {
          const osc = context.createOscillator()
          const g = context.createGain()
          osc.type = drum.type
          osc.frequency.setValueAtTime(drum.freq, time)
          g.gain.setValueAtTime(0.0001, time)
          g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain * drum.gain), time + Math.min(attack, 0.02))
          g.gain.exponentialRampToValueAtTime(0.0001, time + drum.dur)
          osc.connect(g)
          g.connect(output)
          osc.start(time)
          osc.stop(time + drum.dur + 0.01)
          oscillators.push(osc)
        })
        break
      }
    }

    // UNISON: stack extra di oscillatori detunati (larghezza da synth, 1-5 voci)
    const unisonVoices = Math.max(1, Math.min(5, Math.round(unison)))
    if (unisonVoices > 1 && preset !== 'drumKit') {
      const spread = 5 + unisonVoices * 2.5
      for (let extra = 1; extra < unisonVoices; extra++) {
        const step = Math.ceil(extra / 2)
        const sign = extra % 2 === 1 ? 1 : -1
        addOscillator(firstOscillatorType ?? 'sawtooth', 1, 0.16, sign * step * spread)
      }
    }

    // Stage DECAY/SUSTAIN: dopo l'attack il livello scende morbido verso il sustain (setTargetAtTime, mai salti bruschi)
    if (hasSustainStage) {
      envelope.gain.setTargetAtTime(Math.max(0.0001, peakGain * boundedSustainLevel), time + attack, boundedDecay / 3)
    }

    // GLIDE (portamento): rampa esponenziale continua dalla nota precedente, zero click
    if (glide > 0 && glideFromMidi !== undefined && glideFromMidi !== midi) {
      const glideSeconds = Math.max(0.02, Math.min(1.2, glide))
      const fromFrequency = 440 * Math.pow(2, (glideFromMidi - 69) / 12)
      for (const { oscillator, frequency: targetFrequency } of pitchedOscillators) {
        const partialRatio = targetFrequency / frequency
        oscillator.frequency.setValueAtTime(Math.max(1, fromFrequency * partialRatio), time)
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, targetFrequency), time + glideSeconds)
      }
    }

    // Drive / Distorsione via WaveShaperNode (soft-clipping tanh, percorso parallelo scalato)
    if (drive > 0) {
      try {
        const waveShaper = context.createWaveShaper()
        const driveAmount = Math.max(0, Math.min(1, drive))
        const curve = new Float32Array(1024)
        const norm = Math.tanh(1 + driveAmount * 5)
        for (let i = 0; i < curve.length; i++) {
          const v = (i / (curve.length - 1)) * 2 - 1
          curve[i] = Math.tanh(v * (1 + driveAmount * 5)) / norm
        }
        waveShaper.curve = curve
        const driveGain = context.createGain()
        driveGain.gain.setValueAtTime(0.25 + driveAmount * 0.5, time)
        envelope.connect(waveShaper)
        waveShaper.connect(driveGain)
        driveGain.connect(output)
        modulationNodes.push(waveShaper, driveGain)
      } catch {
        // fallback: nessuna WaveShaper disponibile; il segnale passa normale
      }
    }

    let released = false
    const scheduleVoiceStop = (stopAt: number) => {
      let remainingOscillators = oscillators.length
      const cleanup = () => {
        if (remainingOscillators === 0) {
          filter.disconnect()
          envelope.disconnect()
          delay.disconnect()
          feedback.disconnect()
          wet.disconnect()
          dry.disconnect()
          for (const node of modulationNodes) node.disconnect()
        }
      }
      for (const oscillator of oscillators) {
        oscillator.onended = () => {
          oscillator.disconnect()
          remainingOscillators--
          cleanup()
        }
        oscillator.stop(stopAt)
      }
    }
    return {
      setCutoff: (nextCutoff, when = context.currentTime) => {
        const safeCutoff = Math.max(80, Math.min(16000, nextCutoff))
        const changeAt = Math.max(context.currentTime, when)
        filter.frequency.setTargetAtTime(safeCutoff, changeAt, 0.015)
      },
      setResonance: (nextQ, when = context.currentTime) => {
        const safeQ = Math.max(0.01, Math.min(24, nextQ))
        const changeAt = Math.max(context.currentTime, when)
        filter.Q.setTargetAtTime(safeQ, changeAt, 0.015)
      },
      setExpressive: (pitchBend, modulation, when = context.currentTime) => {
        const changeAt = Math.max(context.currentTime, when)
        const bendRatio = Math.pow(2, Math.max(-2, Math.min(2, pitchBend)) / 12)
        for (const { oscillator, frequency: baseFrequency } of pitchedOscillators) {
          oscillator.frequency.setTargetAtTime(baseFrequency * bendRatio, changeAt, 0.008)
        }
        expressiveDepth.gain.setTargetAtTime(Math.max(0, Math.min(1, modulation)) * 18, changeAt, 0.02)
      },
      fadeOut: (fadeSeconds = 0.012) => {
        if (released) return
        released = true
        const fadeAt = Math.max(context.currentTime, context.currentTime)
        const fadeDuration = Math.max(0.004, Math.min(0.25, fadeSeconds))
        envelope.gain.cancelScheduledValues(fadeAt)
        envelope.gain.setValueAtTime(Math.max(0.0001, envelope.gain.value), fadeAt)
        envelope.gain.setTargetAtTime(0.0001, fadeAt, fadeDuration / 5)
        scheduleVoiceStop(fadeAt + fadeDuration + 0.02)
      },
      release: (releaseTime = context.currentTime) => {
        if (released) return
        released = true
        const releaseAt = Math.max(context.currentTime, releaseTime)
        const releaseDuration = preset === 'grand' ? 0.7 : preset === 'sub808' ? Math.max(0.24, Math.min(1.5, release)) : Math.max(0.03, Math.min(4, release))
        const attackProgress = Math.max(0, Math.min(1, (releaseAt - time) / Math.max(0.001, attack)))
        let releaseGain = 0.0001 * Math.pow(peakGain / 0.0001, attackProgress)
        if (preset === 'grand' && releaseAt > time + 0.7) {
          releaseGain = 0.0001 + (peakGain - 0.0001) * Math.exp(-(releaseAt - time - 0.7) / 0.85)
        }
        if (hasSustainStage && releaseAt > time + attack) {
          const sustainPeak = Math.max(0.0001, peakGain * boundedSustainLevel)
          const decayTau = Math.max(0.008, boundedDecay / 3)
          releaseGain = Math.min(releaseGain, sustainPeak + (peakGain - sustainPeak) * Math.exp(-(releaseAt - time - attack) / decayTau))
        }
        if (releaseAt <= context.currentTime + 0.002) {
          // Anti-click: il rilascio parte sempre dal livello realmente prodotto adesso (nessun salto di valore)
          const liveLevel = envelope.gain.value
          if (Number.isFinite(liveLevel) && liveLevel > 0.0001) {
            releaseGain = Math.min(peakGain, liveLevel)
          }
        }
        envelope.gain.cancelScheduledValues(releaseAt)
        envelope.gain.setValueAtTime(Math.max(0.0001, releaseGain), releaseAt)
        envelope.gain.exponentialRampToValueAtTime(0.0001, releaseAt + releaseDuration)
        scheduleVoiceStop(releaseAt + releaseDuration + 0.04)
      },
    }
  }

  static async renderPianoSequence(
    sequence: readonly PianoSequenceNote[],
    preset: PianoPreset,
    cutoff: number,
    effect: number,
  ): Promise<AudioBuffer> {
    if (!sequence.length) throw new Error('La melodia non contiene note da registrare.')
    const OfflineContext = window.OfflineAudioContext
    if (!OfflineContext) throw new Error('OfflineAudioContext non è supportato da questo browser.')
    const sequenceEnd = Math.max(...sequence.map((note) => note.start + note.duration))
    if (sequenceEnd > 59) throw new Error('La registrazione del piano può durare al massimo 60 secondi.')
    const duration = sequenceEnd + 1
    const sampleRate = 44100
    const context = new OfflineContext(2, Math.ceil(sampleRate * duration), sampleRate)
    for (const note of sequence) {
      const voice = this.startPianoNote(context, context.destination, note.midi, preset, cutoff, effect, note.velocity, note.start)
      voice.release(note.start + Math.max(0.04, note.duration))
    }
    return context.startRendering()
  }

  static async renderPadSample(packName: string, padIndex: number): Promise<AudioBuffer> {
    const pack = this.getPack(packName)
    if (!Number.isInteger(padIndex) || padIndex < 0 || padIndex >= pack.voices.length) {
      throw new RangeError('Sampler pad index must be between 0 and 7')
    }
    const OfflineContext = window.OfflineAudioContext
    if (!OfflineContext) throw new Error('OfflineAudioContext is not supported by this browser')
    const sampleRate = 44100
    const duration = pack.voices[padIndex] === 'riser' || pack.voices[padIndex] === 'siren' ? 1.6 : 1.2
    const context = new OfflineContext(2, Math.ceil(sampleRate * duration), sampleRate)
    this.play(context, context.destination, pack.voices[padIndex], 0, 0.22, MATH_SOUND_PACKS.indexOf(pack) * 8 + padIndex)
    return context.startRendering()
  }

  static async renderPackLoop(packName: string, bpm?: number): Promise<AudioBuffer> {
    const pack = this.getPack(packName)
    const safeBpm = Math.max(40, Math.min(240, Number.isFinite(bpm) ? bpm! : pack.bpm))
    const duration = 4 * 60 / safeBpm
    const OfflineContext = window.OfflineAudioContext
    if (!OfflineContext) throw new Error('OfflineAudioContext is not supported by this browser')
    const sampleRate = 44100
    const context = new OfflineContext(2, Math.ceil(sampleRate * duration), sampleRate)
    this.schedulePattern(context, context.destination, safeBpm, pack.pattern, 0, pack.name)
    return context.startRendering()
  }

  static encodeWav(buffer: AudioBuffer): Blob {
    const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels))
    const bytesPerSample = 2
    const dataLength = buffer.length * channelCount * bytesPerSample
    const encoded = new ArrayBuffer(44 + dataLength)
    const view = new DataView(encoded)
    const writeText = (offset: number, text: string) => {
      for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index))
    }
    writeText(0, 'RIFF')
    view.setUint32(4, 36 + dataLength, true)
    writeText(8, 'WAVE')
    writeText(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, channelCount, true)
    view.setUint32(24, buffer.sampleRate, true)
    view.setUint32(28, buffer.sampleRate * channelCount * bytesPerSample, true)
    view.setUint16(32, channelCount * bytesPerSample, true)
    view.setUint16(34, 16, true)
    writeText(36, 'data')
    view.setUint32(40, dataLength, true)

    const channels = Array.from({ length: channelCount }, (_, channel) => buffer.getChannelData(channel))
    let peak = 0
    for (const samples of channels) {
      for (let index = 0; index < buffer.length; index++) peak = Math.max(peak, Math.abs(samples[index]))
    }
    const gain = peak > 0.98 ? 0.98 / peak : 1
    let offset = 44
    for (let index = 0; index < buffer.length; index++) {
      for (let channel = 0; channel < channelCount; channel++) {
        const sample = Math.max(-1, Math.min(1, channels[channel][index] * gain))
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
        offset += bytesPerSample
      }
    }
    return new Blob([encoded], { type: 'audio/wav' })
  }
}
