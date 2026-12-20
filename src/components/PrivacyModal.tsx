import { useState } from 'react'

interface PrivacyModalProps {
  onAccept: () => Promise<void>
  error?: string | null
}

export function PrivacyModal({ onAccept, error }: PrivacyModalProps) {
  const [busy, setBusy] = useState(false)

  const handleAccept = async () => {
    setBusy(true)
    try {
      await onAccept()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-title"
        className="w-full max-w-xl rounded-2xl border border-[#D4AF37]/30 bg-zinc-950 p-6 shadow-[0_0_60px_rgba(212,175,55,0.12)] sm:p-9"
      >
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.28em] text-[#D4AF37]">dj.ncay · Privacy</p>
        <h1 id="privacy-title" className="mb-5 text-2xl font-semibold text-white sm:text-3xl">
          Privacy &amp; GDPR
        </h1>
        <div className="space-y-4 text-sm leading-6 text-zinc-300">
          <p>
            I file audio che selezioni vengono elaborati esclusivamente nel browser sul tuo dispositivo.
            Questa applicazione non li carica su server esterni.
          </p>
          <p>
            L’elaborazione locale è progettata in coerenza con i principi di minimizzazione e protezione
            dei dati del Regolamento UE 2016/679 (GDPR). Il consenso viene memorizzato in questo browser
            per evitare di ripresentare questa informativa.
          </p>
          <p className="text-xs text-zinc-500">
            Se cancelli i dati del sito o cambi browser, ti verrà chiesto nuovamente il consenso.
          </p>
        </div>
        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-300">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleAccept()}
          className="mt-7 w-full rounded-lg bg-[#D4AF37] px-5 py-3 text-sm font-bold text-black transition-colors hover:bg-[#f1d36b] disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? 'Inizializzazione audio…' : 'Accetta e Entra in Console'}
        </button>
      </section>
    </main>
  )
}
