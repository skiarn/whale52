export type NoteEvent = {
  harmonic: number
  duration: number
  glideTo?: number
  intensity?: number
  pause?: number
}

export type Melody = {
  id: string
  name: string
  mood: string
  notes: NoteEvent[]
}

const BASE_FREQUENCY = 52
const MAX_HARMONIC = 12

export const HARMONIC_FREQUENCIES = Array.from({ length: MAX_HARMONIC }, (_, index) => {
  const harmonic = index + 1
  return {
    harmonic,
    frequency: BASE_FREQUENCY * harmonic,
  }
})

export const MELODIES: Melody[] = [
  {
    id: 'solitary-arc',
    name: 'Solitary Arc',
    mood: 'Long glides that feel distant and searching.',
    notes: [
      { harmonic: 1, glideTo: 2, duration: 5.4, intensity: 0.95, pause: 0.2 },
      { harmonic: 3, glideTo: 2, duration: 4.4, intensity: 0.78, pause: 0.3 },
      { harmonic: 2, glideTo: 4, duration: 5.8, intensity: 0.86, pause: 0.5 },
      { harmonic: 1, glideTo: 1, duration: 6.8, intensity: 0.72, pause: 0.25 },
    ],
  },
  {
    id: 'pacific-drift',
    name: 'Pacific Drift',
    mood: 'Higher harmonics pulse like answers from the deep.',
    notes: [
      { harmonic: 4, glideTo: 5, duration: 3.5, intensity: 0.66, pause: 0.15 },
      { harmonic: 6, glideTo: 4, duration: 3.2, intensity: 0.62, pause: 0.18 },
      { harmonic: 8, glideTo: 6, duration: 2.9, intensity: 0.58, pause: 0.15 },
      { harmonic: 5, glideTo: 7, duration: 3.8, intensity: 0.65, pause: 0.2 },
      { harmonic: 3, glideTo: 4, duration: 4.1, intensity: 0.7, pause: 0.2 },
    ],
  },
  {
    id: 'echoes-below',
    name: 'Echoes Below',
    mood: 'Slow, low harmonics with breath-like swells.',
    notes: [
      { harmonic: 2, glideTo: 1, duration: 6.2, intensity: 0.87, pause: 0.3 },
      { harmonic: 1, glideTo: 3, duration: 6, intensity: 0.94, pause: 0.25 },
      { harmonic: 2, glideTo: 2, duration: 4.8, intensity: 0.82, pause: 0.2 },
      { harmonic: 1, glideTo: 2, duration: 5.6, intensity: 0.88, pause: 0.35 },
    ],
  },
]

