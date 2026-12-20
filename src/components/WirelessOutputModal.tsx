import { useCallback, useEffect, useState } from 'react'
import { Cast, RefreshCw, X } from 'lucide-react'
import { audioEngine } from '../audio/AudioEngine'
import { openStageDisplay } from './stageSync'

interface WirelessOutputModalProps {
  open: boolean
  onClose: () => void
}

export function WirelessOutputModal({ open, onClose }: WirelessOutputModalProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedDevice, setSelectedDevice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setError('Questo browser non permette di elencare i dispositivi audio.')
      return
    }
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices()
      setDevices(allDevices.filter((device) => device.kind === 'audiooutput'))
      setError(null)
    } catch (deviceError) {
      console.error('Unable to enumerate audio output devices', deviceError)
      setError('Impossibile leggere i dispositivi audio disponibili.')
    }
  }, [])

  useEffect(() => {
    if (!open) return
    void refreshDevices()
    const handleDeviceChange = () => { void refreshDevices() }
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange)
  }, [open, refreshDevices])

  if (!open) return null

  const selectOutput = async (deviceId: string) => {
    setSelectedDevice(deviceId)
    setBusy(true)
    try {
      await audioEngine.setOutputDevice(deviceId)
      setError(null)
    } catch (selectError) {
      console.error('Unable to change audio output device', selectError)
      setError(selectError instanceof Error ? selectError.message : 'Impossibile cambiare l’uscita audio.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="feature-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="feature-modal wireless-modal" role="dialog" aria-modal="true" aria-labelledby="wireless-title">
        <header className="feature-modal-header">
          <div><Cast size={19} /><div><h2 id="wireless-title">WIRELESS / TV</h2><p>Uscita audio e schermo esterno</p></div></div>
          <button type="button" className="feature-modal-close" aria-label="Chiudi Uscita Wireless" onClick={onClose}><X size={18} /></button>
        </header>
        <section className="wireless-section">
          <h3>USCITA AUDIO</h3>
          <p>Indirizza il mix Web Audio a una cassa Bluetooth, soundbar o uscita TV rilevata dal browser.</p>
          <div className="wireless-device-row">
            <select aria-label="Dispositivo di uscita audio" value={selectedDevice} disabled={busy} onChange={(event) => void selectOutput(event.target.value)}>
              <option value="">Uscita predefinita</option>
              {devices.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Dispositivo audio ${index + 1}`}</option>)}
            </select>
            <button type="button" className="feature-icon-button" aria-label="Aggiorna dispositivi audio" onClick={() => void refreshDevices()}><RefreshCw size={16} /></button>
          </div>
          <small>{busy ? 'Cambio uscita…' : `${devices.length} dispositivo/i di uscita rilevato/i`}</small>
        </section>
        <section className="wireless-section">
          <h3>SCHERMO ESTERNO</h3>
          <p>Apri una finestra di palco sincronizzata in tempo reale con i testi Karaoke per Smart TV o proiettore.</p>
          <button type="button" className="wireless-tv-button" onClick={() => {
            const popup = openStageDisplay()
            if (!popup) setError('Il browser ha bloccato la finestra TV. Consenti i popup per questo sito e riprova.')
            else setError(null)
          }}><Cast size={17} /> APRI SCHERMO TV / PROIETTORE</button>
        </section>
        <p className="feature-note">La selezione audio senza cavi dipende dal supporto AudioContext.setSinkId del browser; la finestra TV richiede che il dispositivo riceva questa pagina via browser o screen mirroring.</p>
        {error && <p className="feature-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
