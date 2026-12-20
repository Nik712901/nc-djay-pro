export interface MidiLyric {
  time: number
  text: string
  syllables: Array<{ time: number; text: string }>
}

interface MidiEvent {
  time: number
  type: 'noteOn' | 'noteOff' | 'program'
  channel: number
  note: number
  velocity: number
  program?: number
}

export interface ParsedMidi {
  duration: number
  lyrics: MidiLyric[]
  events: MidiEvent[]
}

function readVariableLength(bytes: Uint8Array, cursor: { value: number }): number {
  let value = 0
  for (let count = 0; count < 4; count++) {
    if (cursor.value >= bytes.length) throw new Error('MIDI file is truncated')
    const byte = bytes[cursor.value++]
    value = (value << 7) | (byte & 0x7f)
    if (!(byte & 0x80)) return value
  }
  throw new Error('Invalid MIDI variable-length value')
}

function decodeText(bytes: Uint8Array): string {
  let text = new TextDecoder('utf-8').decode(bytes)
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(bytes)
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
}

function groupMidiLyrics(events: Array<{ time: number; text: string }>): MidiLyric[] {
  const lines: MidiLyric[] = []
  let syllables: Array<{ time: number; text: string }> = []
  let previousTime: number | null = null
  const flush = () => {
    const text = syllables.map((syllable) => syllable.text).join('').trim()
    if (text) lines.push({ time: syllables[0].time, text, syllables })
    syllables = []
  }

  for (const event of events) {
    if (previousTime !== null && event.time - previousTime > 1.2) flush()
    previousTime = event.time
    const parts = event.text.split(/([/\\\r\n]+)/)
    for (const part of parts) {
      if (/^[\/\\\r\n]+$/.test(part)) {
        flush()
      } else if (part.trim()) {
        syllables.push({
          time: event.time,
          text: part.replace(/\s+/g, ' '),
        })
      } else if (part && syllables.length) {
        const previous = syllables[syllables.length - 1]
        previous.text = `${previous.text} `
      }
    }
  }
  flush()
  return lines
}