type ActiveNodes = {
  oscillators: OscillatorNode[]
  gains: GainNode[]
  filters: BiquadFilterNode[]
  modOscillator: OscillatorNode
  modDepth: GainNode
  endAt: number
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const clampHarmonic = (harmonic: number) => Math.max(1, Math.min(MAX_HARMONIC, harmonic))

export class WhaleSynth {
  private context?: AudioContext
  private masterGain?: GainNode
  private compressor?: DynamicsCompressorNode
  private convolver?: ConvolverNode
  private wetGain?: GainNode
  private dryGain?: GainNode
  private ambienceGain?: GainNode
  private noiseSource?: AudioBufferSourceNode
  private activeNodes = new Set<ActiveNodes>()

  private volume = 0.72
  private ambience = 0.22
  private wetness = 0.4

  async init() {
    if (!this.context) {
      this.context = new AudioContext()
      this.createGraph()
      this.startAmbience()
    }

    if (this.context.state !== 'running') {
      await this.context.resume()
    }

    this.updateMix()
  }

  setMix(values: { volume?: number; ambience?: number; wetness?: number }) {
    if (typeof values.volume === 'number') {
      this.volume = Math.min(1, Math.max(0.05, values.volume))
    }

    if (typeof values.ambience === 'number') {
      this.ambience = Math.min(1, Math.max(0, values.ambience))
    }

    if (typeof values.wetness === 'number') {
      this.wetness = Math.min(0.95, Math.max(0, values.wetness))
    }

    this.updateMix()
  }

  async playMelody(notes: NoteEvent[], signal?: AbortSignal, onNote?: (index: number) => void) {
    await this.init()

    for (let index = 0; index < notes.length; index += 1) {
      if (signal?.aborted) {
        break
      }

      onNote?.(index)
      const note = notes[index]
      this.playNote(note)

      const holdMs = (note.duration + (note.pause ?? 0.2)) * 1000
      await wait(holdMs)
    }

    onNote?.(-1)
  }

  stop() {
    if (!this.context) {
      return
    }

    const now = this.context.currentTime
    for (const node of this.activeNodes) {
      for (const gain of node.gains) {
        gain.gain.cancelScheduledValues(now)
        gain.gain.setTargetAtTime(0.0001, now, 0.15)
      }

      const stopAt = now + 0.4
      for (const oscillator of node.oscillators) {
        oscillator.stop(stopAt)
      }

      node.modOscillator.stop(stopAt)
    }
  }

  async dispose() {
    this.stop()
    this.noiseSource?.stop()
    this.noiseSource = undefined

    if (this.context) {
      await this.context.close()
      this.context = undefined
    }

    this.activeNodes.clear()
  }

  private playNote(note: NoteEvent) {
    if (!this.context || !this.masterGain) {
      return
    }

    const now = this.context.currentTime + 0.03
    const startHarmonic = clampHarmonic(note.harmonic)
    const endHarmonic = clampHarmonic(note.glideTo ?? note.harmonic)
    const duration = Math.max(1.2, note.duration)
    const intensity = Math.min(1.1, Math.max(0.2, note.intensity ?? 0.8))

    const voiceGain = this.context.createGain()
    voiceGain.gain.setValueAtTime(0.0001, now)

    const attack = Math.min(1.5, duration * 0.28)
    const release = Math.min(2.2, duration * 0.32)
    const sustainAt = now + Math.max(attack + 0.6, duration - release)

    voiceGain.gain.linearRampToValueAtTime(0.34 * intensity, now + attack)
    voiceGain.gain.exponentialRampToValueAtTime(0.23 * intensity, sustainAt)
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    const lowpass = this.context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.Q.value = 0.75
    lowpass.frequency.setValueAtTime(950, now)
    lowpass.frequency.exponentialRampToValueAtTime(620, now + duration)

    const bandpass = this.context.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.Q.value = 2
    bandpass.frequency.setValueAtTime(BASE_FREQUENCY * startHarmonic * 1.8, now)
    bandpass.frequency.exponentialRampToValueAtTime(BASE_FREQUENCY * endHarmonic * 1.8, now + duration)

    voiceGain.connect(bandpass)
    bandpass.connect(lowpass)
    lowpass.connect(this.masterGain)

    const harmonics = [1, 2, 3, 5]
    const harmonicGains = [0.56, 0.22, 0.1, 0.06]

    const oscillators: OscillatorNode[] = []
    const gains: GainNode[] = [voiceGain]

    harmonics.forEach((multiplier, index) => {
      const oscillator = this.context!.createOscillator()
      oscillator.type = index === 0 ? 'sine' : 'triangle'

      const gain = this.context!.createGain()
      gain.gain.value = harmonicGains[index] * intensity

      const freqStart = BASE_FREQUENCY * startHarmonic * multiplier
      const freqEnd = BASE_FREQUENCY * endHarmonic * multiplier

      oscillator.frequency.setValueAtTime(freqStart, now)
      oscillator.frequency.exponentialRampToValueAtTime(freqEnd, now + duration)

      oscillator.connect(gain)
      gain.connect(voiceGain)

      oscillator.start(now)
      oscillator.stop(now + duration + 0.25)

      oscillators.push(oscillator)
      gains.push(gain)
    })

    const modOscillator = this.context.createOscillator()
    modOscillator.type = 'sine'
    modOscillator.frequency.setValueAtTime(0.16 + Math.random() * 0.18, now)

    const modDepth = this.context.createGain()
    modDepth.gain.setValueAtTime(1.8, now)

    modOscillator.connect(modDepth)
    for (const oscillator of oscillators) {
      modDepth.connect(oscillator.frequency)
    }

    modOscillator.start(now)
    modOscillator.stop(now + duration + 0.25)

    const activeSet: ActiveNodes = {
      oscillators,
      gains,
      filters: [bandpass, lowpass],
      modOscillator,
      modDepth,
      endAt: now + duration + 0.4,
    }

    this.activeNodes.add(activeSet)

    setTimeout(() => {
      activeSet.oscillators.forEach((oscillator) => oscillator.disconnect())
      activeSet.gains.forEach((gain) => gain.disconnect())
      activeSet.filters.forEach((filter) => filter.disconnect())
      activeSet.modOscillator.disconnect()
      activeSet.modDepth.disconnect()
      this.activeNodes.delete(activeSet)
    }, (duration + 0.8) * 1000)
  }

  private createGraph() {
    if (!this.context) {
      return
    }

    this.masterGain = this.context.createGain()
    this.compressor = this.context.createDynamicsCompressor()
    this.convolver = this.context.createConvolver()
    this.wetGain = this.context.createGain()
    this.dryGain = this.context.createGain()
    this.ambienceGain = this.context.createGain()

    this.compressor.threshold.value = -28
    this.compressor.knee.value = 18
    this.compressor.ratio.value = 2.4
    this.compressor.attack.value = 0.01
    this.compressor.release.value = 0.24

    this.convolver.buffer = this.buildImpulseResponse(2.6, 2.4)

    this.masterGain.connect(this.dryGain)
    this.masterGain.connect(this.convolver)
    this.convolver.connect(this.wetGain)

    this.dryGain.connect(this.compressor)
    this.wetGain.connect(this.compressor)
    this.ambienceGain.connect(this.compressor)
    this.compressor.connect(this.context.destination)
  }

  private startAmbience() {
    if (!this.context || !this.ambienceGain) {
      return
    }

    const source = this.context.createBufferSource()
    source.buffer = this.buildNoiseBuffer(3.4)
    source.loop = true

    const lowpass = this.context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 420

    const highpass = this.context.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 42

    source.connect(lowpass)
    lowpass.connect(highpass)
    highpass.connect(this.ambienceGain)

    source.start()
    this.noiseSource = source
  }

  private updateMix() {
    if (!this.masterGain || !this.wetGain || !this.dryGain || !this.ambienceGain) {
      return
    }

    const now = this.context?.currentTime ?? 0
    const dry = 1 - this.wetness * 0.7
    const wet = this.wetness

    this.masterGain.gain.setTargetAtTime(this.volume, now, 0.03)
    this.dryGain.gain.setTargetAtTime(dry, now, 0.03)
    this.wetGain.gain.setTargetAtTime(wet, now, 0.03)
    this.ambienceGain.gain.setTargetAtTime(this.ambience * 0.15, now, 0.05)
  }

  private buildNoiseBuffer(seconds: number) {
    if (!this.context) {
      throw new Error('Audio context is not initialized.')
    }

    const sampleRate = this.context.sampleRate
    const frameCount = Math.floor(sampleRate * seconds)
    const buffer = this.context.createBuffer(1, frameCount, sampleRate)
    const data = buffer.getChannelData(0)

    let rolling = 0
    for (let i = 0; i < frameCount; i += 1) {
      const white = Math.random() * 2 - 1
      rolling = rolling * 0.97 + white * 0.03
      data[i] = rolling * 0.9
    }

    return buffer
  }

  private buildImpulseResponse(seconds: number, decay: number) {
    if (!this.context) {
      throw new Error('Audio context is not initialized.')
    }

    const sampleRate = this.context.sampleRate
    const length = Math.floor(sampleRate * seconds)
    const impulse = this.context.createBuffer(2, length, sampleRate)

    for (let channel = 0; channel < 2; channel += 1) {
      const channelData = impulse.getChannelData(channel)
      for (let i = 0; i < length; i += 1) {
        const envelope = Math.pow(1 - i / length, decay)
        channelData[i] = (Math.random() * 2 - 1) * envelope
      }
    }

    return impulse
  }
}
