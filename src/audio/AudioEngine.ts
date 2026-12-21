/**
 * AudioEngine.ts - Core Web Audio API engine for NC Djay Pro
 * Uses <audio> element + MediaElementAudioSourceNode for instant loading without crashes.
 * Features: Four decks, EQ 3 bands, Filter, Crossfader, VU meters, FX (Echo/Reverb/Flanger/Stem),
 * Auto-Loop, Sync, and Master Recorder with download.
 */

import { MathSoundLab, MATH_SOUND_PACKS } from './MathSoundLab'
import type { MathPatternStep } from './MathSoundLab'

// ============ TYPES & INTERFACES ============

export type DeckId = 'A' | 'B' | 'C' | 'D'
export type CrossfaderCurve = 'constant-power' | 'linear' | 'cut'
export type SamplerPad =
  | 'Air Horn'
  | 'Uhh'
  | 'Echo Bleep'
  | 'Chord 1'
  | 'Drum Hat'
  | 'Cymbal'
  | 'Drum Kick'
  | 'Drum Snare'
export const SAMPLER_PADS: readonly SamplerPad[] = [
  'Air Horn', 'Uhh', 'Echo Bleep', 'Chord 1',
  'Drum Hat', 'Cymbal', 'Drum Kick', 'Drum Snare',
]

export interface TrackInfo {
  name: string
  duration: number
  bpm: number
  key: string | null
  file: File
  waveformData?: WaveformData
}

export interface TrackAnalysis {
  bpm: number | null
  key: string | null
}

export interface WaveformData {
  channelA: Float32Array
  channelB: Float32Array
  length: number
  duration: number
}

export type FXType = 'ECHO' | 'REVERB' | 'FLANGER' | 'STEM'

interface FXState {
  enabled: boolean
  dryWet: number
}

interface DeckEQState {
  low: number
  mid: number
  high: number
}

interface DeckFilterState {
  lpf: number
  hpf: number
}

interface DeckState {
  isPlaying: boolean
  hasBuffer: boolean
  pitch: number
  cue: number
  duration: number
  playhead: number
  loop: boolean
  sync: boolean
  gain: number
  volume: number
  eq: DeckEQState
  filter: DeckFilterState
  bpm: number
  originalBpm: number
  keyLock: boolean
  slip: boolean
  hotCues: Array<number | null>
}

interface MasterState {
  volume: number
  crossfader: number
}

export interface EngineState {
  deckA: DeckState
  deckB: DeckState
  deckC: DeckState
  deckD: DeckState
  master: MasterState
}

type StateChangeListener = (state: EngineState) => void
type LoopClockAnchor = { mediaTime: number; contextTime: number }
interface ScratchSession {
  position: number
  ready: Promise<void>
  readyResolver: (() => void) | null
  holdResolver: (() => void) | null
  endResolver: (() => void) | null
  wasPlaying: boolean
  ending: boolean
}

const scratchWorkletSource = `
class VinylScratchProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.capacity = sampleRate * 6
    this.left = new Float32Array(this.capacity)
    this.right = new Float32Array(this.capacity)
    this.writeFrame = 0
    this.readFrame = 0
    this.baseReadFrame = 0
    this.basePosition = 0
    this.playbackRate = 1
    this.targetVelocity = 0
    this.smoothedVelocity = 0
    this.leftFilter = 0
    this.rightFilter = 0
    this.scratchMix = 0
    this.stopping = false
    this.scratchActive = false
    this.reportFrames = 0
    this.port.onmessage = ({ data }) => {
      if (data.type === 'start') {
        this.basePosition = data.position
        this.playbackRate = data.playbackRate
        this.readFrame = Math.max(0, this.writeFrame - 2)
        this.baseReadFrame = this.readFrame
        this.targetVelocity = 0
        this.smoothedVelocity = 0
        this.scratchMix = 0
        this.stopping = false
        this.scratchActive = true
        this.port.postMessage({ type: 'started' })
      } else if (data.type === 'velocity') {
        this.targetVelocity = Math.max(-3.5, Math.min(3.5, data.velocity))
      } else if (data.type === 'hold') {
        this.targetVelocity = 0
        this.smoothedVelocity = 0
        this.port.postMessage({ type: 'held', position: this.getPosition() })
      } else if (data.type === 'stop') {
        this.targetVelocity = 0
        this.stopping = true
      } else if (data.type === 'cancel') {
        this.scratchActive = false
        this.stopping = false
        this.scratchMix = 0
      }
    }
  }

  getPosition() {
    return this.basePosition + (this.readFrame - this.baseReadFrame) / sampleRate * this.playbackRate
  }

  process(inputs, outputs) {
    const output = outputs[0]
    if (!output || output.length === 0) return true
    const leftOutput = output[0]
    const rightOutput = output[1] || leftOutput
    const input = inputs[0]
    const leftInput = input && input[0]
    const rightInput = input && (input[1] || input[0])

    for (let frame = 0; frame < leftOutput.length; frame++) {
      const inputLeft = leftInput ? leftInput[frame] : 0
      const inputRight = rightInput ? rightInput[frame] : inputLeft
      const writeIndex = this.writeFrame % this.capacity
      this.left[writeIndex] = inputLeft
      this.right[writeIndex] = inputRight
      this.writeFrame++

      let scratchLeft = inputLeft
      let scratchRight = inputRight
      if (this.scratchActive) {
        const oldestFrame = Math.max(0, this.writeFrame - this.capacity)
        const newestFrame = this.writeFrame - 1
        this.readFrame = Math.max(oldestFrame, Math.min(newestFrame - 1, this.readFrame))
        const index = Math.floor(this.readFrame)
        const nextIndex = index + 1
        const fraction = this.readFrame - index
        const currentIndex = index % this.capacity
        const followingIndex = nextIndex % this.capacity
        scratchLeft = this.left[currentIndex] + fraction * (this.left[followingIndex] - this.left[currentIndex])
        scratchRight = this.right[currentIndex] + fraction * (this.right[followingIndex] - this.right[currentIndex])

        this.smoothedVelocity += (this.targetVelocity - this.smoothedVelocity) * 0.005
        this.readFrame += this.smoothedVelocity
        if (Math.abs(this.smoothedVelocity) < 0.4) {
          const cutoff = 700 + Math.abs(this.smoothedVelocity) * 4200
          const coefficient = 1 - Math.exp(-2 * Math.PI * cutoff / sampleRate)
          this.leftFilter += coefficient * (scratchLeft - this.leftFilter)
          this.rightFilter += coefficient * (scratchRight - this.rightFilter)
          scratchLeft = this.leftFilter
          scratchRight = this.rightFilter
        } else {
          this.leftFilter = scratchLeft
          this.rightFilter = scratchRight
        }

        if (this.stopping) {
          this.scratchMix = Math.max(0, this.scratchMix - 1 / 256)
          if (this.scratchMix === 0) {
            this.scratchActive = false
            this.stopping = false
            this.port.postMessage({ type: 'ended', position: this.getPosition() })
          }
        } else {
          this.scratchMix = Math.min(1, this.scratchMix + 1 / 256)
        }
      }

      leftOutput[frame] = inputLeft + this.scratchMix * (scratchLeft - inputLeft)
      rightOutput[frame] = inputRight + this.scratchMix * (scratchRight - inputRight)
    }

    this.reportFrames += leftOutput.length
    if (this.scratchActive && this.reportFrames >= 2048) {
      this.reportFrames = 0
      this.port.postMessage({ type: 'position', position: this.getPosition() })
    }
    return true
  }
}

registerProcessor('vinyl-scratch-processor', VinylScratchProcessor)
`

const trackAnalysisCache = new WeakMap<File, Promise<TrackAnalysis>>()
const MAX_ANALYZE_BYTES = 10 * 1024 * 1024
const IS_MOBILE_OR_ANDROID = /android|mobile|iphone|ipad|ipod|iemobile/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '')

async function analyzeAudioFile(file: File): Promise<TrackAnalysis> {
  if (file.size > MAX_ANALYZE_BYTES || IS_MOBILE_OR_ANDROID) {
    return { bpm: null, key: null }
  }
  const OfflineContext = window.OfflineAudioContext
  if (!OfflineContext) throw new Error('OfflineAudioContext is not supported by this browser')
  const decoder = new OfflineContext(1, 1, 11025)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const sampleCount = Math.min(buffer.length, Math.floor(buffer.sampleRate * 30))
  const left = buffer.getChannelData(0)
  const samples = new Float32Array(sampleCount)
  if (buffer.numberOfChannels > 1) {
    const right = buffer.getChannelData(1)
    for (let index = 0; index < sampleCount; index++) samples[index] = (left[index] + right[index]) * 0.5
  } else {
    samples.set(left.subarray(0, sampleCount))
  }
  const worker = new Worker(new URL('./AudioAnalysisWorker.ts', import.meta.url), { type: 'module' })
  return new Promise<TrackAnalysis>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<TrackAnalysis>) => {
      worker.terminate()
      resolve(event.data)
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || `Audio analysis failed for ${file.name}`))
    }
    worker.postMessage({ samples, sampleRate: buffer.sampleRate }, [samples.buffer])
  })
}

const getEmptyDeckState = (): DeckState => ({
  isPlaying: false,
  hasBuffer: false,
  pitch: 1,
  cue: 0,
  duration: 0,
  playhead: 0,
  loop: false,
  sync: false,
  gain: 1,
  volume: 1,
  eq: { low: 0, mid: 0, high: 0 },
  filter: { lpf: 22000, hpf: 20 },
  bpm: 120,
  originalBpm: 120,
  keyLock: false,
  slip: false,
  hotCues: Array.from({ length: 8 }, () => null),
})

const defaultFX: Record<FXType, FXState> = {
  ECHO: { enabled: false, dryWet: 0.3 },
  REVERB: { enabled: false, dryWet: 0.3 },
  FLANGER: { enabled: false, dryWet: 0.3 },
  STEM: { enabled: false, dryWet: 0.5 },
}

// ============ AUDIO ENGINE CLASS ============

class AudioEngine {
  private audioCtx: AudioContext | null = null
  private audioInitialization: Promise<void> | null = null
  private listeners: Set<StateChangeListener> = new Set()

