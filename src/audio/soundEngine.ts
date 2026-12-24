import type { MusicId } from '../types'

export interface TrackMeta {
  id: MusicId
  bpm: number
  beatsPerBar: number
}

export const MUSIC_TRACKS: Record<MusicId, TrackMeta> = {
  kawaii: { id: 'kawaii', bpm: 124, beatsPerBar: 4 },
  disco: { id: 'disco', bpm: 118, beatsPerBar: 4 },
  waltz: { id: 'waltz', bpm: 102, beatsPerBar: 3 },
  hiphop: { id: 'hiphop', bpm: 96, beatsPerBar: 4 },
  samba: { id: 'samba', bpm: 136, beatsPerBar: 4 },
  lofi: { id: 'lofi', bpm: 82, beatsPerBar: 4 }
}

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

/**
 * Rich, zero-dependency Web Audio API procedural soundtrack + interactive cat audio engine.
 * Synthesizes 6 distinct full musical arrangements (drums, bass, chords, melody) AND
 * soothing cat purring, cute meows, toe-bean chirps, and camera shutter clicks!
 */
export class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private musicGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private noiseBuf: AudioBuffer | null = null

  // Purr synth nodes
  private purrGain: GainNode | null = null
  private purrLfo: OscillatorNode | null = null

  // Sequencer state
  private playing = false
  private currentTrack: MusicId = 'kawaii'
  private stepIdx = 0
  private nextNoteTime = 0
  private timerId: number | null = null

  musicEnabled = true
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
        this.musicGain = this.ctx.createGain()
        this.musicGain.gain.value = this.musicEnabled ? 0.56 : 0
        this.sfxGain = this.ctx.createGain()
        this.sfxGain.gain.value = this.sfxEnabled ? 0.75 : 0

        this.musicGain.connect(comp)
        this.sfxGain.connect(comp)
        comp.connect(this.masterGain)
        this.masterGain.connect(this.ctx.destination)

        // Pre-bake 1.5s filtered noise buffer for crisp snares, hi-hats, shakers & soft purr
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

  playPawBoop() {
    if (!this.sfxEnabled) return
    const ctx = this.ensureContext()
    if (!ctx || !this.sfxGain) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(640, t)
    osc.frequency.exponentialRampToValueAtTime(1060, t + 0.09)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(0.18, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
    osc.connect(g).connect(this.sfxGain)
    osc.start(t)
    osc.stop(t + 0.13)
  }

  playShutter() {
    if (!this.sfxEnabled) return
    const ctx = this.ensureContext()
    if (!ctx || !this.sfxGain || !this.noiseBuf) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1800
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.28, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065)
    src.connect(hp).connect(g).connect(this.sfxGain)
    src.start(t)
    src.stop(t + 0.07)
  }

  setMusicEnabled(on: boolean) {
    this.musicEnabled = on
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(on ? 0.56 : 0, this.ctx.currentTime, 0.08)
    }
  }

  setSfxEnabled(on: boolean) {
    this.sfxEnabled = on
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(on ? 0.75 : 0, this.ctx.currentTime, 0.08)
    }
  }

  getTrackMeta(id: MusicId = this.currentTrack): TrackMeta {
    return MUSIC_TRACKS[id]
  }

  startMusic(track: MusicId) {
    const ctx = this.ensureContext()
    this.currentTrack = track
    if (!ctx) return
    if (this.playing) {
      // Seamlessly hot-swap track on the fly!
      return
    }
    this.playing = true
    this.stepIdx = 0
    this.nextNoteTime = ctx.currentTime + 0.05
    this.timerId = window.setInterval(() => this.scheduler(), 35)
  }

  switchTrack(track: MusicId) {
    this.currentTrack = track
    if (this.playing) {
      this.stepIdx = 0
    }
  }

  stopMusic() {
    this.playing = false
    if (this.timerId !== null) {
      clearInterval(this.timerId)
      this.timerId = null
    }
  }

  private scheduler() {
    if (!this.playing || !this.ctx) return
    const meta = MUSIC_TRACKS[this.currentTrack]
    const stepDur = 60 / meta.bpm / 4 // 16th-note resolution!
    while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
      this.scheduleStep(this.currentTrack, this.stepIdx, this.nextNoteTime, stepDur)
      this.nextNoteTime += stepDur
      const loopLen = meta.beatsPerBar === 3 ? 48 : 64 // 4 bars!
      this.stepIdx = (this.stepIdx + 1) % loopLen
    }
  }

  // --- Instrument Primitives ---
  private kick(t: number, punch = 1.0) {
    if (!this.ctx || !this.musicGain) return
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.frequency.setValueAtTime(145 * punch, t)
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.11)
    g.gain.setValueAtTime(0.42 * punch, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24)
    osc.connect(g).connect(this.musicGain)
    osc.start(t); osc.stop(t + 0.26)
  }

  private snare(t: number, vol = 0.22, snappy = 1400) {
    if (!this.ctx || !this.musicGain || !this.noiseBuf) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'; f.frequency.value = snappy; f.Q.value = 1.1
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14)
    src.connect(f).connect(g).connect(this.musicGain)
    src.start(t); src.stop(t + 0.16)
  }

  private hat(t: number, open = false, vol = 0.09) {
    if (!this.ctx || !this.musicGain || !this.noiseBuf) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const hp = this.ctx.createBiquadFilter()
    hp.type = 'highpass'; hp.frequency.value = 6500
    const g = this.ctx.createGain()
    const dur = open ? 0.14 : 0.045
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    src.connect(hp).connect(g).connect(this.musicGain)
    src.start(t); src.stop(t + dur + 0.02)
  }

  private tone(
    t: number,
    midi: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    cutoff = 3800
  ) {
    if (!this.ctx || !this.musicGain || midi <= 0) return
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(midiToFreq(midi), t)
    const lp = this.ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(cutoff, t)
    lp.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.45), t + dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    osc.connect(lp).connect(g).connect(this.musicGain)
    osc.start(t); osc.stop(t + dur + 0.03)
  }

  private chord(t: number, notes: number[], dur: number, type: OscillatorType, vol: number, cutoff = 2400) {
    for (const n of notes) this.tone(t, n, dur, type, vol / notes.length, cutoff)
  }

  private scheduleStep(track: MusicId, s: number, t: number, stepDur: number) {
    const bar = Math.floor(s / 16)
    const beat16 = s % 16

    if (track === 'kawaii') {
      // Bubbly Kawaii Synth-Pop (C Major / F / G / Am)
      if (beat16 % 4 === 0) this.kick(t, 0.95)
      if (beat16 === 4 || beat16 === 12) this.snare(t, 0.18, 1900)
      if (beat16 % 2 === 1) this.hat(t, false, 0.065)

      const bassProg = [48, 53, 55, 57] // C3 F3 G3 A3
      const bRoot = bassProg[bar % 4]
      if (beat16 % 2 === 0) this.tone(t, bRoot + (beat16 % 4 === 2 ? 12 : 0), stepDur * 1.7, 'triangle', 0.22, 1200)

      const chords = [[60, 64, 67, 71], [65, 69, 72, 76], [67, 71, 74, 79], [69, 72, 76, 79]]
      if (beat16 === 0 || beat16 === 6 || beat16 === 12) {
        this.chord(t, chords[bar % 4], stepDur * 3.5, 'sine', 0.18, 2800)
      }
      const mel = [
        76, 0, 79, 0, 84, 0, 79, 76, 74, 0, 76, 0, 72, 0, 0, 0,
        77, 0, 81, 0, 84, 0, 81, 77, 79, 0, 76, 0, 74, 0, 0, 0,
        79, 0, 83, 0, 86, 0, 83, 79, 84, 0, 81, 0, 79, 0, 76, 0,
        81, 0, 79, 0, 76, 0, 74, 0, 72, 0, 76, 0, 79, 0, 0, 0
      ]
      const n = mel[s % 64]
      if (n) this.tone(t, n, stepDur * 1.9, 'triangle', 0.17, 4600)
    } else if (track === 'disco') {
      // Retro Funky Disco Groove (Four-on-the-floor + octave bass + open hats!)
      if (beat16 % 4 === 0) this.kick(t, 1.05)
      if (beat16 === 4 || beat16 === 12) this.snare(t, 0.24, 1750)
      if (beat16 % 4 === 2) this.hat(t, true, 0.11)
      else if (beat16 % 2 === 1) this.hat(t, false, 0.05)

      const roots = [45, 48, 50, 52] // A2 C3 D3 E3
      const r = roots[bar % 4]
      const oct = beat16 % 2 === 1 ? 12 : 0
      this.tone(t, r + oct, stepDur * 1.3, 'sawtooth', 0.17, 980)

      const chords = [[69, 72, 76, 79], [72, 76, 79, 83], [74, 77, 81, 84], [76, 79, 83, 86]]
      if (beat16 === 2 || beat16 === 6 || beat16 === 10 || beat16 === 14) {
        this.chord(t, chords[bar % 4], stepDur * 1.5, 'sawtooth', 0.14, 2400)
      }
      const mel = [
        81, 0, 0, 84, 0, 81, 79, 0, 76, 0, 79, 81, 0, 0, 76, 0,
        84, 0, 0, 88, 0, 84, 81, 0, 79, 0, 81, 84, 0, 0, 79, 0
      ]
      const n = mel[s % 32]
      if (n) this.tone(t, n, stepDur * 1.8, 'square', 0.09, 3200)
    } else if (track === 'waltz') {
      // Dreamy 3/4 Music-Box & Harp Ballet Waltz (12 steps per 3/4 bar!)
      const wBar = Math.floor(s / 12)
      const wStep = s % 12
      const roots = [48, 53, 55, 48] // C F G C
      const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]]
      if (wStep === 0) {
        this.tone(t, roots[wBar % 4], stepDur * 3.8, 'sine', 0.28, 900)
      }
      if (wStep === 4 || wStep === 8) {
        this.chord(t, chords[wBar % 4], stepDur * 3.2, 'triangle', 0.18, 2200)
      }
      // Twinkling music-box melody
      const mel = [
        76, 0, 79, 0, 84, 0, 83, 0, 79, 0, 76, 0,
        77, 0, 81, 0, 84, 0, 81, 0, 77, 0, 76, 0,
        74, 0, 79, 0, 83, 0, 86, 0, 83, 0, 79, 0,
        84, 0, 79, 0, 76, 0, 72, 0, 0, 0, 0, 0
      ]
      const n = mel[s % 48]
      if (n) this.tone(t, n, stepDur * 3.4, 'sine', 0.19, 5200)
    } else if (track === 'hiphop') {
      // Chill Boom-Bap Street Hip-Hop
      if (beat16 === 0 || beat16 === 7 || beat16 === 10) this.kick(t, 1.15)
      if (beat16 === 4 || beat16 === 12) this.snare(t, 0.25, 1300)
      if (beat16 % 2 === 0) this.hat(t, beat16 === 14, 0.065)

      const roots = [41, 45, 43, 40] // F2 A2 G2 E2
      if (beat16 === 0 || beat16 === 7 || beat16 === 10) {
        this.tone(t, roots[bar % 4], stepDur * 3.5, 'sine', 0.34, 520)
      }
      const chords = [[65, 69, 72, 76], [69, 72, 76, 79], [67, 71, 74, 77], [64, 67, 71, 74]]
      if (beat16 === 0 || beat16 === 10) {
        this.chord(t, chords[bar % 4], stepDur * 5.2, 'triangle', 0.21, 1650)
      }
      const lead = [0, 0, 76, 0, 0, 79, 0, 76, 74, 0, 0, 72, 0, 74, 76, 0]
      const n = lead[beat16]
      if (n && bar % 2 === 1) this.tone(t, n, stepDur * 2.1, 'sine', 0.14, 2400)
    } else if (track === 'samba') {
      // Sunny Festive Latin Samba (136 BPM syncopated bounce!)
      if (beat16 === 0 || beat16 === 3 || beat16 === 8 || beat16 === 11) this.kick(t, 0.92)
      if (beat16 === 4 || beat16 === 10 || beat16 === 14) this.snare(t, 0.14, 2600)
      this.hat(t, false, beat16 % 4 === 2 ? 0.095 : 0.045)

      const roots = [48, 55, 53, 55] // C G F G
      if (beat16 === 0 || beat16 === 3 || beat16 === 8 || beat16 === 11) {
        this.tone(t, roots[bar % 4] + (beat16 >= 8 ? 7 : 0), stepDur * 2.2, 'triangle', 0.24, 1100)
      }
      const marimba = [
        72, 0, 76, 79, 0, 84, 0, 79, 76, 0, 79, 0, 74, 0, 76, 0,
        79, 0, 83, 86, 0, 83, 0, 79, 77, 0, 81, 0, 79, 0, 76, 0
      ]
      const n = marimba[s % 32]
      if (n) this.tone(t, n, stepDur * 1.4, 'sine', 0.21, 3800)
    } else {
      // Cozy Afternoon Lo-Fi Chillhop (82 BPM warm dreamy Rhodes)
      if (beat16 === 0 || beat16 === 10) this.kick(t, 0.78)
      if (beat16 === 4 || beat16 === 12) this.snare(t, 0.13, 1050)
      if (beat16 % 2 === 0) this.hat(t, false, 0.038)

      const chords = [
        [60, 64, 67, 71, 74],
        [57, 60, 64, 67, 71],
        [62, 65, 69, 72, 76],
        [55, 59, 62, 65, 69]
      ]
      if (beat16 === 0) {
        this.chord(t, chords[bar % 4], stepDur * 14, 'sine', 0.24, 1350)
      }
      const kalimba = [0, 0, 79, 0, 0, 0, 76, 0, 0, 74, 0, 0, 72, 0, 76, 0]
      const n = kalimba[beat16]
      if (n) this.tone(t, n, stepDur * 3.8, 'triangle', 0.13, 2100)
    }
  }
}
