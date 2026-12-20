interface AnalysisRequest {
  samples: Float32Array
  sampleRate: number
}

interface AnalysisResult {
  bpm: number | null
  key: string | null
}

const KEY_PROFILES = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
}
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B']
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']

function estimateTrackAnalysis(samples: Float32Array, sampleRate: number): AnalysisResult {
  const windowSize = Math.max(1, Math.round(sampleRate * 0.01))
  const energies = new Float64Array(Math.ceil(samples.length / windowSize))
  const frequency = 95
  const q = 1.2
  const omega = 2 * Math.PI * frequency / sampleRate
  const alpha = Math.sin(omega) / (2 * q)
  const a0 = 1 + alpha
  const b0 = alpha / a0
  const b2 = -alpha / a0
  const a1 = -2 * Math.cos(omega) / a0
  const a2 = (1 - alpha) / a0
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  let energySum = 0
  let energyCount = 0
  let energyIndex = 0
  for (let index = 0; index < samples.length; index++) {
    const input = samples[index]
    const output = b0 * input + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = input
    y2 = y1
    y1 = output
    energySum += output * output
    energyCount++
    if (energyCount === windowSize || index === samples.length - 1) {
      energies[energyIndex++] = Math.sqrt(energySum / energyCount)
      energySum = 0
      energyCount = 0
    }
  }

  const frameSeconds = windowSize / sampleRate
  const minLag = Math.max(1, Math.floor(60 / (160 * frameSeconds)))
  const maxLag = Math.ceil(60 / (70 * frameSeconds))
  const smoothedEnergies = new Float64Array(energies.length)
  for (let index = 0; index < energies.length; index++) {
    let total = 0
    let count = 0
    for (let neighbor = Math.max(0, index - 2); neighbor <= Math.min(energies.length - 1, index + 2); neighbor++) {
      total += energies[neighbor]
      count++
    }
    smoothedEnergies[index] = total / count
  }
  const onsets = new Float64Array(energies.length)
  let meanEnergy = 0
  for (const energy of energies) meanEnergy += energy
  meanEnergy /= Math.max(1, energies.length)
  let energyVariance = 0
  for (const energy of energies) energyVariance += (energy - meanEnergy) * (energy - meanEnergy)
  const energyVariation = Math.sqrt(energyVariance / Math.max(1, energies.length)) / Math.max(meanEnergy, 0.000001)
  let onsetPower = 0
  for (let index = 1; index < smoothedEnergies.length; index++) {
    const rise = Math.max(0, smoothedEnergies[index] - smoothedEnergies[index - 1])
    if (rise > meanEnergy * 0.03) {
      onsets[index] = rise
      onsetPower += rise * rise
    }
  }
  let bestLag = 0
  let bestConfidence = 0
  if (meanEnergy > 0.0005 && energyVariation > 0.25) {
    for (let lag = minLag; lag <= Math.min(maxLag, energies.length / 2); lag++) {
      let correlation = 0
      for (let index = lag; index < energies.length; index++) {
        correlation += onsets[index] * onsets[index - lag]
      }
      const confidence = onsetPower ? correlation / onsetPower : 0
      if (confidence > bestConfidence) {
        bestConfidence = confidence
        bestLag = lag
      }
    }
  }
  const bpm = bestLag && bestConfidence > 0.08
    ? Math.max(70, Math.min(160, Math.round(60 / (bestLag * frameSeconds) * 10) / 10))
    : null

  const chroma = new Float64Array(12)
  const fftSize = 4096
  if (samples.length >= fftSize) {
    const real = new Float64Array(fftSize)
    const imaginary = new Float64Array(fftSize)
    const frames = Math.min(80, Math.floor((samples.length - fftSize) / fftSize) + 1)
    for (let frame = 0; frame < frames; frame++) {
      const start = frame * fftSize
      for (let index = 0; index < fftSize; index++) {
        real[index] = samples[start + index] * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / (fftSize - 1)))
        imaginary[index] = 0
      }
      for (let index = 1, reversed = 0; index < fftSize; index++) {
        let bit = fftSize >> 1
        for (; reversed & bit; bit >>= 1) reversed ^= bit
        reversed ^= bit
        if (index < reversed) {
          const realValue = real[index]
          real[index] = real[reversed]
          real[reversed] = realValue
        }
      }
      for (let size = 2; size <= fftSize; size <<= 1) {
        const angle = -2 * Math.PI / size
        const stepReal = Math.cos(angle)
        const stepImaginary = Math.sin(angle)
        for (let offset = 0; offset < fftSize; offset += size) {
          let twiddleReal = 1
          let twiddleImaginary = 0
          for (let index = 0; index < size / 2; index++) {
            const even = offset + index
            const odd = even + size / 2
            const oddReal = real[odd] * twiddleReal - imaginary[odd] * twiddleImaginary
            const oddImaginary = real[odd] * twiddleImaginary + imaginary[odd] * twiddleReal
            real[odd] = real[even] - oddReal
            imaginary[odd] = imaginary[even] - oddImaginary
            real[even] += oddReal
            imaginary[even] += oddImaginary
            const nextTwiddleReal = twiddleReal * stepReal - twiddleImaginary * stepImaginary
            twiddleImaginary = twiddleReal * stepImaginary + twiddleImaginary * stepReal
            twiddleReal = nextTwiddleReal
          }
        }
      }
      for (let bin = 1; bin < fftSize / 2; bin++) {
        const binFrequency = bin * sampleRate / fftSize
        if (binFrequency < 120 || binFrequency > 2000) continue
        const midiNote = Math.round(69 + 12 * Math.log2(binFrequency / 440))
        const magnitude = real[bin] * real[bin] + imaginary[bin] * imaginary[bin]
        chroma[((midiNote % 12) + 12) % 12] += magnitude * Math.sqrt(binFrequency / 100)
      }
    }
  }

  const chromaTotal = chroma.reduce((total, value) => total + value, 0)
  if (!chromaTotal) return { bpm, key: null }
  let bestKey = ''
  let bestScore = -Infinity
  const chromaMean = chromaTotal / chroma.length
  for (let pitchClass = 0; pitchClass < 12; pitchClass++) {
    for (const mode of ['major', 'minor'] as const) {
      const profile = KEY_PROFILES[mode]
      const profileMean = profile.reduce((total, value) => total + value, 0) / profile.length
      let score = 0
      let chromaVariance = 0
      let profileVariance = 0
      for (let note = 0; note < 12; note++) {
        const chromaDeviation = chroma[(note + pitchClass) % 12] - chromaMean
        const profileDeviation = profile[note] - profileMean
        score += chromaDeviation * profileDeviation
        chromaVariance += chromaDeviation * chromaDeviation
        profileVariance += profileDeviation * profileDeviation
      }
      score /= Math.sqrt(chromaVariance * profileVariance)
      if (score > bestScore) {
        bestScore = score
        bestKey = mode === 'major' ? CAMELOT_MAJOR[pitchClass] : CAMELOT_MINOR[pitchClass]
      }
    }
  }
  return { bpm, key: bestKey || null }
}

self.addEventListener('message', (event: MessageEvent<AnalysisRequest>) => {
  const result = estimateTrackAnalysis(event.data.samples, event.data.sampleRate)
  self.postMessage(result)
})