  // HTML audio elements (one per deck) - instant playback source
  private audioEls: Record<DeckId, HTMLAudioElement> = {
    A: new Audio(),
    B: new Audio(),
    C: new Audio(),
    D: new Audio(),
  }
  private videoEls: Record<DeckId, HTMLVideoElement | null> = { A: null, B: null, C: null, D: null }
  private videoSourceNodes = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>()
  private loadedFiles: Record<DeckId, File | null> = { A: null, B: null, C: null, D: null }
  private scratchSessions: Record<DeckId, ScratchSession | null> = { A: null, B: null, C: null, D: null }
  private scratchVelocities: Record<DeckId, number> = { A: 0, B: 0, C: 0, D: 0 }
  private scratchWorkletModule: Promise<void> | null = null
  private audioUrls: Record<DeckId, string | null> = { A: null, B: null, C: null, D: null }
  private loopRanges: Record<DeckId, { start: number; end: number } | null> = { A: null, B: null, C: null, D: null }
  private loopTimers: Record<DeckId, number | null> = { A: null, B: null, C: null, D: null }
  private loopClockAnchors: Record<DeckId, LoopClockAnchor | null> = { A: null, B: null, C: null, D: null }
  private slipAnchors: Record<DeckId, LoopClockAnchor | null> = { A: null, B: null, C: null, D: null }

  // Web Audio API nodes
  private sources: Record<DeckId, MediaElementAudioSourceNode | null> = { A: null, B: null, C: null, D: null }
  private audioSources: Record<DeckId, MediaElementAudioSourceNode | null> = { A: null, B: null, C: null, D: null }
  private scratchNodes: Record<DeckId, AudioWorkletNode | null> = { A: null, B: null, C: null, D: null }
  private inputGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private deckGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private cueGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private eqLows: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private eqMids: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private eqHighs: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private filters: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private highpassFilters: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private vocalSplitters: Record<DeckId, ChannelSplitterNode | null> = { A: null, B: null, C: null, D: null }
  private vocalMergers: Record<DeckId, ChannelMergerNode | null> = { A: null, B: null, C: null, D: null }
  private vocalLeftGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private vocalRightGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private vocalDryGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private vocalWetGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private vocalReduction: Record<DeckId, boolean> = { A: false, B: false, C: false, D: false }
  private keyShift: Record<DeckId, number> = { A: 0, B: 0, C: 0, D: 0 }

  // FX nodes per deck
  private echoDelays: Record<DeckId, DelayNode | null> = { A: null, B: null, C: null, D: null }
  private echoFeedbackGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private echoMixGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private reverbDelays: Record<DeckId, DelayNode | null> = { A: null, B: null, C: null, D: null }
  private reverbFeedbackGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private reverbMixGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private flangerFilters: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private flangerMixGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private stemFilters: Record<DeckId, BiquadFilterNode | null> = { A: null, B: null, C: null, D: null }
  private stemMixGains: Record<DeckId, GainNode | null> = { A: null, B: null, C: null, D: null }
  private fxGraphConnected: Record<DeckId, Record<FXType, boolean>> = {
    A: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    B: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    C: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
    D: { ECHO: false, REVERB: false, FLANGER: false, STEM: false },
  }

  // Master section
  public masterGain: GainNode | null = null
  private talkoverGain: GainNode | null = null
  private masterCompressor: DynamicsCompressorNode | null = null
  // Headroom e protezione del bus master DJ (A/B/C/D + sampler/arranger)
  private masterPreGain: GainNode | null = null
  private subsonicFilter: BiquadFilterNode | null = null
  private masterLimiter: DynamicsCompressorNode | null = null
  // Bus dedicato all'Arranger: auto-gain polifonico + PA Safe Limiter -0.8 dBFS
  private arrangerBus: GainNode | null = null
  private arrangerPreGain: GainNode | null = null
  private arrangerSafeLimiter: DynamicsCompressorNode | null = null
  private arrangerCeiling: GainNode | null = null
  // Catena di protezione anti-crack/anti-clipping verso le casse (sempre prima di destination)
  private protectionHighpass: BiquadFilterNode | null = null
  private protectionLimiter: DynamicsCompressorNode | null = null
  private protectionSoftClipper: WaveShaperNode | null = null
  private protectionCeiling: GainNode | null = null
  private masterDestination: MediaStreamAudioDestinationNode | null = null
  // Master PA EQ a 3 bande (LOW/MID/HIGH) inserito tra talkover e master compressor.
  private paEqLow: BiquadFilterNode | null = null
  private paEqMid: BiquadFilterNode | null = null
  private paEqHigh: BiquadFilterNode | null = null
  private paEqSettings = { low: 0, mid: 0, high: 0 }
  private protectedProbeAnalysers = new Set<AnalyserNode>()
  private deckAnalysers: Record<DeckId, AnalyserNode | null> = { A: null, B: null, C: null, D: null }
  private crossfaderGainA: GainNode | null = null
  private crossfaderGainB: GainNode | null = null
  private splitMerger: ChannelMergerNode | null = null
  private splitOutput = false
  private splitRoutingInitialized = false
  private cueMonitor: Record<DeckId, boolean> = { A: false, B: false, C: false, D: false }
  private crossfaderCurve: CrossfaderCurve = 'constant-power'
  private micStream: MediaStream | null = null
  private micSource: MediaStreamAudioSourceNode | null = null
  private micGain: GainNode | null = null
  private micDryGain: GainNode | null = null
  private micWetGain: GainNode | null = null
  private micConvolver: ConvolverNode | null = null
  private micAnalyser: AnalyserNode | null = null
  private micMonitorTimer: number | null = null
  private micVolume = 0.8
  private micReverb = 0
  private talkoverEnabled = false
  private voiceActive = false

  // Engine state
  private state: EngineState = {
    deckA: getEmptyDeckState(),
    deckB: getEmptyDeckState(),
    deckC: getEmptyDeckState(),
    deckD: getEmptyDeckState(),
    master: { volume: 1, crossfader: 0.5 },
  }

  // Lightweight waveform data; long tracks are not decoded into memory.
  private waveformDataStore: Record<DeckId, WaveformData | null> = { A: null, B: null, C: null, D: null }

  // FX state
  private fxState: Record<DeckId, Record<FXType, FXState>> = {
    A: { ...defaultFX },
    B: { ...defaultFX },
    C: { ...defaultFX },
    D: { ...defaultFX },
  }

  // Loop length in beats per deck
  private loopLengths: Record<DeckId, number> = { A: 1, B: 1, C: 1, D: 1 }
  private samplerBuffers: Array<AudioBuffer | null> = Array.from({ length: 8 }, () => null)
  private samplerPack = 'Essentials'
  private samplerLoopTimer: number | null = null
  private samplerLoopSteps: readonly MathPatternStep[] = []
  private arrangerPartLevels = [1, 1, 1, 1, 1, 1, 1, 1]
  private samplerLoopNextTime = 0

  // Recorder
  private mediaRecorder: MediaRecorder | null = null
  private recordedChunks: Blob[] = []

  // ============ INITIALIZATION ============

