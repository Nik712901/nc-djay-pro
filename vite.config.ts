import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Percorsi relativi: obbligatorio per Electron (file://) e Capacitor (capacitor://)
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    open: true,
    watch: {
      // Gli artefatti Electron non devono essere osservati da Vite: i file exe
      // bloccati da Windows possono altrimenti interrompere il server con EBUSY.
      ignored: ['**/release/**', '**/build/**', '**/dist/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})