import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sampleRate = 44100
const outputDirectories = [
  join(root, 'Campioni', 'One-Shot'),
  join(root, 'Campioni', 'Loops'),
]
const publicDirectories = [
  join(root, 'public', 'Campioni', 'One-Shot'),
  join(root, 'public', 'Campioni', 'Loops'),
]

for (const directory of [...outputDirectories, ...publicDirectories]) mkdirSync(directory, { recursive: true })

function randomGenerator(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000 * 2 - 1
  }
}

function makeWav(left, right) {
  const frameCount = Math.min(left.length, right.length)
  const dataSize = frameCount * 4
  const wav = Buffer.allocUnsafe(44 + dataSize)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataSize, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 4, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(dataSize, 40)

  let peak = 0
  for (let frame = 0; frame < frameCount; frame++) {
    peak = Math.max(peak, Math.abs(left[frame]), Math.abs(right[frame]))
  }
  const normalization = peak > 0.92 ? 0.92 / peak : 1
  for (let frame = 0; frame < frameCount; frame++) {
    const offset = 44 + frame * 4
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[frame] * normalization)) * 32767), offset)
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[frame] * normalization)) * 32767), offset + 2)
  }
  return wav
}

function saveWav(category, name, left, right) {
  const filename = `${name}.wav`
  const diskPath = join(root, 'Campioni', category, filename)
  const publicPath = join(root, 'public', 'Campioni', category, filename)
  writeFileSync(diskPath, makeWav(left, right))
  copyFileSync(diskPath, publicPath)
}

function renderOneShot(kind, duration, seed) {
  const frameCount = Math.ceil(duration * sampleRate)
  const left = new Float32Array(frameCount)
  const right = new Float32Array(frameCount)
  const noise = randomGenerator(seed)
  let phase = 0

  for (let frame = 0; frame < frameCount; frame++) {
    const time = frame / sampleRate
    const progress = time / duration
    let sample = 0
    if (kind === 'horn') {
      const envelope = Math.min(1, time * 90) * Math.exp(-time * 1.5)
      sample = (Math.sin(2 * Math.PI * 440 * time) + Math.sin(2 * Math.PI * 554.37 * time) + Math.sin(2 * Math.PI * 659.25 * time)) * envelope / 3
    } else if (kind === 'siren') {
      const frequency = 520 + 420 * Math.sin(2 * Math.PI * 1.8 * time)
      phase += 2 * Math.PI * frequency / sampleRate
      sample = Math.sin(phase) * Math.exp(-time * 1.2)
    } else if (kind === 'laser') {
      const frequency = 1500 * Math.exp(-time * 13) + 70
      phase += 2 * Math.PI * frequency / sampleRate
      sample = Math.sin(phase) * Math.exp(-time * 5)
    } else if (kind === 'sub') {
      const frequency = 150 * Math.exp(-time * 5) + 32
      phase += 2 * Math.PI * frequency / sampleRate
      sample = Math.sin(phase) * Math.exp(-time * 2.8)
    } else if (kind === 'scratch') {
      const frequency = 240 + 900 * Math.abs(Math.sin(2 * Math.PI * 7 * time))
      phase += 2 * Math.PI * frequency / sampleRate
      sample = (Math.sin(phase) * 0.7 + noise() * 0.3) * Math.exp(-time * 3)
    } else if (kind === 'backspin') {
      const frequency = 1200 * Math.pow(1 - progress, 2) + 45
      phase += 2 * Math.PI * frequency / sampleRate
      sample = (Math.sin(phase) * 0.45 + noise() * 0.55) * Math.pow(1 - progress, 1.4)
    } else if (kind === 'vocal') {
      const envelope = Math.min(1, time * 25) * Math.exp(-time * 2.8)
      sample = (Math.sin(2 * Math.PI * 700 * time) + 0.55 * Math.sin(2 * Math.PI * 1100 * time) + 0.35 * Math.sin(2 * Math.PI * 2400 * time)) * envelope / 1.9
    } else if (kind === 'yeah') {
      const envelope = Math.min(1, time * 35) * Math.exp(-time * 3)
      const pitch = 360 + 150 * Math.sin(Math.PI * Math.min(1, progress))
      phase += 2 * Math.PI * pitch / sampleRate
      sample = (Math.sin(phase) + 0.4 * Math.sin(phase * 2.8)) * envelope * 0.55
    } else if (kind === 'kick') {
      const frequency = 44 + 115 * Math.exp(-time * 23)
      phase += 2 * Math.PI * frequency / sampleRate
      sample = Math.sin(phase) * Math.exp(-time * 10) + noise() * Math.exp(-time * 100) * 0.1
    } else if (kind === 'snare') {
      sample = (noise() * 0.72 + Math.sin(2 * Math.PI * 185 * time) * 0.28) * Math.exp(-time * 13)
    } else if (kind === 'hat') {
      sample = noise() * Math.exp(-time * 8) * (1 - Math.exp(-time * 140))
    } else if (kind === 'crash') {
      sample = noise() * Math.exp(-time * 1.8) * (0.4 + 0.6 * Math.sin(Math.PI * progress))
    } else if (kind === 'chord') {
      const envelope = Math.min(1, time * 45) * Math.exp(-time * 1.8)
      sample = (Math.sin(2 * Math.PI * 220 * time) + Math.sin(2 * Math.PI * 261.63 * time) + Math.sin(2 * Math.PI * 329.63 * time)) * envelope / 3
    } else if (kind === 'riser') {
      const frequency = 180 + progress * progress * 5200
      phase += 2 * Math.PI * frequency / sampleRate
      sample = (Math.sin(phase) * 0.55 + noise() * 0.45) * progress * progress
    }

    const pan = 0.82 + 0.18 * Math.sin(2 * Math.PI * time * 0.7)
    left[frame] = sample * pan
    right[frame] = sample * (1.8 - pan)
  }
  return { left, right }
}