  async resume(): Promise<void> {
    if (this.audioInitialization) {
      await this.audioInitialization
      await this.audioCtx?.resume()
      this.notify()
      return
    }

    if (this.audioCtx) {
      await this.audioCtx.resume()
      this.notify()
      return
    }

    const initialization = (async () => {
      const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) {
        throw new Error('Web Audio API not supported in this browser')
      }
      this.audioCtx = new Ctx({ latencyHint: 'playback', sampleRate: 44100 })
      await this.ensureScratchWorklet(this.audioCtx)
      this.initNodes()
      await this.audioCtx.resume()
    })()
    this.audioInitialization = initialization
    try {
      await initialization
    } catch (err) {
      console.error('Failed to initialise AudioContext', err)
      throw err
    } finally {
      if (this.audioInitialization === initialization) this.audioInitialization = null
    }
  }

  get audioContextState(): string {
    return this.audioCtx ? this.audioCtx.state : 'closed'
  }

  async getSharedAudioContext(): Promise<AudioContext> {
    await this.resume()
    if (!this.audioCtx) throw new Error('Audio engine is not ready')
    return this.audioCtx
  }

  /** Master PA EQ a 3 bande (LOW/MID/HIGH in dB, range -12..+12). */
  setPaEq(eq: { low?: number; mid?: number; high?: number }): void {
    const clampDb = (value: number | undefined, fallback: number) => (
      value === undefined || !Number.isFinite(value) ? fallback : Math.max(-12, Math.min(12, value))
    )
    this.paEqSettings = {
      low: clampDb(eq.low, this.paEqSettings.low),
      mid: clampDb(eq.mid, this.paEqSettings.mid),
      high: clampDb(eq.high, this.paEqSettings.high),
    }
    const context = this.audioCtx
    const now = context?.currentTime ?? 0
    const apply = (filter: BiquadFilterNode | null, value: number) => {
      if (!filter) return
      if (context) filter.gain.setTargetAtTime(value, now, 0.02)
      else filter.gain.value = value
    }
    apply(this.paEqLow, this.paEqSettings.low)
    apply(this.paEqMid, this.paEqSettings.mid)
    apply(this.paEqHigh, this.paEqSettings.high)
  }

  /** Analyser sulla vera uscita protetta (dopo il tetto -1.5 dBFS) per il LED PA SAFE LIMITER. */
  createProtectedOutputAnalyser(): AnalyserNode | null {
    const context = this.audioCtx
    const output = this.protectionCeiling
    if (!context || !output) return null
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.2
    output.connect(analyser)
    this.protectedProbeAnalysers.add(analyser)
    return analyser
  }

  releaseProtectedOutputAnalyser(analyser: AnalyserNode | null): void {
    if (!analyser) return
    this.protectedProbeAnalysers.delete(analyser)
    try {
      this.protectionCeiling?.disconnect(analyser)
    } catch {
      // già scollegato
    }
    try {
      analyser.disconnect()
    } catch {
      // già scollegato
    }
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    await this.resume()
    const context = this.audioCtx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null
    if (!context?.setSinkId) {
      throw new Error('La selezione dell’uscita audio non è supportata da questo browser. Prova Chrome o Edge aggiornati.')
    }
    await context.setSinkId(deviceId)
  }

  private initNodes(): void {
    const ctx = this.audioCtx
    if (!ctx) return

    for (const deck of ['A', 'B', 'C', 'D'] as const) {
      const state = this.getDeckState(deck)
      this.sources[deck] = ctx.createMediaElementSource(this.audioEls[deck])
      this.audioSources[deck] = this.sources[deck]
      this.scratchNodes[deck] = new AudioWorkletNode(ctx, 'vinyl-scratch-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
      })
      this.inputGains[deck] = ctx.createGain()
      this.inputGains[deck]!.gain.value = state.gain
      this.deckGains[deck] = ctx.createGain()
      this.deckGains[deck].gain.value = state.volume
      this.cueGains[deck] = ctx.createGain()
      this.cueGains[deck]!.gain.value = 0

      this.eqLows[deck] = ctx.createBiquadFilter()
      this.eqLows[deck].type = 'lowshelf'
      this.eqLows[deck].frequency.value = 250
      this.eqLows[deck].gain.value = state.eq.low

      this.eqMids[deck] = ctx.createBiquadFilter()
      this.eqMids[deck].type = 'peaking'
      this.eqMids[deck].frequency.value = 1000
      this.eqMids[deck].Q.value = 1
      this.eqMids[deck].gain.value = state.eq.mid

      this.eqHighs[deck] = ctx.createBiquadFilter()
      this.eqHighs[deck].type = 'highshelf'
      this.eqHighs[deck].frequency.value = 3500
      this.eqHighs[deck].gain.value = state.eq.high

      this.filters[deck] = ctx.createBiquadFilter()
      this.filters[deck].type = state.filter.lpf >= 22000 ? 'allpass' : 'lowpass'
      this.filters[deck].frequency.value = state.filter.lpf
      this.filters[deck].Q.value = 1
      this.highpassFilters[deck] = ctx.createBiquadFilter()
      this.highpassFilters[deck]!.type = state.filter.hpf <= 20 ? 'allpass' : 'highpass'
      this.highpassFilters[deck]!.frequency.value = state.filter.hpf
      this.highpassFilters[deck]!.Q.value = 1
      this.deckAnalysers[deck] = ctx.createAnalyser()
      this.deckAnalysers[deck]!.fftSize = 256
      this.vocalSplitters[deck] = ctx.createChannelSplitter(2)
      this.vocalMergers[deck] = ctx.createChannelMerger(2)
      this.vocalLeftGains[deck] = ctx.createGain()
      this.vocalLeftGains[deck]!.gain.value = 0.5
      this.vocalRightGains[deck] = ctx.createGain()
      this.vocalRightGains[deck]!.gain.value = -0.5
      this.vocalDryGains[deck] = ctx.createGain()
      this.vocalDryGains[deck]!.gain.value = this.vocalReduction[deck] ? 0 : 1
      this.vocalWetGains[deck] = ctx.createGain()
      this.vocalWetGains[deck]!.gain.value = this.vocalReduction[deck] ? 1 : 0
      this.scratchNodes[deck]!.connect(this.vocalSplitters[deck]!)
      this.vocalSplitters[deck]!.connect(this.vocalLeftGains[deck]!, 0)
      this.vocalSplitters[deck]!.connect(this.vocalRightGains[deck]!, 1)
      this.vocalLeftGains[deck]!.connect(this.vocalMergers[deck]!, 0, 0)
      this.vocalLeftGains[deck]!.connect(this.vocalMergers[deck]!, 0, 1)
      this.vocalRightGains[deck]!.connect(this.vocalMergers[deck]!, 0, 0)
      this.vocalRightGains[deck]!.connect(this.vocalMergers[deck]!, 0, 1)
      this.vocalMergers[deck]!.connect(this.vocalWetGains[deck]!)
      this.vocalWetGains[deck]!.connect(this.inputGains[deck]!)
      this.scratchNodes[deck]!.connect(this.vocalDryGains[deck]!)
      this.vocalDryGains[deck]!.connect(this.inputGains[deck]!)

      this.echoDelays[deck] = ctx.createDelay(10)
      this.echoDelays[deck].delayTime.value = 0.3
      this.echoFeedbackGains[deck] = ctx.createGain()
      this.echoFeedbackGains[deck].gain.value = 0.5
      this.echoMixGains[deck] = ctx.createGain()
      this.echoMixGains[deck].gain.value = 0

      this.reverbDelays[deck] = ctx.createDelay(1)
      this.reverbDelays[deck]!.delayTime.value = 0.12
      this.reverbFeedbackGains[deck] = ctx.createGain()
      this.reverbFeedbackGains[deck]!.gain.value = 0.2
      this.reverbMixGains[deck] = ctx.createGain()
      this.reverbMixGains[deck].gain.value = 0

      this.flangerFilters[deck] = ctx.createBiquadFilter()
      this.flangerFilters[deck]!.type = 'allpass'
      this.flangerFilters[deck]!.frequency.value = 700
      this.flangerFilters[deck]!.Q.value = 1
      this.flangerMixGains[deck] = ctx.createGain()
      this.flangerMixGains[deck].gain.value = 0
      this.stemFilters[deck] = ctx.createBiquadFilter()
      this.stemFilters[deck]!.type = 'bandpass'
      this.stemFilters[deck]!.frequency.value = 1500
      this.stemFilters[deck]!.Q.value = 0.7
      this.stemMixGains[deck] = ctx.createGain()
      this.stemMixGains[deck]!.gain.value = 0

      this.sources[deck]!.connect(this.scratchNodes[deck]!)
      this.inputGains[deck]!.connect(this.eqLows[deck]!)
      this.eqLows[deck]!.connect(this.eqMids[deck]!)
      this.eqMids[deck]!.connect(this.eqHighs[deck]!)
      this.eqHighs[deck]!.connect(this.filters[deck]!)
      this.filters[deck]!.connect(this.highpassFilters[deck]!)
      this.highpassFilters[deck]!.connect(this.deckAnalysers[deck]!)
      this.deckAnalysers[deck]!.connect(this.deckGains[deck]!)
      this.deckAnalysers[deck]!.connect(this.cueGains[deck]!)

    }

    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = this.state.master.volume
    this.talkoverGain = ctx.createGain()
    this.talkoverGain.gain.value = 1

    this.masterCompressor = ctx.createDynamicsCompressor()
    this.masterCompressor.threshold.value = -1.5
    this.masterCompressor.knee.value = 6
    this.masterCompressor.ratio.value = 12
    this.masterCompressor.attack.value = 0.003
    this.masterCompressor.release.value = 0.15

    // ===== PROTEZIONE AUDIO ASSOLUTA (anti-crack / anti-pop / anti-clipping per casse live) =====
    // 1) Filtro subsonico passa-alto a 28 Hz: elimina infrasuoni e DC che fanno entrare in protezione i finali delle casse.
    this.protectionHighpass = ctx.createBiquadFilter()
    this.protectionHighpass.type = 'highpass'
    this.protectionHighpass.frequency.value = 28
    this.protectionHighpass.Q.value = 0.7071
    // 2) Safety limiter brickwall: nessun campione può superare il tetto, anche con picchi improvvisi.
    this.protectionLimiter = ctx.createDynamicsCompressor()
    this.protectionLimiter.threshold.value = -3.0
    this.protectionLimiter.knee.value = 2
    this.protectionLimiter.ratio.value = 20
    this.protectionLimiter.attack.value = 0.001
    this.protectionLimiter.release.value = 0.08
    // 3) Soft-clipper tanh: arrotonda le creste residue invece di tagliarle (zero distorsione dura).
    this.protectionSoftClipper = ctx.createWaveShaper()
    this.protectionSoftClipper.oversample = '4x'
    const protectionCurve = new Float32Array(2048)
    const protectionDrive = 1.15
    const protectionNorm = Math.tanh(protectionDrive)
    for (let index = 0; index < protectionCurve.length; index++) {
      const input = (index / (protectionCurve.length - 1)) * 2 - 1
      protectionCurve[index] = Math.tanh(input * protectionDrive) / protectionNorm
    }
    this.protectionSoftClipper.curve = protectionCurve
    // 4) Tetto master a -1.5 dBFS (0.84): margine di sicurezza fisso prima dell'uscita.
    this.protectionCeiling = ctx.createGain()
    this.protectionCeiling.gain.value = 0.84

    // Master PA EQ a 3 bande (default 0 dB = trasparente): LOW shelf 140 Hz, MID peak 1 kHz, HIGH shelf 6.5 kHz.
    this.paEqLow = ctx.createBiquadFilter()
    this.paEqLow.type = 'lowshelf'
    this.paEqLow.frequency.value = 140
    this.paEqLow.gain.value = this.paEqSettings.low
    this.paEqMid = ctx.createBiquadFilter()
    this.paEqMid.type = 'peaking'
    this.paEqMid.frequency.value = 1000
    this.paEqMid.Q.value = 0.9
    this.paEqMid.gain.value = this.paEqSettings.mid
    this.paEqHigh = ctx.createBiquadFilter()
    this.paEqHigh.type = 'highshelf'
    this.paEqHigh.frequency.value = 6500
    this.paEqHigh.gain.value = this.paEqSettings.high

    this.masterDestination = ctx.createMediaStreamDestination()

    this.crossfaderGainA = ctx.createGain()
    this.crossfaderGainB = ctx.createGain()
    this.splitMerger = ctx.createChannelMerger(2)

    for (const deck of ['A', 'B', 'C', 'D'] as const) {
      const target = deck === 'A' || deck === 'C' ? this.crossfaderGainA! : this.crossfaderGainB!
      this.deckGains[deck]!.connect(target)
      this.echoMixGains[deck]!.connect(this.deckGains[deck]!)
      this.reverbMixGains[deck]!.connect(this.deckGains[deck]!)
      this.flangerMixGains[deck]!.connect(this.deckGains[deck]!)
      this.stemMixGains[deck]!.connect(this.deckGains[deck]!)
      this.cueGains[deck]!.connect(this.splitMerger!, 0, 1)
    }

    this.crossfaderGainA!.connect(this.masterGain!)
    this.crossfaderGainB!.connect(this.masterGain!)

    // ===== HEADROOM E LIMITER DEL BUS MASTER DJ =====
    // Pre-gain 0.72 (headroom), subsonic 30 Hz e limiter -2.5 dBFS prima del PA/talkover.
    this.masterPreGain = ctx.createGain()
    this.masterPreGain.gain.value = 0.72
    this.subsonicFilter = ctx.createBiquadFilter()
    this.subsonicFilter.type = 'highpass'
    this.subsonicFilter.frequency.value = 30
    this.subsonicFilter.Q.value = 0.7071
    this.masterLimiter = ctx.createDynamicsCompressor()
    this.masterLimiter.threshold.value = -2.5
    this.masterLimiter.knee.value = 4
    this.masterLimiter.ratio.value = 16
    this.masterLimiter.attack.value = 0.002
    this.masterLimiter.release.value = 0.12

    // ===== ARRANGER: AUTO-GAIN POLIFONICO + PA SAFE LIMITER -0.8 dBFS (0.91) =====
    this.arrangerBus = ctx.createGain()
    this.arrangerBus.gain.value = 1
    this.arrangerPreGain = ctx.createGain()
    this.arrangerPreGain.gain.value = 0.58
    this.arrangerSafeLimiter = ctx.createDynamicsCompressor()
    this.arrangerSafeLimiter.threshold.value = -0.8
    this.arrangerSafeLimiter.knee.value = 2
    this.arrangerSafeLimiter.ratio.value = 20
    this.arrangerSafeLimiter.attack.value = 0.002
    this.arrangerSafeLimiter.release.value = 0.12
    this.arrangerCeiling = ctx.createGain()
    this.arrangerCeiling.gain.value = 0.91

    this.crossfaderGainA!.connect(this.masterGain!)
    this.crossfaderGainB!.connect(this.masterGain!)

    // Master DJ: pre-gain -> subsonic 30 Hz -> limiter -2.5 dBFS -> talkover/PA.
    this.masterGain!.connect(this.masterPreGain!)
    this.masterPreGain!.connect(this.subsonicFilter!)
    this.subsonicFilter!.connect(this.masterLimiter!)
    this.masterLimiter!.connect(this.talkoverGain!)

    // Arranger: auto-gain polifonico -> safe limiter -> tetto 0.91 -> masterGain.
    this.arrangerPreGain!.connect(this.arrangerSafeLimiter!)
    this.arrangerSafeLimiter!.connect(this.arrangerCeiling!)
    this.arrangerCeiling!.connect(this.masterGain!)

    // Master PA EQ (3 bande) -> master compressor -> bus protetto.
    this.talkoverGain!.connect(this.paEqLow!)
    this.paEqLow!.connect(this.paEqMid!)
    this.paEqMid!.connect(this.paEqHigh!)
    this.paEqHigh!.connect(this.masterCompressor!)
    // Bus protetto: subsonic HPF -> brickwall limiter -> soft-clipper -> tetto -1.5 dBFS -> uscita
    this.masterCompressor!.connect(this.protectionHighpass!)
    this.protectionHighpass!.connect(this.protectionLimiter!)
    this.protectionLimiter!.connect(this.protectionSoftClipper!)
    this.protectionSoftClipper!.connect(this.protectionCeiling!)
    this.protectionCeiling!.connect(ctx.destination)
    this.protectionCeiling!.connect(this.masterDestination!)
    if (this.micStream) this.connectMicrophone(this.micStream)

    this.setCrossfader(this.state.master.crossfader)
    this.setSplitOutput(this.splitOutput)
    for (const deck of ['A', 'B', 'C', 'D'] as const) this.updateFXGains(deck)
    this.wireMediaEvents()
    this.notify()
  }

  setSplitOutput(enabled: boolean): void {
    const context = this.audioCtx
    const ceiling = this.protectionCeiling
    const merger = this.splitMerger
    if (!context || !ceiling || !merger) {
      this.splitOutput = enabled
      return
    }
    if (this.splitRoutingInitialized && this.splitOutput === enabled) {
      this.refreshCueOutputs()
      return
    }
    if (enabled) {
      // Lo split avviene dopo la catena di protezione: le casse restano sempre al sicuro.
      ceiling.disconnect(context.destination)
      ceiling.connect(merger, 0, 0)
      merger.connect(context.destination)
    } else if (this.splitRoutingInitialized) {
      ceiling.disconnect(merger)
      merger.disconnect(context.destination)
      ceiling.connect(context.destination)
    }
    this.splitOutput = enabled
    this.splitRoutingInitialized = true
    this.refreshCueOutputs()
  }

  setCueMonitor(deck: DeckId, enabled: boolean): void {
    this.cueMonitor[deck] = enabled
    this.refreshCueOutputs()
  }

  private refreshCueOutputs(): void {
    for (const deck of ['A', 'B', 'C', 'D'] as const) {
      const gain = this.cueGains[deck]?.gain
      if (gain) this.smoothParam(gain, this.splitOutput && this.cueMonitor[deck] ? 1 : 0)
    }
  }

  private wireMediaEvents(): void {
    for (const deck of ['A', 'B', 'C', 'D'] as const) {
      this.wireMediaElementEvents(deck, this.audioEls[deck])
      const video = this.videoEls[deck]
      if (video) this.wireMediaElementEvents(deck, video)
    }
  }

  private wireMediaElementEvents(deck: DeckId, el: HTMLMediaElement): void {
    el.onended = () => {
      this.stopLoopMonitor(deck)
      this.setDeckState(deck, { isPlaying: false, loop: false })
    }
    el.ontimeupdate = () => {
      this.checkLoopBoundary(deck)
    }
    el.onplay = () => {
      this.anchorLoopClock(deck)
      this.startLoopMonitor(deck)
      this.setDeckState(deck, { isPlaying: true })
      if (this.getDeckState(deck).slip) this.startSlipTimeline(deck)
    }
    el.onpause = () => {
      this.stopLoopMonitor(deck)
      this.setDeckState(deck, { isPlaying: false })
    }
  }

  // ============ STATE MANAGEMENT ============

  subscribe(listener: StateChangeListener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify(): void {
    const current = this.state
    this.listeners.forEach((listener) => listener(current))
  }

  private setDeckState(deck: DeckId, partial: Partial<DeckState>): void {
    const key = `deck${deck}` as keyof Pick<EngineState, 'deckA' | 'deckB' | 'deckC' | 'deckD'>
    this.state[key] = { ...this.state[key], ...partial }
    this.notify()
  }

  // ============ PUBLIC ACCESSORS ============

  getDeckASource(): MediaElementAudioSourceNode | null {
    return this.sources.A
  }

  getDeckBSource(): MediaElementAudioSourceNode | null {
    return this.sources.B
  }

  getDeckGain(deck: DeckId): number {
    return this.getDeckState(deck).gain
  }

  getChannelVolume(deck: DeckId): number {
    const volume = this.getDeckState(deck).volume
    return Number.isFinite(volume) ? volume : 1
  }

  getEQ(deck: DeckId, band: 'low' | 'mid' | 'high'): number {
    return this.getDeckState(deck).eq[band]
  }

  getFilterFrequency(deck: DeckId, type: 'lpf' | 'hpf'): number {
    const filter = this.getDeckState(deck).filter
    return type === 'lpf' ? filter.lpf : filter.hpf
  }

  private getDeckState(deck: DeckId): DeckState {
    return this.state[`deck${deck}` as keyof Pick<EngineState, 'deckA' | 'deckB' | 'deckC' | 'deckD'>]
  }

  private getMediaElement(deck: DeckId): HTMLMediaElement {
    return this.videoEls[deck] ?? this.audioEls[deck]
  }

  private smoothParam(param: AudioParam, value: number): void {
    const now = this.audioCtx?.currentTime
    if (now === undefined) {
      param.value = value
      return
    }
    param.setTargetAtTime(value, now, 0.005)
  }

  private anchorLoopClock(deck: DeckId): void {
    const contextTime = this.audioCtx?.currentTime
    this.loopClockAnchors[deck] = contextTime === undefined
      ? null
      : { mediaTime: this.getMediaElement(deck).currentTime, contextTime }
  }

  getMasterVolume(): number {
    return this.state.master.volume
  }

  getCrossfader(): number {
    return this.state.master.crossfader
  }

  getVULevels(): { left: number; right: number } & Record<DeckId, number> {
    const levels = {
      A: this.getDeckPeak('A'),
      B: this.getDeckPeak('B'),
      C: this.getDeckPeak('C'),
      D: this.getDeckPeak('D'),
    }
    return { ...levels, left: levels.A, right: levels.B }
  }

  private getDeckPeak(deck: DeckId): number {
    const analyser = this.deckAnalysers[deck]
    if (!analyser) return 0
    try {
      const data = new Uint8Array(analyser.fftSize)
      analyser.getByteTimeDomainData(data)
      let peak = 0
      for (let i = 0; i < data.length; i++) {
        peak = Math.max(peak, Math.abs(data[i] - 128) / 128)
      }
      this.recordWaveformPeak(deck, peak)
      return peak
    } catch (err) {
      console.error(`Peak calculation failed for deck ${deck}`, err)
      return 0
    }
  }

  private recordWaveformPeak(deck: DeckId, peak: number): void {
    try {
      const waveform = this.waveformDataStore[deck]
      const duration = this.getDeckState(deck).duration
      if (!waveform || duration <= 0 || waveform.length === 0) return
      const index = Math.min(
        waveform.length - 1,
        Math.floor((this.getPlayheadTime(deck) / duration) * waveform.length),
      )
      waveform.channelA[index] = Math.max(waveform.channelA[index], peak)
      waveform.channelB[index] = Math.max(waveform.channelB[index], peak)
    } catch (err) {
      console.error(`Waveform peak update failed for deck ${deck}`, err)
    }
  }

  getWaveformData(deck: DeckId): WaveformData | null {
    return this.waveformDataStore[deck]
  }

  /** Read-only spectrum bytes for visualizers (null when deck is not initialised). */
  getFrequencyData(deck: DeckId, out?: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
    const analyser = this.deckAnalysers[deck]
    if (!analyser) return null
    try {
      const target: Uint8Array<ArrayBuffer> = out && out.length >= analyser.frequencyBinCount ? out : new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteFrequencyData(target)
      return target
    } catch (err) {
      console.error(`Frequency data failed for deck ${deck}`, err)
      return null
    }
  }

  /** Read-only time-domain bytes for neon wave visualizers. */
  getTimeDomainData(deck: DeckId, out?: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
    const analyser = this.deckAnalysers[deck]
    if (!analyser) return null
    try {
      const target: Uint8Array<ArrayBuffer> = out && out.length >= analyser.fftSize ? out : new Uint8Array(analyser.fftSize)
      analyser.getByteTimeDomainData(target)
      return target
    } catch (err) {
      console.error(`Time-domain data failed for deck ${deck}`, err)
      return null
    }
  }

  getPlayheadTime(deck: DeckId): number {
    return this.getMediaElement(deck).currentTime
  }

  getAllFX(deck: DeckId): Record<FXType, { enabled: boolean; dryWet: number }> {
    return { ...this.fxState[deck] }
  }

  getSync(deck: DeckId): boolean {
    return this.getDeckState(deck).sync
  }

  // ============ DECK CONTROL ============

  async loadTrack(deck: DeckId, file: File): Promise<TrackInfo> {
    try {
      this.clearVideoTrack(deck)
      const audioEl = this.audioEls[deck]
      audioEl.preload = 'auto'
      this.keyShift[deck] = 0
      this.discardScratchSession(deck)
      audioEl.pause()
      this.loopRanges[deck] = null
      this.stopLoopMonitor(deck)
      const url = URL.createObjectURL(file)
      if (this.audioUrls[deck]) URL.revokeObjectURL(this.audioUrls[deck]!)
      this.audioUrls[deck] = url
      const duration = await new Promise<number>((resolve, reject) => {
        const cleanup = () => {
          audioEl.removeEventListener('loadedmetadata', onMetadata)
          audioEl.removeEventListener('error', onError)
        }
        const onMetadata = () => {
          cleanup()
          if (Number.isFinite(audioEl.duration)) resolve(audioEl.duration)
          else reject(new Error('Audio duration is unavailable'))
        }
        const onError = () => {
          cleanup()
          reject(new Error(`Unable to load audio file: ${file.name}`))
        }
        audioEl.addEventListener('loadedmetadata', onMetadata, { once: true })
        audioEl.addEventListener('error', onError, { once: true })
        audioEl.preload = 'auto'
        audioEl.src = url
        audioEl.playbackRate = 1
        audioEl.load()
        if (audioEl.readyState >= HTMLMediaElement.HAVE_METADATA) onMetadata()
      })

      const bpmMatch = file.name.match(/(?:^|[\s._-])(\d{2,3}(?:\.\d+)?)\s*BPM(?:$|[\s._-])/i)
      const parsedBpm = bpmMatch ? Number(bpmMatch[1]) : 120
      const bpm = Number.isFinite(parsedBpm) && parsedBpm >= 40 && parsedBpm <= 240 ? parsedBpm : 120
      const keyMatch = file.name.match(/(?:^|[\s._-])(1[0-2]|[1-9])([AB])(?:$|[\s._-])/i)
      const key = keyMatch ? `${keyMatch[1]}${keyMatch[2].toUpperCase()}` : null
      const waveformData = this.createWaveformDataSafely(duration)
      this.waveformDataStore[deck] = waveformData

      const info: TrackInfo = {
        name: file.name,
        duration,
        bpm,
        key,
        file,
        waveformData,
      }

      this.loadedFiles[deck] = file
      this.setDeckState(deck, {
        hasBuffer: true,
        duration,
        playhead: 0,
        pitch: 1,
        bpm,
        originalBpm: bpm,
        loop: false,
        cue: 0,
        hotCues: Array.from({ length: 8 }, () => null),
      })

      return info
    } catch (err) {
      console.error(`Failed to load track on deck ${deck}`, err)
      throw err
    }
  }

  async loadVideoTrack(deck: DeckId, video: HTMLVideoElement, file: File): Promise<TrackInfo> {
    const previousVideo = this.videoEls[deck]
    let loadingUrl: string | null = null
    try {
      await this.resume()
      this.getMediaElement(deck).pause()
      this.discardScratchSession(deck)
      this.loopRanges[deck] = null
      this.stopLoopMonitor(deck)
      const url = URL.createObjectURL(file)
      loadingUrl = url
      if (this.audioUrls[deck]) URL.revokeObjectURL(this.audioUrls[deck]!)
      this.audioUrls[deck] = url
      const duration = await new Promise<number>((resolve, reject) => {
        const cleanup = () => {
          video.removeEventListener('loadedmetadata', onMetadata)
          video.removeEventListener('error', onError)
        }
        const onMetadata = () => {
          cleanup()
          if (Number.isFinite(video.duration)) resolve(video.duration)
          else reject(new Error('Video duration is unavailable'))
        }
        const onError = () => {
          cleanup()
          reject(new Error(`Unable to load video file: ${file.name}`))
        }
        video.addEventListener('loadedmetadata', onMetadata, { once: true })
        video.addEventListener('error', onError, { once: true })
        video.preload = 'auto'
        video.playsInline = true
        video.src = url
        video.load()
        if (video.readyState >= HTMLMediaElement.HAVE_METADATA) onMetadata()
      })

      const ctx = this.audioCtx
      const scratch = this.scratchNodes[deck]
      if (!ctx || !scratch || !this.sources[deck]) throw new Error('Audio engine is not ready for video playback')
      let source = this.videoSourceNodes.get(video)
      if (!source) {
        source = ctx.createMediaElementSource(video)
        this.videoSourceNodes.set(video, source)
      }

      this.sources[deck]!.disconnect(scratch)
      source.connect(scratch)
      this.sources[deck] = source
      this.videoEls[deck] = video
      this.wireMediaEvents()
      video.currentTime = 0
      video.playbackRate = 1
      this.keyShift[deck] = 0
      this.waveformDataStore[deck] = this.createWaveformDataSafely(duration)
      this.loadedFiles[deck] = file
      this.setDeckState(deck, {
        hasBuffer: true,
        duration,
        playhead: 0,
        pitch: 1,
        bpm: 120,
        originalBpm: 120,
        loop: false,
        cue: 0,
        hotCues: Array.from({ length: 8 }, () => null),
      })
      return { name: file.name, duration, bpm: 120, key: null, file, waveformData: this.waveformDataStore[deck]! }
    } catch (error) {
      if (previousVideo) {
        this.clearVideoTrack(deck)
      } else {
        if (loadingUrl) URL.revokeObjectURL(loadingUrl)
        if (this.audioUrls[deck] === loadingUrl) this.audioUrls[deck] = null
        this.loadedFiles[deck] = null
        this.waveformDataStore[deck] = null
        this.setDeckState(deck, { isPlaying: false, hasBuffer: false, duration: 0, playhead: 0 })
      }
      if (video !== previousVideo) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
      console.error(`Failed to load video on deck ${deck}`, error)
      throw error
    }
  }

  clearVideoTrack(deck: DeckId): void {
    const video = this.videoEls[deck]
    if (!video) return
    video.pause()
    const scratch = this.scratchNodes[deck]
    if (scratch) {
      this.sources[deck]?.disconnect(scratch)
      this.audioSources[deck]?.connect(scratch)
    }
    this.sources[deck] = this.audioSources[deck]
    this.videoEls[deck] = null
    video.removeAttribute('src')
    video.load()
    if (this.audioUrls[deck]) URL.revokeObjectURL(this.audioUrls[deck]!)
    this.audioUrls[deck] = null
    this.loadedFiles[deck] = null
    this.waveformDataStore[deck] = null
    this.setDeckState(deck, { isPlaying: false, hasBuffer: false, duration: 0, playhead: 0 })
    this.wireMediaEvents()
  }

  getVideoTrackUrl(deck: DeckId): string | null {
    return this.videoEls[deck] ? this.audioUrls[deck] : null
  }

  analyzeTrack(file: File): Promise<TrackAnalysis> {
    const cached = trackAnalysisCache.get(file)
    if (cached) return cached
    const analysis = analyzeAudioFile(file).catch((error: unknown) => {
      trackAnalysisCache.delete(file)
      throw error
    })
    trackAnalysisCache.set(file, analysis)
    return analysis
  }

  applyTrackAnalysis(deck: DeckId, bpm: number): void {
    if (!Number.isFinite(bpm) || bpm < 70 || bpm > 160) return
    const state = this.getDeckState(deck)
    const tempoRatio = state.bpm / Math.max(1, state.originalBpm)
    const adjustedBpm = bpm * tempoRatio
    this.getMediaElement(deck).playbackRate = state.pitch * adjustedBpm / bpm * Math.pow(2, this.keyShift[deck] / 12)
    this.setDeckState(deck, { bpm: adjustedBpm, originalBpm: bpm })
  }

  private createWaveformDataSafely(duration: number): WaveformData {
    try {
      const length = 1000
      const channelA = new Float32Array(length)
      const channelB = new Float32Array(length)
      let seed = 1
      for (let i = 0; i < length; i++) {
        seed = (seed * 16807 + 1) % 2147483647
        const value = (seed / 2147483647) * 2 - 1
        channelA[i] = value * 0.3
        channelB[i] = value * 0.25
      }
      return { channelA, channelB, length, duration }
    } catch (err) {
      console.error('Waveform data creation failed', err)
      return { channelA: new Float32Array(0), channelB: new Float32Array(0), length: 0, duration }
    }
  }

  async play(deck: DeckId): Promise<void> {
    try {
      if (this.scratchSessions[deck]) await this.endScratch(deck)
      await this.resume()
      await this.getMediaElement(deck).play()
    } catch (err) {
      console.error(`Failed to play deck ${deck}`, err)
      throw err
    }
  }

  async togglePlay(deck: DeckId): Promise<void> {
    if (this.scratchSessions[deck]) await this.endScratch(deck)
    const audioEl = this.getMediaElement(deck)
    if (audioEl.paused || audioEl.ended) {
      await this.play(deck)
      return
    }
    audioEl.pause()
  }

  pause(deck: DeckId): void {
    if (this.scratchSessions[deck]) {
      void this.endScratch(deck).then(() => {
        this.getMediaElement(deck).pause()
      }).catch((error: unknown) => {
        console.error(`Unable to pause Deck ${deck} after scratching`, error)
      })
      return
    }
    this.getMediaElement(deck).pause()
  }

  async startScratch(deck: DeckId): Promise<void> {
    if (this.scratchSessions[deck]) return
    if (!this.audioCtx || this.audioCtx.state !== 'running') await this.resume()
    const audioEl = this.getMediaElement(deck)
    const scratchNode = this.scratchNodes[deck]
    if (!scratchNode) throw new Error('Audio engine is not ready for scratching')
    const wasPlaying = !audioEl.paused && !audioEl.ended
    if (!wasPlaying) return

    let resolveReady: (() => void) | null = null
    const session: ScratchSession = {
      position: audioEl.currentTime,
      wasPlaying,
      ready: new Promise<void>((resolve) => { resolveReady = resolve }),
      readyResolver: null,
      holdResolver: null,
      endResolver: null,
      ending: false,
    }
    session.readyResolver = resolveReady
    this.scratchSessions[deck] = session
    this.stopLoopMonitor(deck)
    scratchNode.port.onmessage = (event: MessageEvent<{ type: string; position?: number }>) => {
      const message = event.data
      if (typeof message.position === 'number' && Number.isFinite(message.position)) {
        session.position = Math.max(0, Math.min(this.getDeckState(deck).duration, message.position))
      }
      if (message.type === 'started') {
        session.readyResolver?.()
        session.readyResolver = null
      } else if (message.type === 'held') {
        session.holdResolver?.()
        session.holdResolver = null
      } else if (message.type === 'ended') {
        session.endResolver?.()
        session.endResolver = null
      }
    }
    scratchNode.port.postMessage({
      type: 'start',
      position: session.position,
      playbackRate: Math.max(0.01, audioEl.playbackRate),
    })
    if (this.scratchVelocities[deck] !== 0) {
      scratchNode.port.postMessage({ type: 'velocity', velocity: this.scratchVelocities[deck] })
    }
    await session.ready
  }

  updateScratch(deck: DeckId, velocity: number): void {
    if (!Number.isFinite(velocity)) return
    const safeVelocity = Math.max(-3.5, Math.min(3.5, velocity))
    this.scratchVelocities[deck] = safeVelocity
    if (this.scratchSessions[deck]) {
      this.scratchNodes[deck]?.port.postMessage({ type: 'velocity', velocity: safeVelocity })
    }
  }

  async endScratch(deck: DeckId): Promise<void> {
    const session = this.scratchSessions[deck]
    const scratchNode = this.scratchNodes[deck]
    if (!session || !scratchNode) return
    if (session.ending) return
    session.ending = true
    await session.ready
    if (this.scratchSessions[deck] !== session) return

    this.scratchVelocities[deck] = 0
    await new Promise<void>((resolve) => {
      let timeout: number | null = null
      const finish = () => {
        if (timeout !== null) window.clearTimeout(timeout)
        if (session.holdResolver === finish) session.holdResolver = null
        resolve()
      }
      session.holdResolver = finish
      timeout = window.setTimeout(finish, 100)
      scratchNode.port.postMessage({ type: 'hold' })
    })

    if (this.getDeckState(deck).slip && session.wasPlaying) {
      this.endSlipTimeline(deck, true)
    } else if (this.getDeckState(deck).slip) {
      this.endSlipTimeline(deck)
      this.seek(deck, session.position)
    } else {
      this.seek(deck, session.position)
    }
    try {
      await this.waitForDeckSeek(deck)
    } catch (error) {
      this.discardScratchSession(deck)
      this.startLoopMonitor(deck)
      throw error
    }

    await new Promise<void>((resolve) => {
      let timeout: number | null = null
      const finish = () => {
        if (timeout !== null) window.clearTimeout(timeout)
        if (session.endResolver === finish) session.endResolver = null
        resolve()
      }
      session.endResolver = finish
      timeout = window.setTimeout(finish, 100)
      scratchNode.port.postMessage({ type: 'stop' })
    })
    this.scratchSessions[deck] = null
    this.startLoopMonitor(deck)
    if (session.wasPlaying && (this.getMediaElement(deck).paused || this.getMediaElement(deck).ended)) {
      await this.play(deck)
    } else if (!session.wasPlaying) {
      this.setDeckState(deck, { isPlaying: false })
    }
  }

  private ensureScratchWorklet(context: AudioContext): Promise<void> {
    if (!context.audioWorklet) return Promise.reject(new Error('AudioWorklet is not supported by this browser'))
    if (!this.scratchWorkletModule) {
      const moduleUrl = URL.createObjectURL(new Blob([scratchWorkletSource], { type: 'text/javascript' }))
      this.scratchWorkletModule = context.audioWorklet.addModule(moduleUrl)
        .finally(() => URL.revokeObjectURL(moduleUrl))
        .catch((error: unknown) => {
          this.scratchWorkletModule = null
          throw error
        })
    }
    return this.scratchWorkletModule
  }

  private discardScratchSession(deck: DeckId): void {
    const session = this.scratchSessions[deck]
    this.scratchSessions[deck] = null
    session?.readyResolver?.()
    session?.endResolver?.()
    this.scratchNodes[deck]?.port.postMessage({ type: 'cancel' })
    this.scratchVelocities[deck] = 0
  }

  private waitForDeckSeek(deck: DeckId): Promise<void> {
    const audioEl = this.getMediaElement(deck)
    if (!audioEl.seeking) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        window.clearTimeout(timeout)
        audioEl.removeEventListener('seeked', onSeeked)
      }
      const onSeeked = () => {
        cleanup()
        resolve()
      }
      const timeout = window.setTimeout(() => {
        cleanup()
        reject(new Error(`Audio seek did not complete on Deck ${deck}`))
      }, 2000)
      audioEl.addEventListener('seeked', onSeeked, { once: true })
    })
  }

  seek(deck: DeckId, time: number): void {
    const audioEl = this.getMediaElement(deck)
    const duration = Number.isFinite(audioEl.duration) ? audioEl.duration : this.getDeckState(deck).duration
    const clamped = Math.max(0, Math.min(time, duration))
    audioEl.currentTime = clamped
    this.anchorLoopClock(deck)
  }

  cueTo(deck: DeckId): void {
    const cue = this.getDeckState(deck).cue
    this.seek(deck, cue)
  }

  setHotCue(deck: DeckId, index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= 8) return
    const hotCues = [...this.getDeckState(deck).hotCues]
    hotCues[index] = this.getPlayheadTime(deck)
    this.setDeckState(deck, { hotCues })
  }

  triggerHotCue(deck: DeckId, index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= 8) return
    const hotCues = this.getDeckState(deck).hotCues
    const time = hotCues[index]
    if (time === null || time === undefined) this.setHotCue(deck, index)
    else this.seek(deck, time)
  }

  clearHotCue(deck: DeckId, index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= 8) return
    const hotCues = [...this.getDeckState(deck).hotCues]
    hotCues[index] = null
    this.setDeckState(deck, { hotCues })
  }

  setKeyLock(deck: DeckId, enabled: boolean): void {
    const element = this.getMediaElement(deck) as HTMLMediaElement & { webkitPreservesPitch?: boolean }
    element.preservesPitch = enabled
    if ('webkitPreservesPitch' in element) element.webkitPreservesPitch = enabled
    this.setDeckState(deck, { keyLock: enabled })
  }

  setKeyShift(deck: DeckId, semitones: number): void {
    const shift = Math.max(-6, Math.min(6, Number.isFinite(semitones) ? semitones : 0))
    this.keyShift[deck] = shift
    if (shift !== 0 && this.getDeckState(deck).keyLock) this.setKeyLock(deck, false)
    const state = this.getDeckState(deck)
    this.getMediaElement(deck).playbackRate = state.pitch
      * (state.bpm / state.originalBpm)
      * Math.pow(2, shift / 12)
  }

  setVocalReduction(deck: DeckId, enabled: boolean): void {
    if (enabled === this.vocalReduction[deck]) return
    const dryGain = this.vocalDryGains[deck]?.gain
    const wetGain = this.vocalWetGains[deck]?.gain
    if (dryGain && wetGain) {
      this.smoothParam(dryGain, enabled ? 0 : 1)
      this.smoothParam(wetGain, enabled ? 1 : 0)
    }
    this.vocalReduction[deck] = enabled
  }

  async setMicEnabled(enabled: boolean): Promise<void> {
    if (!enabled) {
      if (this.micMonitorTimer !== null) window.clearInterval(this.micMonitorTimer)
      this.micMonitorTimer = null
      this.voiceActive = false
      this.updateTalkoverGain()
      this.micSource?.disconnect()
      this.micGain?.disconnect()
      this.micDryGain?.disconnect()
      this.micWetGain?.disconnect()
      this.micConvolver?.disconnect()
      this.micAnalyser?.disconnect()
      this.micStream?.getTracks().forEach((track) => track.stop())
      this.micStream = null
      this.micSource = null
      this.micGain = null
      this.micDryGain = null
      this.micWetGain = null
      this.micConvolver = null
      this.micAnalyser = null
      return
    }
    if (this.micStream) return
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Il microfono richiede un browser con supporto a getUserMedia e un contesto sicuro (HTTPS o localhost).')
    }
    await this.resume()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    this.micStream = stream
    try {
      this.connectMicrophone(stream)
      this.startMicrophoneMonitor()
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      this.micStream = null
      throw error
    }
  }

  setMicVolume(value: number): void {
    this.micVolume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.8))
    if (this.micGain) this.smoothParam(this.micGain.gain, this.micVolume)
  }

  getMicVolume(): number {
    return this.micVolume
  }

  setMicReverb(value: number): void {
    this.micReverb = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
    if (this.micWetGain) this.smoothParam(this.micWetGain.gain, this.micReverb * 0.7)
  }

  setTalkover(enabled: boolean): void {
    this.talkoverEnabled = enabled
    this.updateTalkoverGain()
  }

  private connectMicrophone(stream: MediaStream): void {
    const context = this.audioCtx
    const compressor = this.masterCompressor
    if (!context || !compressor) return
    this.micSource = context.createMediaStreamSource(stream)
    this.micGain = context.createGain()
    this.micGain.gain.value = this.micVolume
    this.micDryGain = context.createGain()
    this.micWetGain = context.createGain()
    this.micWetGain.gain.value = this.micReverb * 0.7
    this.micConvolver = context.createConvolver()
    this.micAnalyser = context.createAnalyser()
    this.micAnalyser.fftSize = 512
    const impulseLength = Math.floor(context.sampleRate * 1.4)
    const impulse = context.createBuffer(2, impulseLength, context.sampleRate)
    for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
      const data = impulse.getChannelData(channel)
      for (let sample = 0; sample < impulseLength; sample += 1) {
        data[sample] = (Math.random() * 2 - 1) * Math.pow(1 - sample / impulseLength, 3)
      }
    }
    this.micConvolver.buffer = impulse
    this.micSource.connect(this.micAnalyser)
    this.micSource.connect(this.micGain)
    this.micGain.connect(this.micDryGain)
    this.micDryGain.connect(compressor)
    this.micGain.connect(this.micConvolver)
    this.micConvolver.connect(this.micWetGain)
    this.micWetGain.connect(compressor)
  }

  private startMicrophoneMonitor(): void {
    const analyser = this.micAnalyser
    if (!analyser) return
    const samples = new Float32Array(analyser.fftSize)
    this.micMonitorTimer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      let sum = 0
      for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index]
      this.voiceActive = Math.sqrt(sum / samples.length) > 0.035
      this.updateTalkoverGain()
    }, 60)
  }

  private updateTalkoverGain(): void {
    if (this.talkoverGain) this.smoothParam(this.talkoverGain.gain, this.talkoverEnabled && this.voiceActive ? 0.4 : 1)
  }

  setSlip(deck: DeckId, enabled: boolean): void {
    this.setDeckState(deck, { slip: enabled })
    if (enabled && this.getDeckState(deck).isPlaying) this.startSlipTimeline(deck)
    else if (!enabled) this.endSlipTimeline(deck)
  }

  beginSlipInteraction(deck: DeckId): void {
    if (this.getDeckState(deck).slip) this.startSlipTimeline(deck)
  }

  endSlipInteraction(deck: DeckId): void {
    if (this.getDeckState(deck).slip) this.endSlipTimeline(deck)
  }

  private startSlipTimeline(deck: DeckId): void {
    if (!this.slipAnchors[deck] && this.audioCtx) {
      this.slipAnchors[deck] = {
        mediaTime: this.getMediaElement(deck).currentTime,
        contextTime: this.audioCtx.currentTime,
      }
    }
  }

  private endSlipTimeline(deck: DeckId, includePaused = false): void {
    const anchor = this.slipAnchors[deck]
    const contextTime = this.audioCtx?.currentTime
    if (anchor && contextTime !== undefined && (includePaused || !this.getMediaElement(deck).paused)) {
      const virtualTime = anchor.mediaTime + (contextTime - anchor.contextTime) * this.getMediaElement(deck).playbackRate
      this.seek(deck, Math.min(this.getDeckState(deck).duration, virtualTime))
    }
    this.slipAnchors[deck] = null
  }

  beatJump(deck: DeckId, beats: number): void {
    const originalBpm = Math.max(1, this.getDeckState(deck).originalBpm)
    this.seek(deck, this.getPlayheadTime(deck) + (60 / originalBpm) * beats)
  }

  setCue(deck: DeckId, time: number): void {
    const clamped = Math.max(0, Math.min(time, this.getDeckState(deck).duration))
    this.setDeckState(deck, { cue: clamped })
  }

  setPitch(deck: DeckId, value: number): void {
    const pitch = Math.max(0.5, Math.min(2.0, value))
    const state = this.getDeckState(deck)
    this.getMediaElement(deck).playbackRate = pitch * (state.bpm / state.originalBpm) * Math.pow(2, this.keyShift[deck] / 12)
    this.setKeyLock(deck, state.keyLock)
    this.anchorLoopClock(deck)
    this.setDeckState(deck, { pitch })
  }

  setDeckBpm(deck: DeckId, bpm: number): void {
    const nextBpm = Math.max(40, Math.min(240, Number.isFinite(bpm) ? bpm : 120))
    const state = this.getDeckState(deck)
    this.getMediaElement(deck).playbackRate = state.pitch * (nextBpm / state.originalBpm) * Math.pow(2, this.keyShift[deck] / 12)
    this.setKeyLock(deck, state.keyLock)
    this.anchorLoopClock(deck)
    this.setDeckState(deck, { bpm: nextBpm })
  }

  nudge(deck: DeckId, delta: number): void {
    const audioEl = this.getMediaElement(deck)
    const duration = Number.isFinite(audioEl.duration) ? audioEl.duration : this.getDeckState(deck).duration
    const newTime = Math.max(0, Math.min(audioEl.currentTime + delta, duration))
    audioEl.currentTime = newTime
    this.anchorLoopClock(deck)
  }

  setLoop(deck: DeckId, enabled: boolean, beats?: number): void {
    if (beats !== undefined) {
      this.loopLengths[deck] = beats
    }
    const audioEl = this.getMediaElement(deck)
    const duration = Number.isFinite(audioEl.duration) ? audioEl.duration : this.getDeckState(deck).duration

    if (enabled && duration > 0) {
      if (this.getDeckState(deck).slip) this.startSlipTimeline(deck)
      const state = this.getDeckState(deck)
      const sourceBeatDuration = 60 / Math.max(1, state.originalBpm || 120)
      const loopLength = Math.min(this.loopLengths[deck] * sourceBeatDuration, duration)
      const currentTime = audioEl.currentTime
      const start = Math.max(0, Math.floor(currentTime / sourceBeatDuration) * sourceBeatDuration)
      const boundedStart = Math.min(start, Math.max(0, duration - loopLength))
      const end = Math.min(duration, boundedStart + loopLength)
      this.loopRanges[deck] = {
        start: boundedStart,
        end,
      }
      this.anchorLoopClock(deck)
      this.setDeckState(deck, { loop: true })
      this.startLoopMonitor(deck)
    } else {
      this.loopRanges[deck] = null
      this.stopLoopMonitor(deck)
      this.setDeckState(deck, { loop: false })
      if (this.getDeckState(deck).slip) this.endSlipTimeline(deck)
    }
  }

  private startLoopMonitor(deck: DeckId): void {
    if (this.loopTimers[deck] !== null || !this.loopRanges[deck] || this.getMediaElement(deck).paused) return
    if (!this.loopClockAnchors[deck]) this.anchorLoopClock(deck)
    this.loopTimers[deck] = window.setInterval(() => this.checkLoopBoundary(deck), 5)
  }

  private stopLoopMonitor(deck: DeckId): void {
    const timer = this.loopTimers[deck]
    if (timer !== null) {
      window.clearInterval(timer)
      this.loopTimers[deck] = null
    }
    this.loopClockAnchors[deck] = null
  }

  private checkLoopBoundary(deck: DeckId): void {
    const range = this.loopRanges[deck]
    const audioEl = this.getMediaElement(deck)
    if (!range || audioEl.paused) return
    const contextTime = this.audioCtx?.currentTime
    const anchor = this.loopClockAnchors[deck]
    const currentTime = contextTime !== undefined && anchor
      ? anchor.mediaTime + (contextTime - anchor.contextTime) * audioEl.playbackRate
      : audioEl.currentTime
    if (currentTime < range.end) return

    const loopDuration = range.end - range.start
    if (loopDuration <= 0) return
    const overflow = (currentTime - range.end) % loopDuration
    const nextTime = range.start + overflow
    audioEl.currentTime = nextTime
    this.loopClockAnchors[deck] = contextTime === undefined
      ? null
      : { mediaTime: nextTime, contextTime }
  }

  setSync(deck: DeckId, enabled: boolean): void {
    this.setDeckState(deck, { sync: enabled })
  }

  // ============ MIXER ============

  setDeckGain(deck: DeckId, value: number): void {
    const gain = Math.max(0, Math.min(2, Number.isFinite(value) ? value : 1))
    if (this.inputGains[deck]) {
      this.smoothParam(this.inputGains[deck]!.gain, gain)
    }
    this.setDeckState(deck, { gain })
  }

  setChannelVolume(deck: DeckId, value: number): void {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1))
    if (this.deckGains[deck]) this.smoothParam(this.deckGains[deck]!.gain, volume)
    this.setDeckState(deck, { volume })
  }

  setEQ(deck: DeckId, band: 'low' | 'mid' | 'high', value: number): void {
    const node = band === 'low' ? this.eqLows[deck] : band === 'mid' ? this.eqMids[deck] : this.eqHighs[deck]
    const gain = Math.max(-12, Math.min(12, Number.isFinite(value) ? value : 0))
    if (node) {
      this.smoothParam(node.gain, gain)
    }
    this.setDeckState(deck, { eq: { ...this.getDeckState(deck).eq, [band]: gain } })
  }

  setFilter(deck: DeckId, type: 'lpf' | 'hpf', value: number): void {
    const node = type === 'lpf' ? this.filters[deck] : this.highpassFilters[deck]
    const freq = Math.max(20, Math.min(22000, Number.isFinite(value) ? value : 22000))
    const filterState = { ...this.getDeckState(deck).filter, [type]: freq }
    if (type === 'lpf') {
      if (node) {
        node.type = freq >= 22000 ? 'allpass' : 'lowpass'
        this.smoothParam(node.frequency, freq)
      }
    } else {
      if (node) {
        node.type = freq <= 20 ? 'allpass' : 'highpass'
        this.smoothParam(node.frequency, freq)
      }
    }
    this.setDeckState(deck, { filter: filterState })
  }

  setFilterPosition(deck: DeckId, position: number): void {
    const normalized = Math.max(0, Math.min(1, Number.isFinite(position) ? position : 0.5))
    if (normalized === 0.5) {
      if (this.filters[deck]) this.filters[deck]!.type = 'allpass'
      if (this.highpassFilters[deck]) this.highpassFilters[deck]!.type = 'allpass'
      this.setDeckState(deck, { filter: { lpf: 22000, hpf: 20 } })
    } else if (normalized > 0.5) {
      this.setFilter(deck, 'hpf', 20)
      const amount = (normalized - 0.5) * 2
      const frequency = 22000 * Math.pow(20 / 22000, amount)
      this.setFilter(deck, 'lpf', frequency)
    } else {
      this.setFilter(deck, 'lpf', 22000)
      const amount = (0.5 - normalized) * 2
      const frequency = 20 * Math.pow(22000 / 20, amount)
      this.setFilter(deck, 'hpf', frequency)
    }
  }

  setMasterVolume(value: number): void {
    const vol = Math.max(0, Math.min(2, Number.isFinite(value) ? value : 1))
    if (this.masterGain) {
      this.smoothParam(this.masterGain.gain, vol)
    }
    this.state.master = { ...this.state.master, volume: vol }
    this.notify()
  }

  setCrossfader(value: number): void {
    const x = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.5))
    const gainA = this.crossfaderCurve === 'constant-power'
      ? Math.cos(x * Math.PI / 2)
      : this.crossfaderCurve === 'linear'
        ? 1 - x
        : x < 0.5 ? 1 : 0
    const gainB = this.crossfaderCurve === 'constant-power'
      ? Math.sin(x * Math.PI / 2)
      : this.crossfaderCurve === 'linear'
        ? x
        : x < 0.5 ? 0 : 1
    if (this.crossfaderGainA) this.smoothParam(this.crossfaderGainA.gain, gainA)
    if (this.crossfaderGainB) this.smoothParam(this.crossfaderGainB.gain, gainB)
    this.state.master = { ...this.state.master, crossfader: x }
    this.notify()
  }

  setCrossfaderCurve(curve: CrossfaderCurve): void {
    this.crossfaderCurve = curve
    this.setCrossfader(this.state.master.crossfader)
  }

  getCrossfaderCurve(): CrossfaderCurve {
    return this.crossfaderCurve
  }

  async playSamplerPad(pad: SamplerPad, startTime?: number): Promise<void> {
    await this.resume()
    const ctx = this.audioCtx
    const output = this.masterGain
    if (!ctx || !output) throw new Error('Audio engine is not ready')
    const when = Math.max(ctx.currentTime, startTime ?? ctx.currentTime)
    const slot = SAMPLER_PADS.indexOf(pad)
    const sample = this.samplerBuffers[slot]
    if (sample) {
      const source = ctx.createBufferSource()
      source.buffer = sample
      source.connect(output)
      source.onended = () => source.disconnect()
      source.start(when)
      return
    }
    const pack = MathSoundLab.getPack(this.samplerPack)
    MathSoundLab.play(ctx, output, pack.voices[slot] ?? 'kick', when, 0.19, MATH_SOUND_PACKS.indexOf(pack) * 8 + slot)
  }

  setSamplerPack(name: string): void {
    const pack = MathSoundLab.getPack(name)
    if (pack.name !== name) throw new RangeError(`Unknown sampler pack: ${name}`)
    if (this.samplerPack === name) return
    this.samplerPack = name
    this.samplerBuffers.fill(null)
  }

  getSamplerPack(): string {
    return this.samplerPack
  }

  async previewSamplerPack(name: string, mode: 'loops' | 'samples', bpm: number): Promise<void> {
    await this.resume()
    if (!this.audioCtx || !this.masterGain) throw new Error('Audio engine is not ready')
    MathSoundLab.previewPack(this.audioCtx, this.masterGain, name, mode, bpm, this.audioCtx.currentTime + 0.04)
  }

  async loadSamplerSample(slot: number, file: File): Promise<void> {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.samplerBuffers.length) {
      throw new RangeError('Sampler slot must be between 0 and 7')
    }
    await this.resume()
    const context = this.audioCtx
    if (!context) throw new Error('Audio engine is not ready')
    const encoded = await file.arrayBuffer()
    this.samplerBuffers[slot] = await context.decodeAudioData(encoded)
  }

  setSamplerBuffer(slot: number, buffer: AudioBuffer): void {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.samplerBuffers.length) {
      throw new RangeError('Sampler slot must be between 0 and 7')
    }
    if (!this.audioCtx || buffer.sampleRate !== this.audioCtx.sampleRate) {
      throw new Error('The sampler recording must match the active audio engine sample rate')
    }
    this.samplerBuffers[slot] = buffer
  }

  async playSamplerSlot(slot: number, syncDeck: DeckId = 'A'): Promise<void> {
    if (!Number.isInteger(slot) || slot < 0 || slot >= SAMPLER_PADS.length) {
      throw new RangeError('Sampler slot must be between 0 and 7')
    }
    await this.resume()
    const context = this.audioCtx
    if (!context) throw new Error('Audio engine is not ready')
    await this.playSamplerPad(SAMPLER_PADS[slot], this.getNextBeatTime(syncDeck))
  }

  private getNextBeatTime(deck: DeckId): number {
    const context = this.audioCtx
    if (!context) return 0
    const state = this.getDeckState(deck)
    const sourceBeat = 60 / Math.max(1, state.originalBpm)
    const phase = this.getPlayheadTime(deck) % sourceBeat
    const rate = Math.max(0.01, this.getMediaElement(deck).playbackRate)
    const untilBeat = phase < 0.01 ? 0.01 : (sourceBeat - phase) / rate
    return context.currentTime + Math.max(0.01, untilBeat)
  }

  async startSamplerLoop(bpm: number, steps: readonly MathPatternStep[], syncDeck?: DeckId): Promise<void> {
    await this.resume()
    this.stopSamplerLoop()
    if (!this.audioCtx || !this.masterGain) throw new Error('Audio engine is not ready')
    if (!steps.length) throw new Error('The sampler loop has no steps')
    this.samplerLoopSteps = steps
    const activeDeckState = syncDeck ? this.getDeckState(syncDeck) : null
    const loopBpm = Math.max(40, Math.min(240, bpm * (activeDeckState?.pitch ?? 1)))
    const firstBeatTime = syncDeck ? this.getNextBeatTime(syncDeck) : this.audioCtx.currentTime + 0.04
    const untilBeat = firstBeatTime - this.audioCtx.currentTime
    this.samplerLoopNextTime = this.audioCtx.currentTime + Math.max(0.01, untilBeat)
    const maxBeat = Math.max(0, ...steps.map((step) => step.beat))
    const loopBeats = Math.min(16, Math.max(4, Math.ceil((maxBeat + 0.01) / 4) * 4))
    this.samplerLoopTimer = window.setInterval(() => {
      const context = this.audioCtx
      if (!context) return
      const beat = 60 / loopBpm
      const arrangerSteps = this.samplerLoopSteps.map((step) => ({
        ...step,
        level: step.part === undefined
          ? (step.level ?? 0.22)
          : (step.level ?? 0.22) * this.arrangerPartLevels[0] * this.arrangerPartLevels[step.part],
      }))
      const activeVoices = Math.max(1, new Set(arrangerSteps.map((step) => `${step.pad ?? step.voice ?? ''}::${step.note ?? ''}`)).size)
      if (this.arrangerPreGain) this.arrangerPreGain.gain.setValueAtTime(0.58 / Math.sqrt(activeVoices), context.currentTime)
      const output = this.arrangerBus ?? this.masterGain
      if (!output) return
      while (this.samplerLoopNextTime < context.currentTime + 0.5) {
        MathSoundLab.schedulePattern(context, output, loopBpm, arrangerSteps, this.samplerLoopNextTime, this.samplerPack)
        this.samplerLoopNextTime += beat * loopBeats
      }
    }, 20)
  }

  setArrangerPartLevel(part: number, level: number): void {
    if (!Number.isInteger(part) || part < 0 || part >= this.arrangerPartLevels.length) {
      throw new RangeError('Arranger part must be between 0 and 7')
    }
    this.arrangerPartLevels[part] = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 1))
  }

  getArrangerPartLevel(part: number): number {
    if (!Number.isInteger(part) || part < 0 || part >= this.arrangerPartLevels.length) {
      throw new RangeError('Arranger part must be between 0 and 7')
    }
    return this.arrangerPartLevels[part]
  }

  stopSamplerLoop(): void {
    if (this.samplerLoopTimer !== null) {
      window.clearInterval(this.samplerLoopTimer)
      this.samplerLoopTimer = null
    }
    this.samplerLoopSteps = []
  }

  async captureSamplerFromDeck(deck: DeckId, slot: number, bars = 4): Promise<void> {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.samplerBuffers.length) {
      throw new RangeError('Sampler slot must be between 0 and 7')
    }
    await this.resume()
    const context = this.audioCtx
    if (!context || !this.deckGains[deck]) throw new Error('Audio engine is not ready')
    if (typeof MediaRecorder === 'undefined') throw new Error('Live sample capture is not supported')

    const destination = context.createMediaStreamDestination()
    this.deckGains[deck]!.connect(destination)
    const deckState = this.getDeckState(deck)
    const durationMs = Math.max(250, bars * 4 * (60 / Math.max(1, deckState.bpm * deckState.pitch)) * 1000)
    try {
      const chunks: Blob[] = []
      const recorder = new MediaRecorder(destination.stream)
      await new Promise<void>((resolve, reject) => {
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data)
        }
        recorder.onerror = () => reject(new Error('Live sample capture failed'))
        recorder.onstop = () => resolve()
        recorder.start()
        window.setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop()
        }, durationMs)
      })
      if (!chunks.length) throw new Error('No audio was captured from the selected deck')
      const encoded = await new Blob(chunks).arrayBuffer()
      this.samplerBuffers[slot] = await context.decodeAudioData(encoded)
    } finally {
      this.deckGains[deck]!.disconnect(destination)
      destination.disconnect()
    }
  }

  // ============ FX ============

  setFX(deck: DeckId, fx: FXType, enabled: boolean): void {
    this.fxState[deck][fx].enabled = enabled
    this.updateFXGains(deck)
    this.notify()
  }

  setFXDryWet(deck: DeckId, fx: FXType, value: number): void {
    const dryWet = Math.max(0, Math.min(1, value))
    this.fxState[deck][fx].dryWet = dryWet
    this.updateFXGains(deck)
  }

  private updateFXGains(deck: DeckId): void {
    if (!this.audioCtx) return

    for (const fx of ['ECHO', 'REVERB', 'FLANGER', 'STEM'] as const) {
      const state = this.fxState[deck][fx]
      const shouldConnect = state.enabled && state.dryWet > 0
      if (shouldConnect !== this.fxGraphConnected[deck][fx]) {
        this.setFXGraphConnection(deck, fx, shouldConnect)
      }

      const mixGain = fx === 'ECHO'
        ? this.echoMixGains[deck]
        : fx === 'REVERB'
          ? this.reverbMixGains[deck]
          : fx === 'FLANGER'
            ? this.flangerMixGains[deck]
            : this.stemMixGains[deck]
      if (mixGain) this.smoothParam(mixGain.gain, shouldConnect ? state.dryWet : 0)
    }
  }

  private setFXGraphConnection(deck: DeckId, fx: FXType, connected: boolean): void {
    const source = this.filters[deck]
    if (!source) return

    if (fx === 'ECHO') {
      const delay = this.echoDelays[deck]
      const feedback = this.echoFeedbackGains[deck]
      const mix = this.echoMixGains[deck]
      if (!delay || !feedback || !mix) return
      if (connected) {
        source.connect(delay)
        delay.connect(feedback)
        feedback.connect(delay)
        delay.connect(mix)
      } else {
        source.disconnect(delay)
        delay.disconnect(feedback)
        feedback.disconnect(delay)
        delay.disconnect(mix)
      }
    } else if (fx === 'REVERB') {
      const delay = this.reverbDelays[deck]
      const feedback = this.reverbFeedbackGains[deck]
      const mix = this.reverbMixGains[deck]
      if (!delay || !feedback || !mix) return
      if (connected) {
        source.connect(delay)
        delay.connect(feedback)
        feedback.connect(delay)
        delay.connect(mix)
      } else {
        source.disconnect(delay)
        delay.disconnect(feedback)
        feedback.disconnect(delay)
        delay.disconnect(mix)
      }
    } else if (fx === 'FLANGER') {
      const filter = this.flangerFilters[deck]
      const mix = this.flangerMixGains[deck]
      if (!filter || !mix) return
      if (connected) {
        source.connect(filter)
        filter.connect(mix)
      } else {
        source.disconnect(filter)
        filter.disconnect(mix)
      }
    } else {
      const filter = this.stemFilters[deck]
      const mix = this.stemMixGains[deck]
      if (!filter || !mix) return
      if (connected) {
        source.connect(filter)
        filter.connect(mix)
      } else {
        source.disconnect(filter)
        filter.disconnect(mix)
      }
    }

    this.fxGraphConnected[deck][fx] = connected
  }

  // ============ MASTER RECORDER ============

  async startRecording(): Promise<void> {
    await this.resume()
    if (!this.masterDestination) throw new Error('Master destination not initialised')
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') return

    this.recordedChunks = []
    this.mediaRecorder = new MediaRecorder(this.masterDestination.stream, {
      mimeType: 'audio/webm;codecs=opus',
    })

    this.mediaRecorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) {
        this.recordedChunks.push(e.data)
      }
    }

    return new Promise<void>((resolve, reject) => {
      this.mediaRecorder!.onstart = () => resolve()
      this.mediaRecorder!.onerror = (e) => reject(e)
      this.mediaRecorder!.start()
    })
  }

  stopRecording(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        return reject(new Error('Not recording'))
      }
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: 'audio/webm' })
        this.recordedChunks = []
        this.mediaRecorder = null
        resolve(blob)
      }
      this.mediaRecorder.onerror = (e) => reject(e)
      this.mediaRecorder.stop()
    })
  }

  isRecording(): boolean {
    return this.mediaRecorder ? this.mediaRecorder.state === 'recording' : false
  }
}

export const audioEngine = new AudioEngine()