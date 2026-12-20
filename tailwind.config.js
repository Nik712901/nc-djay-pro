/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        deck: {
          a: '#00d4ff', // Cyan for Deck A
          b: '#ff6b35', // Orange/Red for Deck B
        },
        djay: {
          bg: '#0a0a0a',
          surface: '#1a1a1a',
          surfaceHover: '#2a2a2a',
          neon: '#00d4ff',
          accent: '#ff6b35',
        },
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['SF Mono', 'monospace'],
      },
      animation: {
        'spin-slow': 'spin 4s linear infinite',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
}