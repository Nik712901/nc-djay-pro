import { useState } from 'react'
import { X } from 'lucide-react'

export type SkinId = 'dark' | 'light' | 'neon-acid' | 'cyber-neon' | 'gold-luxury' | 'club-crimson'

export interface AppSettings {
  skin: SkinId
  masterVolume: number
  splitOutput: boolean
  startOnLoad: boolean
  resetOnLoad: boolean
  resetNeuralMix: boolean
  platterProtection: boolean
  syncMode: string
  pitchRange: number
  invertSliders: boolean
  startLatency: number
  stopLatency: number
  faderStart: boolean
  crossfaderCurve: string
  eqType: string
  filterResonance: number
  autoGain: boolean
  monoOutput: boolean
  limiter: boolean
  headroom: number
  transitionStyle: string
  transitionDuration: number
  adjustTempo: boolean
  trackOutroLoop: boolean
  bpmAnalysis: boolean
  keyFormat: string
  colorWaveforms: boolean
  autoplayCue: boolean
  quantizeLoops: boolean
  recordingFormat: string
  crossfaderCutMode: boolean
  invertCrossfader: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  skin: 'dark',
  masterVolume: 1,
  splitOutput: false,
  startOnLoad: false,
  resetOnLoad: false,
  resetNeuralMix: false,
  platterProtection: true,
  syncMode: 'Manuale',
  pitchRange: 16,
  invertSliders: false,
  startLatency: 0,
  stopLatency: 0,
  faderStart: false,
  crossfaderCurve: 'Predefinito',
  eqType: 'Classico',
  filterResonance: 1,
  autoGain: false,
  monoOutput: false,
  limiter: true,
  headroom: -3,
  transitionStyle: 'Sfumatura',
  transitionDuration: 12,
  adjustTempo: true,
  trackOutroLoop: false,
  bpmAnalysis: true,
  keyFormat: 'Camelot',
  colorWaveforms: true,
  autoplayCue: false,
  quantizeLoops: true,
  recordingFormat: 'WebM',
  crossfaderCutMode: false,
  invertCrossfader: false,
}

export const SKINS: ReadonlyArray<{ id: SkinId; label: string; colors: string }> = [
  { id: 'dark', label: 'Scuro', colors: '#0a84ff · #D4AF37' },
  { id: 'light', label: 'Chiaro', colors: '#0a84ff · #D4AF37' },
  { id: 'neon-acid', label: 'Neon Acid', colors: '#39FF14 · #FFFF00' },
  { id: 'cyber-neon', label: 'Cyber Neon', colors: '#00F0FF · #FF00AA' },
  { id: 'gold-luxury', label: 'Gold Luxury', colors: '#FFD700 · #FF8C00' },
  { id: 'club-crimson', label: 'Club Crimson', colors: '#FF1E1E · #FF6B00' },
]

interface SettingsModalProps {
  settings: AppSettings
  masterVolume: number
  midiStatus: string
  onChange: (settings: AppSettings) => void
  onMasterVolume: (volume: number) => void
  onScanMidi: () => void
  onClose: () => void
}

type SettingsTab = 'Generale' | 'Suono' | 'Automix' | 'Libreria' | 'Avanzato' | 'Dispositivi MIDI'
type SettingsField = {
  key: keyof AppSettings
  label: string
  kind: 'toggle' | 'select' | 'range'
  options?: string[]
  min?: number
  max?: number
  unit?: string
}

const TABS: SettingsTab[] = ['Generale', 'Suono', 'Automix', 'Libreria', 'Avanzato', 'Dispositivi MIDI']
const FIELDS: Record<SettingsTab, SettingsField[]> = {
  Generale: [
    { key: 'startOnLoad', label: 'Inizia riproduzione al caricamento', kind: 'toggle' },
    { key: 'resetOnLoad', label: 'Azzera EQ, FX e tempo al caricamento', kind: 'toggle' },
    { key: 'resetNeuralMix', label: 'Reimposta Neural Mix', kind: 'toggle' },
    { key: 'platterProtection', label: 'Protezione piatto attiva', kind: 'toggle' },
    { key: 'syncMode', label: 'Modalità Sync', kind: 'select', options: ['Manuale', 'Automatica'] },
    { key: 'pitchRange', label: 'Gamma Tempo Pitch', kind: 'range', min: 4, max: 75, unit: '%' },
    { key: 'invertSliders', label: 'Inverti slider', kind: 'toggle' },
    { key: 'startLatency', label: 'Latenza avvio', kind: 'range', min: 0, max: 3, unit: 's' },
    { key: 'stopLatency', label: 'Latenza arresto', kind: 'range', min: 0, max: 3, unit: 's' },
    { key: 'faderStart', label: 'Fader Start', kind: 'toggle' },
  ],
  Suono: [
    { key: 'crossfaderCurve', label: 'Curva crossfader', kind: 'select', options: ['Predefinito', 'Lineare', 'Constant Power', 'Attenuato', 'Cut'] },
    { key: 'eqType', label: 'Tipo EQ', kind: 'select', options: ['Classico', 'Isolator'] },
    { key: 'filterResonance', label: 'Risonanza filtro', kind: 'range', min: 0, max: 10 },
    { key: 'autoGain', label: 'Auto Gain', kind: 'toggle' },
    { key: 'monoOutput', label: 'Uscita mono', kind: 'toggle' },
    { key: 'limiter', label: 'Limitatore audio', kind: 'toggle' },
    { key: 'headroom', label: 'Headroom', kind: 'range', min: -12, max: 0, unit: ' dB' },
  ],
  Automix: [
    { key: 'transitionStyle', label: 'Stile transizione', kind: 'select', options: ['Sfumatura', 'Filter', 'Echo', 'Cut'] },
    { key: 'transitionDuration', label: 'Durata transizione', kind: 'range', min: 4, max: 16, unit: 's' },
    { key: 'adjustTempo', label: 'Regola tempo', kind: 'toggle' },
    { key: 'trackOutroLoop', label: 'Loop coda brani', kind: 'toggle' },
  ],
  Libreria: [
    { key: 'bpmAnalysis', label: 'Analisi BPM', kind: 'toggle' },
    { key: 'keyFormat', label: 'Formato chiave', kind: 'select', options: ['Camelot', 'Musicale', 'Open Key'] },
    { key: 'colorWaveforms', label: 'Colora forme d’onda', kind: 'toggle' },
  ],
  Avanzato: [
    { key: 'autoplayCue', label: 'Auto-play cue point', kind: 'toggle' },
    { key: 'quantizeLoops', label: 'Quantizza loop sul beat', kind: 'toggle' },
    { key: 'recordingFormat', label: 'Formato registrazione', kind: 'select', options: ['WAV', 'WebM'] },
  ],
  'Dispositivi MIDI': [
    { key: 'crossfaderCutMode', label: 'Modalità taglio crossfader', kind: 'toggle' },
    { key: 'invertCrossfader', label: 'Inverti crossfader', kind: 'toggle' },
  ],
}

