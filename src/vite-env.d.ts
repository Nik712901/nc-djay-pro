/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TARGET?: 'phone' | 'tablet' | 'desktop'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}