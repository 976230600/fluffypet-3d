export class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private noiseBuf: AudioBuffer | null = null

  // Purr synth nodes
  private purrGain: GainNode | null = null
  private purrLfo: OscillatorNode | null = null

  sfxEnabled = true

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        this.ctx = new AC()
        const comp = this.ctx.createDynamicsCompressor()
        comp.threshold.value = -14
        comp.ratio.value = 4
        this.masterGain = this.ctx.createGain()
        this.masterGain.gain.value = 0.72
        this.sfxGain = this.ctx.createGain()
        this.sfxGain.gain.value = this.sfxEnabled ? 0.75 : 0

        this.sfxGain.connect(comp)
        comp.connect(this.masterGain)
        this.masterGain.connect(this.ctx.destination)

        const len = Math.floor(this.ctx.sampleRate * 1.5)
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
        const d = this.noiseBuf.getChannelData(0)
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1

        this.setupPurr()
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume()
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private setupPurr() {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf) return
    // Warm realistic 26Hz amplitude-modulated cat purr!
    const noise = this.ctx.createBufferSource()
    noise.buffer = this.noiseBuf
    noise.loop = true

    const bp = this.ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 145
    bp.Q.value = 1.8

    const sub = this.ctx.createOscillator()
    sub.type = 'triangle'
    sub.frequency.value = 52

    const subGain = this.ctx.createGain()
    subGain.gain.value = 0.14

    const purrMod = this.ctx.createGain()
    purrMod.gain.value = 0.5
    this.purrLfo = this.ctx.createOscillator()
    this.purrLfo.frequency.value = 25.5 // Classic feline purr motor frequency!
    const lfoDepth = this.ctx.createGain()
    lfoDepth.gain.value = 0.45
    this.purrLfo.connect(lfoDepth).connect(purrMod.gain)

    this.purrGain = this.ctx.createGain()
    this.purrGain.gain.value = 0

    noise.connect(bp).connect(purrMod)
    sub.connect(subGain).connect(purrMod)
    purrMod.connect(this.purrGain).connect(this.sfxGain)

    noise.start()
    sub.start()
    this.purrLfo.start()
  }

  setPurrLevel(level: number) {
    if (!this.sfxEnabled || level < 0.02) {
      if (this.purrGain && this.ctx) {
        this.purrGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.18)
      }
      return
    }
    const ctx = this.ensureContext()
    if (!ctx || !this.purrGain) return
    this.purrGain.gain.setTargetAtTime(Math.min(0.42, level * 0.36), ctx.currentTime, 0.14)
  }

  playMeow(pitchScale = 1.0) {
    if (!this.sfxEnabled) return
    const ctx = this.ensureContext()
    if (!ctx || !this.sfxGain) return
    const t = ctx.currentTime

    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    const base = 540 * pitchScale
    osc.frequency.setValueAtTime(base * 0.92, t)
    osc.frequency.exponentialRampToValueAtTime(base * 1.42, t + 0.11)
    osc.frequency.exponentialRampToValueAtTime(base * 0.88, t + 0.34)

    // Formant bandpass filter gives unmistakable cute kitten "mrr-ow" vowel!
    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.setValueAtTime(950, t)
    f1.frequency.exponentialRampToValueAtTime(1750, t + 0.12)
    f1.frequency.exponentialRampToValueAtTime(760, t + 0.34)
    f1.Q.value = 3.2

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(0.22, t + 0.04)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38)

    osc.connect(f1).connect(g).connect(this.sfxGain)
    osc.start(t)
    osc.stop(t + 0.4)
  }

  setSfxEnabled(on: boolean) {
    this.sfxEnabled = on
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(on ? 0.75 : 0, this.ctx.currentTime, 0.08)
    }
  }

}