const oneShots = [
  ['Air-Horn-Classic', 'horn', 1.35],
  ['Dub-Siren', 'siren', 2.8],
  ['Laser-Zap', 'laser', 0.8],
  ['Sub-Drop-808', 'sub', 2.2],
  ['Vinyl-Scratch-Chirp', 'scratch', 0.75],
  ['Vinyl-Backspin', 'backspin', 2.4],
  ['Vocal-Formant-Ahh', 'vocal', 1.8],
  ['Vocal-Formant-Yeah', 'yeah', 1.1],
  ['Club-Kick-909', 'kick', 0.65],
  ['Snare-Punch', 'snare', 0.75],
  ['HiHat-Open', 'hat', 0.9],
  ['Crash-Cymbal', 'crash', 2.6],
  ['House-Chord-Minor', 'chord', 1.2],
  ['Riser-Sweep-Up', 'riser', 3.2],
]

for (let index = 0; index < oneShots.length; index++) {
  const [name, kind, duration] = oneShots[index]
  const sample = renderOneShot(kind, duration, index + 1)
  saveWav('One-Shot', name, sample.left, sample.right)
}

function renderVoice(targetLeft, targetRight, beat, bpm, voice, level, seed, duration = 0.32, note = 55) {
  const start = Math.round(beat * 60 / bpm * sampleRate)
  const length = Math.min(Math.ceil(duration * sampleRate), targetLeft.length - start)
  if (length <= 0) return
  const noise = randomGenerator(seed)
  let phase = 0
  let lowNoise = 0

  for (let offset = 0; offset < length; offset++) {
    const time = offset / sampleRate
    const progress = time / duration
    let value = 0
    if (voice === 'kick') {
      const frequency = 42 + 125 * Math.exp(-time * 24)
      phase += 2 * Math.PI * frequency / sampleRate
      value = (Math.sin(phase) + noise() * Math.exp(-time * 115) * 0.12) * Math.exp(-time * 9.5)
    } else if (voice === 'snare' || voice === 'clap') {
      const burst = voice === 'clap' ? Math.exp(-time * 24) * (0.65 + 0.35 * Math.cos(2 * Math.PI * 19 * time)) : Math.exp(-time * 12)
      phase += 2 * Math.PI * 190 / sampleRate
      value = (noise() * 0.78 + Math.sin(phase) * 0.22) * burst
    } else if (voice === 'hat' || voice === 'shaker') {
      const decay = voice === 'hat' ? 22 : 14
      value = noise() * Math.exp(-time * decay) * (1 - Math.exp(-time * 130))
    } else if (voice === 'openhat') {
      value = noise() * Math.exp(-time * 5.2) * (1 - Math.exp(-time * 100))
    } else if (voice === 'bass' || voice === 'acid' || voice === 'sub') {
      const frequency = note * (voice === 'acid' ? 1 + 0.28 * Math.exp(-time * 10) : 1)
      phase += 2 * Math.PI * frequency / sampleRate
      const saw = 2 * (phase / (2 * Math.PI) - Math.floor(phase / (2 * Math.PI) + 0.5))
      const envelope = voice === 'sub' ? Math.exp(-time * 4) : Math.exp(-time * 2.2)
      value = (voice === 'sub' ? Math.sin(phase) : saw * 0.65 + Math.sin(phase) * 0.35) * envelope
    } else if (voice === 'tom' || voice === 'conga') {
      const frequency = (voice === 'tom' ? 180 : 260) * Math.exp(-time * 5) + 55
      phase += 2 * Math.PI * frequency / sampleRate
      value = Math.sin(phase) * Math.exp(-time * (voice === 'tom' ? 8 : 13))
    } else if (voice === 'ride') {
      lowNoise += 0.08 * (noise() - lowNoise)
      value = (noise() - lowNoise) * Math.exp(-time * 4.5)
    } else if (voice === 'chord') {
      phase += 2 * Math.PI * note / sampleRate
      value = (Math.sin(phase) + Math.sin(phase * 1.25) + Math.sin(phase * 1.5)) / 3 * Math.exp(-time * 2.4)
    } else if (voice === 'pluck') {
      phase += 2 * Math.PI * note / sampleRate
      value = (Math.sin(phase) + 0.35 * Math.sin(phase * 2)) * Math.exp(-time * 7)
    } else if (voice === 'bell') {
      phase += 2 * Math.PI * note / sampleRate
      value = (Math.sin(phase) + 0.5 * Math.sin(phase * 2.76)) * Math.exp(-time * 3.5)
    } else if (voice === 'riser') {
      const frequency = 220 + progress * 2400
      phase += 2 * Math.PI * frequency / sampleRate
      value = Math.sin(phase) * progress * Math.exp(-time * 0.3)
    }

    const pan = 0.85 + 0.15 * Math.sin(2 * Math.PI * time * 1.1 + seed)
    targetLeft[start + offset] += value * level * pan
    targetRight[start + offset] += value * level * (1.7 - pan)
  }
}

