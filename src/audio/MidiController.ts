import { audioEngine } from './AudioEngine'

type MIDIMessage = {
  command: number
  note: number
  velocity: number
}

type DeckControl =
  | 'PLAY_PAUSE'
  | 'CROSSFADER'
  | 'VOLUME'
  | 'EQ_LOW'
  | 'EQ_MID'
  | 'EQ_HIGH'
  | 'JOG_WHEEL'

interface MIDIControllerOptions {
  onMessage: (message: MIDIMessage, control: DeckControl) => void
  onConnectionChange: (connected: boolean) => void
}

export class MidiController {
  private static instance: MidiController | null = null
  private midiAccess: MIDIAccess | null = null
  private port: MIDIInput | null = null
  private connected = false
  private options: MIDIControllerOptions
  private connectionPoll: ReturnType<typeof setInterval> | null = null

  private constructor(options: MIDIControllerOptions) {
    this.options = options
    this.init()
  }

  public static getInstance(options: MIDIControllerOptions): MidiController {
    if (!MidiController.instance) MidiController.instance = new MidiController(options)
    return MidiController.instance
  }

  public getConnected(): boolean {
    return this.connected
  }

  private init(): void {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      this.options.onConnectionChange(false)
      return
    }

    navigator.requestMIDIAccess({ sysex: false }).then((access) => {
      this.midiAccess = access
      this.setupMIDIHandlers()
      this.updateConnectionState()
      this.connectionPoll = setInterval(() => this.updateConnectionState(), 1000)
    }).catch((error: unknown) => {
      console.error('MIDI Access error:', error)
      this.options.onConnectionChange(false)
    })
  }

  private updateConnectionState(): void {
    if (!this.midiAccess) return
    const hasInput = this.midiAccess.inputs.size > 0
    this.connected = hasInput
    this.options.onConnectionChange(hasInput)
    this.showConnectionIndicator(hasInput)
  }

  private showConnectionIndicator(connected: boolean): void {
    document.dispatchEvent(new CustomEvent('midi-connection-change', { detail: { connected } }))
  }

  private setupMIDIHandlers(): void {
    if (!this.midiAccess) return

    const inputs = Array.from(this.midiAccess.inputs.values())
    this.port = inputs[0] ?? null
    if (this.port) this.port.onmidimessage = (event) => this.handleMIDIMessage(event)

    this.midiAccess.onstatechange = (event: MIDIConnectionEvent) => {
      if (event.port?.type === 'input') {
        this.setupMIDIHandlers()
        this.updateConnectionState()
      }
    }
  }

  private handleMIDIMessage(event: MIDIMessageEvent): void {
    const data = event.data
    if (!data || data.length < 2) return

    const command = data[0] & 0xf0
    const note = data[1]
    const velocity = data.length > 2 ? data[2] : 0
    let control: DeckControl | null = null

    if (command === 0x90 || command === 0x80) {
      if (note === 36 && (command === 0x80 || velocity > 0)) {
        control = 'PLAY_PAUSE'
      }
    } else if (command === 0xb0) {
      const value = velocity / 127
      if (note === 21 || note === 16) {
        control = 'CROSSFADER'
        audioEngine.setCrossfader(value)
      } else if (note === 7) {
        control = 'VOLUME'
        audioEngine.setMasterVolume(value)
      } else {
        const eqControls: Record<number, { control: DeckControl; band: 'low' | 'mid' | 'high' }> = {
          24: { control: 'EQ_LOW', band: 'low' },
          25: { control: 'EQ_MID', band: 'mid' },
          26: { control: 'EQ_HIGH', band: 'high' },
          27: { control: 'EQ_LOW', band: 'low' },
          28: { control: 'EQ_MID', band: 'mid' },
          29: { control: 'EQ_HIGH', band: 'high' },
          30: { control: 'EQ_LOW', band: 'low' },
          31: { control: 'EQ_MID', band: 'mid' },
          32: { control: 'EQ_HIGH', band: 'high' },
        }
        const eq = eqControls[note]
        if (eq) {
          control = eq.control
          audioEngine.setEQ('A', eq.band, (value - 0.5) * 24)
        }
      }
    } else if (command === 0xe0 && data.length > 2) {
      control = 'JOG_WHEEL'
      const bend = (note | (velocity << 7)) - 8192
      audioEngine.setPitch('A', 1 + bend / 40960)
    }

    if (control) {
      this.options.onMessage({ command, note, velocity }, control)
    }
  }

  public dispose(): void {
    if (this.port) this.port.onmidimessage = null
    if (this.midiAccess) {
      this.midiAccess.onstatechange = null
      for (const input of this.midiAccess.inputs.values()) input.onmidimessage = null
      this.midiAccess = null
    }
    if (this.connectionPoll !== null) clearInterval(this.connectionPoll)
    this.connectionPoll = null
    this.port = null
    this.connected = false
    this.options.onConnectionChange(false)
    MidiController.instance = null
  }
}

export const midiController = MidiController.getInstance({
  onMessage: (message, control) => {
    console.log('MIDI Message:', message, 'Control:', control)
  },
  onConnectionChange: (connected) => {
    document.dispatchEvent(new CustomEvent('midi-connection-change', { detail: { connected } }))
  },
})