export function parseStandardMidi(buffer: ArrayBuffer): ParsedMidi {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const cursor = { value: 0 }
  const readText = (length: number) => {
    if (cursor.value + length > bytes.length) throw new Error('MIDI file is truncated')
    const text = String.fromCharCode(...bytes.subarray(cursor.value, cursor.value + length))
    cursor.value += length
    return text
  }
  const readUint32 = () => {
    if (cursor.value + 4 > bytes.length) throw new Error('MIDI file is truncated')
    const value = view.getUint32(cursor.value)
    cursor.value += 4
    return value
  }
  const readUint16 = () => {
    if (cursor.value + 2 > bytes.length) throw new Error('MIDI file is truncated')
    const value = view.getUint16(cursor.value)
    cursor.value += 2
    return value
  }

  if (readText(4) !== 'MThd') throw new Error('File is not a Standard MIDI File')
  const headerLength = readUint32()
  if (headerLength < 6 || cursor.value + headerLength > bytes.length) throw new Error('Invalid MIDI header')
  const format = readUint16()
  const trackCount = readUint16()
  const division = readUint16()
  cursor.value += headerLength - 6
  if (format > 2 || !trackCount) throw new Error('Unsupported MIDI format')
  if (division & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported')
  if (division === 0) throw new Error('MIDI ticks per beat cannot be zero')

  const rawEvents: Array<{ tick: number; track: number; order: number; kind: 'tempo' | 'lyric' | 'midi'; value: number | string | MidiEvent }> = []
  let order = 0
  for (let track = 0; track < trackCount; track++) {
    if (readText(4) !== 'MTrk') throw new Error('Invalid MIDI track')
    const trackLength = readUint32()
    const trackEnd = cursor.value + trackLength
    if (trackEnd > bytes.length) throw new Error('MIDI track is truncated')
    let tick = 0
    let runningStatus = 0
    while (cursor.value < trackEnd) {
      tick += readVariableLength(bytes, cursor)
      if (cursor.value >= trackEnd) throw new Error('Invalid MIDI event')
      let status = bytes[cursor.value]
      if (status & 0x80) {
        cursor.value++
        if (status < 0xf0) runningStatus = status
      } else {
        if (!runningStatus) throw new Error('Invalid MIDI running status')
        status = runningStatus
      }

      if (status === 0xff) {
        if (cursor.value >= trackEnd) throw new Error('Invalid MIDI meta event')
        const type = bytes[cursor.value++]
        const length = readVariableLength(bytes, cursor)
        const end = cursor.value + length
        if (end > trackEnd) throw new Error('MIDI meta event is truncated')
        if (type === 0x51 && length === 3) {
          rawEvents.push({ tick, track, order: order++, kind: 'tempo', value: (bytes[cursor.value] << 16) | (bytes[cursor.value + 1] << 8) | bytes[cursor.value + 2] })
        } else if (type === 0x01 || type === 0x05) {
          const text = decodeText(bytes.subarray(cursor.value, end))
          if (text) rawEvents.push({ tick, track, order: order++, kind: 'lyric', value: text })
        }
        cursor.value = end
        if (type === 0x2f) break
      } else if (status === 0xf0 || status === 0xf7) {
        const length = readVariableLength(bytes, cursor)
        cursor.value += length
        if (cursor.value > trackEnd) throw new Error('MIDI sysex event is truncated')
      } else {
        const command = status & 0xf0
        const channel = status & 0x0f
        const first = bytes[cursor.value++]
        const second = command === 0xc0 || command === 0xd0 ? 0 : bytes[cursor.value++]
        if (command === 0xc0) {
          rawEvents.push({ tick, track, order: order++, kind: 'midi', value: { time: 0, type: 'program', channel, note: 0, velocity: 0, program: first } })
        } else if (command === 0x90 && second > 0) {
          rawEvents.push({ tick, track, order: order++, kind: 'midi', value: { time: 0, type: 'noteOn', channel, note: first, velocity: second } })
        } else if (command === 0x80 || command === 0x90) {
          rawEvents.push({ tick, track, order: order++, kind: 'midi', value: { time: 0, type: 'noteOff', channel, note: first, velocity: second } })
        }
      }
    }
    cursor.value = trackEnd
  }

  rawEvents.sort((a, b) => a.tick - b.tick || a.track - b.track || a.order - b.order)
  const tempoEvents = rawEvents.filter((event) => event.kind === 'tempo')
  let tempo = 500000
  let previousTick = 0
  let seconds = 0
  let tempoIndex = 0
  const timeAtTick = (targetTick: number) => {
    while (tempoIndex < tempoEvents.length && tempoEvents[tempoIndex].tick <= targetTick) {
      const event = tempoEvents[tempoIndex]
      seconds += ((event.tick - previousTick) * tempo) / (division * 1_000_000)
      previousTick = event.tick
      tempo = Number(event.value)
      tempoIndex++
    }
    return seconds + ((targetTick - previousTick) * tempo) / (division * 1_000_000)
  }

  const ticks = new Set(rawEvents.map((event) => event.tick))
  const times = new Map<number, number>()
  for (const tick of ticks) times.set(tick, timeAtTick(tick))
  const rawLyrics: Array<{ time: number; text: string }> = []
  const events: MidiEvent[] = []
  let duration = 0
  for (const event of rawEvents) {
    const time = times.get(event.tick) ?? 0
    duration = Math.max(duration, time)
    if (event.kind === 'lyric') rawLyrics.push({ time, text: String(event.value) })
    else if (event.kind === 'midi') events.push({ ...(event.value as MidiEvent), time })
  }
  return { duration, lyrics: groupMidiLyrics(rawLyrics), events }
}

export class MidiKaraokePlayer {
  private readonly parsed: ParsedMidi
  private context: AudioContext | null = null
  private output: GainNode | null = null
  private timer: number | null = null
  private eventIndex = 0
  private startedAt = 0
  private offset = 0
  private playing = false
  private keyShift = 0
  private melodyMuted = false
  private programs = new Uint8Array(16)
  private voices = new Map<string, { oscillator: OscillatorNode; gain: GainNode }>()

  constructor(parsed: ParsedMidi) {
    this.parsed = parsed
  }

  get duration(): number {
    return this.parsed.duration
  }

  get currentTime(): number {
    return this.playing && this.context ? Math.min(this.duration, this.offset + this.context.currentTime - this.startedAt) : this.offset
  }

  get isPlaying(): boolean {
    return this.playing
  }

  setKeyShift(semitones: number): void {
    this.keyShift = Math.max(-6, Math.min(6, Math.round(semitones)))
  }

  setMelodyMuted(muted: boolean): void {
    this.melodyMuted = muted
    if (!muted || !this.context) return
    const now = this.context.currentTime
    for (const [id, voice] of this.voices) {
      const channel = Number(id.split(':', 1)[0])
      const program = this.programs[channel]
      if (channel === 0 || (program >= 80 && program <= 87)) this.releaseVoice(id, voice, now)
    }
  }

  async play(): Promise<void> {
    if (this.playing) return
    if (!this.context) {
      this.context = new AudioContext()
      this.output = this.context.createGain()
      this.output.gain.value = 0.22
      this.output.connect(this.context.destination)
    }
    await this.context.resume()
    if (this.offset >= this.duration) this.seek(0)
    this.playing = true
    this.startedAt = this.context.currentTime
    this.timer = window.setInterval(() => this.scheduleAhead(), 25)
    this.scheduleAhead()
  }

  pause(): void {
    if (!this.playing) return
    this.offset = this.currentTime
    this.playing = false
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.stopVoices()
  }

  stop(): void {
    this.pause()
    this.offset = 0
    this.eventIndex = 0
    this.programs.fill(0)
  }

  async seek(time: number): Promise<void> {
    const wasPlaying = this.playing
    if (wasPlaying) this.pause()
    this.offset = Math.max(0, Math.min(this.duration, time))
    this.programs.fill(0)
    this.eventIndex = 0
    while (this.eventIndex < this.parsed.events.length && this.parsed.events[this.eventIndex].time < this.offset) {
      const event = this.parsed.events[this.eventIndex++]
      if (event.type === 'program' && event.program !== undefined) this.programs[event.channel] = event.program
    }
    if (wasPlaying) await this.play()
  }

  dispose(): void {
    this.stop()
    this.output?.disconnect()
    if (this.context) void this.context.close()
    this.output = null
    this.context = null
  }

  private scheduleAhead(): void {
    if (!this.playing || !this.context || !this.output) return
    const now = this.currentTime
    const horizon = now + 0.08
    while (this.eventIndex < this.parsed.events.length && this.parsed.events[this.eventIndex].time <= horizon) {
      const event = this.parsed.events[this.eventIndex++]
      const when = this.context.currentTime + Math.max(0, event.time - now)
      this.applyEvent(event, when)
    }
    if (now >= this.duration) {
      this.offset = this.duration
      this.pause()
    }
  }

  private applyEvent(event: MidiEvent, when: number): void {
    if (!this.context || !this.output) return
    if (event.type === 'program') {
      if (event.program !== undefined) this.programs[event.channel] = event.program
      return
    }
    const id = `${event.channel}:${event.note}`
    if (event.type === 'noteOff') {
      const voice = this.voices.get(id)
      if (voice) this.releaseVoice(id, voice, when)
      return
    }
    if (this.melodyMuted && (event.channel === 0 || (this.programs[event.channel] >= 80 && this.programs[event.channel] <= 87))) return
    const previousVoice = this.voices.get(id)
    if (previousVoice) this.releaseVoice(id, previousVoice, when)
    if (this.voices.size >= 96) {
      const oldest = this.voices.entries().next().value as [string, { oscillator: OscillatorNode; gain: GainNode }] | undefined
      if (oldest) this.releaseVoice(oldest[0], oldest[1], when)
    }

    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    const shiftedNote = Math.max(0, Math.min(127, event.note + (event.channel === 9 ? 0 : this.keyShift)))
    const frequency = 440 * Math.pow(2, (shiftedNote - 69) / 12)
    const program = this.programs[event.channel]
    oscillator.type = program < 8 ? 'triangle'
      : program >= 32 && program < 40 ? 'sawtooth'
        : program >= 48 && program < 56 ? 'sawtooth'
          : program >= 80 && program < 88 ? 'square'
            : program >= 88 && program < 104 ? 'sine'
              : 'triangle'
    let drumDecay = 0
    if (event.channel === 9) {
      if (event.note === 35 || event.note === 36) {
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(140, when)
        oscillator.frequency.exponentialRampToValueAtTime(42, when + 0.14)
        drumDecay = 0.16
      } else if (event.note === 42 || event.note === 44 || event.note === 46) {
        oscillator.type = 'square'
        oscillator.frequency.setValueAtTime(7200, when)
        drumDecay = 0.055
      } else {
        oscillator.type = 'sawtooth'
        oscillator.frequency.setValueAtTime(190, when)
        drumDecay = 0.12
      }
    } else {
      oscillator.frequency.setValueAtTime(frequency, when)
    }
    gain.gain.setValueAtTime(0.0001, when)
    const attack = event.channel === 9 ? 0.003 : program >= 88 && program < 104 ? 0.18 : 0.012
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, (event.velocity / 127) * 0.12), when + attack)
    gain.connect(this.output)
    oscillator.connect(gain)
    oscillator.start(when)
    if (event.channel === 9) {
      gain.gain.exponentialRampToValueAtTime(0.0001, when + drumDecay)
      oscillator.stop(when + drumDecay + 0.02)
      oscillator.onended = () => {
        oscillator.disconnect()
        gain.disconnect()
      }
    } else {
      this.voices.set(id, { oscillator, gain })
    }
  }

  private releaseVoice(id: string, voice: { oscillator: OscillatorNode; gain: GainNode }, when: number): void {
    if (!this.context) return
    voice.gain.gain.cancelScheduledValues(when)
    voice.gain.gain.setTargetAtTime(0.0001, when, 0.035)
    voice.oscillator.stop(when + 0.16)
    voice.oscillator.onended = () => {
      voice.oscillator.disconnect()
      voice.gain.disconnect()
    }
    this.voices.delete(id)
  }

  private stopVoices(): void {
    const now = this.context?.currentTime ?? 0
    for (const [id, voice] of this.voices) this.releaseVoice(id, voice, now)
  }
}