function renderLoop(bpm, style) {
  const beats = 16
  const frameCount = Math.round(beats * 60 / bpm * sampleRate)
  const left = new Float32Array(frameCount)
  const right = new Float32Array(frameCount)
  let seed = bpm * 31
  const add = (beat, voice, level, note, duration) => {
    renderVoice(left, right, beat, bpm, voice, level, seed++, duration, note)
  }

  for (let beat = 0; beat < beats; beat++) {
    if (style === 'house' || style === 'techhouse' || style === 'techno' || style === 'acid') add(beat, 'kick', style === 'techno' ? 0.36 : 0.32, 52, 0.45)
    if (style === 'hiphop' && [0, 2.5, 4, 6.5, 8, 10.5, 12, 14.5].includes(beat)) add(beat, 'kick', 0.36, 48, 0.48)
    if (style === 'trap' && [0, 2.5, 4, 7, 8, 10.5, 12, 14].includes(beat)) add(beat, 'kick', 0.38, 45, 0.65)
    if (style === 'reggaeton' && [0, 3, 4, 7, 8, 11, 12, 15].includes(beat)) add(beat, 'kick', 0.34, 52, 0.4)
    if (style === 'afro' && [0, 4, 8, 12].includes(beat)) add(beat, 'kick', 0.33, 54, 0.4)
  }

  if (style === 'house' || style === 'techhouse' || style === 'techno' || style === 'acid') {
    for (let beat = 1; beat < beats; beat += 2) add(beat, style === 'techno' ? 'clap' : 'snare', 0.17, 180, 0.24)
  } else if (style === 'hiphop') {
    for (let beat = 1; beat < beats; beat += 2) add(beat, 'snare', 0.28, 180, 0.28)
  } else if (style === 'trap') {
    for (let beat = 2; beat < beats; beat += 4) add(beat, 'snare', 0.3, 185, 0.25)
  } else if (style === 'reggaeton') {
    for (let beat = 1; beat < beats; beat += 2) add(beat, 'clap', 0.23, 190, 0.22)
  } else if (style === 'afro') {
    for (let beat = 2; beat < beats; beat += 4) add(beat, 'clap', 0.22, 185, 0.25)
  }

  const subdivision = style === 'trap' ? 0.25 : 0.5
  for (let beat = subdivision / 2; beat < beats; beat += subdivision) {
    const level = style === 'trap' && Math.round(beat * 4) % 4 === 3 ? 0.18 : 0.11
    add(beat, style === 'afro' ? 'shaker' : 'hat', level, 0, 0.16)
  }

  for (let beat = 0.5; beat < beats; beat += 1) {
    if (style === 'house' || style === 'techhouse' || style === 'techno') {
      add(beat, beat % 2 === 0 ? 'openhat' : 'hat', beat % 2 === 0 ? 0.1 : 0.07, 0, 0.32)
      add(beat + 0.25, 'bass', 0.16, [55, 55, 65.4, 49][Math.floor(beat) % 4], 0.3)
    } else if (style === 'hiphop') {
      add(beat, 'bass', 0.18, [55, 49, 65.4, 49][Math.floor(beat) % 4], 0.36)
    } else if (style === 'trap') {
      add(beat, 'sub', 0.24, [49, 55, 65.4, 55][Math.floor(beat) % 4], 0.48)
    } else if (style === 'reggaeton') {
      add(beat, 'tom', 0.16, 0, 0.22)
    } else if (style === 'afro') {
      add(beat + (beat % 2 ? 0.25 : 0), 'conga', 0.16, 0, 0.24)
      add(beat, 'ride', 0.09, 0, 0.38)
    } else if (style === 'acid') {
      const notes = [55, 65.4, 73.4, 82.4, 65.4, 55, 49, 55]
      add(beat, 'acid', 0.2, notes[Math.floor(beat * 2) % notes.length], 0.28)
    }
  }
  if (style === 'house' || style === 'techhouse') {
    for (let beat = 0; beat < beats; beat += 4) add(beat, 'chord', 0.11, 220, 0.75)
  } else if (style === 'techno') {
    for (let beat = 2; beat < beats; beat += 4) add(beat, 'chord', 0.12, 164.8, 0.7)
  }

  const fadeFrames = Math.min(Math.floor(sampleRate * 0.005), Math.floor(frameCount / 2))
  for (let frame = 0; frame < fadeFrames; frame++) {
    const fadeIn = frame / fadeFrames
    const fadeOut = (fadeFrames - frame - 1) / fadeFrames
    left[frame] *= fadeIn
    right[frame] *= fadeIn
    left[frameCount - frame - 1] *= fadeOut
    right[frameCount - frame - 1] *= fadeOut
  }
  return { left, right }
}

const loops = [
  ['House-Groove-124bpm', 124, 'house'],
  ['Tech-House-Bassline-126bpm', 126, 'techhouse'],
  ['Techno-909-Peak-130bpm', 130, 'techno'],
  ['HipHop-BoomBap-92bpm', 92, 'hiphop'],
  ['Trap-808-Rolls-140bpm', 140, 'trap'],
  ['Reggaeton-Dembow-96bpm', 96, 'reggaeton'],
  ['Afro-Tribal-Percs-122bpm', 122, 'afro'],
  ['Acid-303-Loop-128bpm', 128, 'acid'],
]

for (const [name, bpm, style] of loops) {
  const loop = renderLoop(bpm, style)
  saveWav('Loops', name, loop.left, loop.right)
}

console.log(`Generated ${oneShots.length} one-shots and ${loops.length} loops in Campioni and public/Campioni.`)