export function loadSavedSettings(): AppSettings {
  try {
    const stored = window.localStorage.getItem('nc-djay-settings-v1')
    if (!stored) return DEFAULT_SETTINGS
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_SETTINGS
    return { ...DEFAULT_SETTINGS, ...parsed } as AppSettings
  } catch (error) {
    console.error('Unable to load saved settings', error)
    return DEFAULT_SETTINGS
  }
}

export function SettingsModal({
  settings,
  masterVolume,
  midiStatus,
  onChange,
  onMasterVolume,
  onScanMidi,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('Generale')
  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value })
  }
  const updateField = (field: SettingsField, value: boolean | number | string) => {
    onChange({ ...settings, [field.key]: value })
  }

  return (
    <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="settings-dialog settings-dialog-complete" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
        <header className="settings-fixed-header">
          <div className="settings-title-row">
            <h2 id="settings-heading">Impostazioni</h2>
            <button type="button" aria-label="Chiudi impostazioni" onClick={onClose}><X size={18} /></button>
          </div>
          <div className="settings-header-controls">
            <label className="settings-master-volume">
              <span>Volume Principale</span>
              <input
                type="range"
                min="0"
                max="2"
                step="any"
                value={masterVolume}
                onChange={(event) => onMasterVolume(Number(event.target.value))}
                aria-label="Volume Principale"
              />
              <output>{Math.round(masterVolume * 100)}%</output>
            </label>
            <label className="settings-split-toggle">
              <input type="checkbox" checked={settings.splitOutput} onChange={(event) => updateSetting('splitOutput', event.target.checked)} />
              Split Output
            </label>
            <label className="settings-skin-select">
              <span>Skin / Temi</span>
              <select value={settings.skin} onChange={(event) => updateSetting('skin', event.target.value as SkinId)}>
                {SKINS.map((skin) => <option key={skin.id} value={skin.id}>{skin.label}</option>)}
              </select>
            </label>
            <details className="settings-privacy">
              <summary>Privacy &amp; GDPR</summary>
              <p>I file audio selezionati restano nel browser sul dispositivo. Le impostazioni e la skin sono salvate localmente in questo browser.</p>
            </details>
          </div>
          <nav className="settings-tabs" aria-label="Categorie impostazioni">
            {TABS.map((tab) => (
              <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)}>
                {tab}
              </button>
            ))}
          </nav>
        </header>

        <div className="settings-body" role="tabpanel" aria-label={activeTab}>
          <div className="settings-fields">
            {FIELDS[activeTab].map((field) => (
              <label className="settings-field" key={field.key}>
                <span>{field.label}</span>
                {field.kind === 'toggle' ? (
                  <input
                    type="checkbox"
                    checked={Boolean(settings[field.key])}
                    onChange={(event) => updateField(field, event.target.checked)}
                  />
                ) : field.kind === 'select' ? (
                  <select value={String(settings[field.key])} onChange={(event) => updateField(field, event.target.value)}>
                    {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : (
                  <span className="settings-range">
                    <input
                      type="range"
                      min={field.min}
                      max={field.max}
                      step="any"
                      value={Number(settings[field.key])}
                      onChange={(event) => updateField(field, Number(event.target.value))}
                    />
                    <output>{Number(settings[field.key])}{field.unit ?? ''}</output>
                  </span>
                )}
              </label>
            ))}
            {activeTab === 'Dispositivi MIDI' && (
              <div className="settings-midi-scan">
                <button type="button" onClick={onScanMidi}>Scansiona dispositivi MIDI</button>
                <span role="status">{midiStatus}</span>
              </div>
            )}
          </div>
          {activeTab === 'Generale' && (
            <p className="settings-note">La protezione piatto limita l’avvio accidentale dello scratch; il controllo Play/Pausa centrale resta sempre disponibile.</p>
          )}
        </div>
      </section>
    </div>
  )
}
