import type { DanceId, MusicId } from '../types'

const { sin, cos, abs, max, min, PI } = Math
const TAU = PI * 2

export interface DanceMeta {
  id: DanceId
  defaultMusic: MusicId
  bpm: number
  accentColor: string
}

export const DANCE_LIST: DanceMeta[] = [
  { id: 'bop', defaultMusic: 'kawaii', bpm: 124, accentColor: '#ff9666' },
  { id: 'disco', defaultMusic: 'disco', bpm: 118, accentColor: '#e964b8' },
  { id: 'waltz', defaultMusic: 'waltz', bpm: 102, accentColor: '#7ba7f7' },
  { id: 'hiphop', defaultMusic: 'hiphop', bpm: 96, accentColor: '#f5b642' },
  { id: 'samba', defaultMusic: 'samba', bpm: 136, accentColor: '#56c78c' },
  { id: 'lofi', defaultMusic: 'lofi', bpm: 82, accentColor: '#b78ef5' }
]

export interface DanceSample {
  id: DanceId
  blend: number          // 0..1 enter/exit dance blend
  seat: number           // 0..1 settle into base posture
  baseSit: number        // 1 = seated dance, 0 = standing dance
  beatPhase: number      // continuous beat count
  beatPulse: number      // 0..1 sharp pulse on every beat for sparkles & UI!
  hipShiftX: number
  hipSway: number
  chestShiftX: number
  chestLift: number
  chestSway: number
  bodyBounce: number
  torsoLean: number
  shoulderTwist: number
  shoulderRoll: number
  spin: number           // radians around vertical axis
  headShiftX: number
  headBobY: number
  headSwayZ: number
  headYaw: number
  headPitch: number
  headRoll: number
  jawOpen: number        // 0..1 cute rhythmic sing-along meow pops
  earBounce: number
  tailLift: number
  tailSwing: number
  leftPaw: [number, number, number, number]   // [x, y, z, pitch]
  rightPaw: [number, number, number, number]
  hindStep: number       // alternating hind bounce
  sparkleTrigger: boolean
}

function clamp01(x: number): number {
  return max(0, min(1, x))
}
function smooth(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export class DanceController {
  active = false
  style: DanceId = 'bop'
  progress = 0
  beatPhase = 0
  private lastAccent = -1
  private lastSample: DanceSample | null = null
  private transition: DanceSample | null = null
  private transitionTime = 0

  setActive(on: boolean) {
    this.active = on
  }

  setStyle(style: DanceId) {
    if (style === this.style) return
    this.transition = this.lastSample
    this.transitionTime = 0
    this.style = style
  }

  step(dt: number, bpm: number): DanceSample | null {
    const speed = dt / 1.06
    this.progress = this.active ? min(1, this.progress + speed) : max(0, this.progress - speed)
    if (this.progress <= 0.001) {
      this.beatPhase = 0
      this.lastAccent = -1
      this.lastSample = null
      this.transition = null
      return null
    }
    this.beatPhase += (dt * bpm) / 60
    const next = evaluateDance(this.style, this.beatPhase, this.progress)
    // Dancers can switch routines or stop mid-pirouette. Blend across the
    // shortest arc so returning to the neutral pose never unwinds a full turn.
    if (this.transition) {
      this.transitionTime += dt
      const blend = smooth(0, 0.49, this.transitionTime)
      const prev = this.transition
      for (const key of Object.keys(next) as Array<keyof DanceSample>) {
        if (key === 'id' || key === 'sparkleTrigger' || key === 'beatPhase' || key === 'seat' ||
            key === 'blend' || key === 'spin') continue
        if (key === 'leftPaw' || key === 'rightPaw') {
          for (let i = 0; i < 4; i++) next[key][i] = prev[key][i] * (1 - blend) + next[key][i] * blend
        } else {
          next[key] = prev[key] * (1 - blend) + next[key] * blend
        }
      }
      const delta = next.spin - prev.spin
      next.spin = prev.spin + Math.atan2(sin(delta), cos(delta)) * blend
      if (blend >= 1) this.transition = null
    }
    if (next.blend < 1) {
      if (!this.active && this.lastSample) {
        next.spin = this.lastSample.spin
      }
      next.spin = Math.atan2(sin(next.spin), cos(next.spin))
    }
    // Fire once per beat, even when the GPU skips the attack frame.
    next.sparkleTrigger = Math.floor(this.beatPhase) !== this.lastAccent
    this.lastAccent = Math.floor(this.beatPhase)
    this.lastSample = next
    return next
  }
}

export function evaluateDance(style: DanceId, beat: number, progress: number): DanceSample {
  const seat = smooth(0, 0.55, progress)
  const blend = smooth(0.2, 1.0, progress)
  const bFrac = beat % 1
  const beatPulse = Math.exp(-bFrac * 5.5)
  const bar = beat % 8 // 8-beat choreography phrase
  const s1 = sin(beat * PI)
  const c1 = cos(beat * PI)
  const s2 = sin(beat * TAU)
  const c2 = cos(beat * TAU)
  const half = sin(beat * PI * 0.5)

  const out: DanceSample = {
    id: style,
    blend,
    seat,
    baseSit: 1,
    beatPhase: beat,
    beatPulse,
    hipShiftX: 0,
    hipSway: 0,
    chestShiftX: 0,
    chestLift: 0,
    chestSway: 0,
    bodyBounce: 0,
    torsoLean: 0,
    shoulderTwist: 0,
    shoulderRoll: 0,
    spin: 0,
    headShiftX: 0,
    headBobY: 0,
    headSwayZ: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    jawOpen: 0,
    earBounce: 0,
    tailLift: 0.4,
    tailSwing: 0.55,
    leftPaw: [0.115, 0.016, 0.036, 0],
    rightPaw: [0.115, 0.016, -0.036, 0],
    hindStep: 0,
    sparkleTrigger: bFrac < 0.08
  }

  if (style === 'bop') {
    // 1. Kawaii Bop & 360° Spin (classic adorable Niannian-inspired seated groove!)
    out.baseSit = 1
    out.bodyBounce = 0.012 * abs(s1)
    out.chestLift = 0.018 * (0.5 + 0.5 * c1)
    out.chestSway = 0.024 * s1
    out.hipSway = 0.010 * s1
    out.shoulderRoll = 0.14 * s1
    out.headBobY = 0.014 * abs(s1)
    out.headSwayZ = 0.022 * s1
    out.headYaw = 0.28 * s1
    out.headPitch = 0.22 + 0.12 * c2
    out.headRoll = 0.34 * s1
    out.earBounce = 0.24 * s1
    out.jawOpen = max(0, sin(beat * PI * 0.5 - 0.3)) ** 4 * 0.85

    // Alternating cute front paw reaches & taps!
    const lLift = max(0, s1)
    const rLift = max(0, -s1)
    out.leftPaw = [0.125 + 0.045 * lLift, 0.016 + 0.085 * lLift, 0.045 + 0.048 * lLift, -0.55 * lLift]
    out.rightPaw = [0.125 + 0.045 * rLift, 0.016 + 0.085 * rLift, -0.045 - 0.048 * rLift, -0.55 * rLift]

    // Joyful 360-degree seated spin on beats 6..7.5!
    const spinT = smooth(5.8, 7.4, bar)
    out.spin = spinT * TAU
    out.tailLift = 0.55 + 0.35 * lLift
    out.tailSwing = 0.85
  } else if (style === 'disco') {
    // 2. Retro Disco Fever (tall chest groove, alternating disco sky-point paws & funky hip shimmy!)
    out.baseSit = 1
    out.chestLift = 0.025 + 0.012 * abs(s1)
    out.torsoLean = 0.22
    out.bodyBounce = 0.016 * abs(s2)
    out.chestSway = 0.032 * s1
    out.hipSway = -0.018 * s1
    out.shoulderTwist = 0.32 * s1
    out.shoulderRoll = 0.20 * c1
    out.headYaw = -0.25 * s1
    out.headPitch = 0.26 + 0.14 * s2
    out.headRoll = 0.26 * c1
    out.earBounce = 0.30 * c1
    out.jawOpen = beatPulse > 0.65 ? (beatPulse - 0.65) * 2.1 : 0

    // Classic Saturday Night Fever alternating high-point & low-point!
    const upL = 0.5 + 0.5 * s1
    const upR = 1 - upL
    out.leftPaw = [0.138 + 0.03 * upL, 0.04 + 0.122 * upL, 0.055 + 0.05 * upL, -0.85 * upL]
    out.rightPaw = [0.138 + 0.03 * upR, 0.04 + 0.122 * upR, -0.055 - 0.05 * upR, -0.85 * upR]
    out.spin = sin(beat * PI * 0.25) * 0.55
    out.tailLift = 0.85
    out.tailSwing = 1.05
  } else if (style === 'waltz') {
    // 3. Elegant Ballet Waltz (graceful 3/4 swaying, delicate front-paw curtsy, smooth pirouettes!)
    const w3 = (beat / 3) * TAU
    out.baseSit = 1
    out.chestLift = 0.025 + 0.015 * sin(w3)
    out.bodyBounce = 0.010 * sin(w3)
    out.chestSway = 0.030 * cos(w3 * 0.5)
    out.shoulderRoll = 0.22 * cos(w3 * 0.5)
    out.shoulderTwist = 0.25 * sin(w3 * 0.5)
    out.headYaw = 0.30 * cos(w3 * 0.5)
    out.headPitch = 0.18 + 0.10 * sin(w3)
    out.headRoll = 0.28 * cos(w3 * 0.5)
    out.earBounce = 0.14 * sin(w3)

    // Graceful ballet arc with paws
    const arcL = 0.5 + 0.5 * sin(w3 * 0.5)
    const arcR = 0.5 + 0.5 * cos(w3 * 0.5)
    out.leftPaw = [0.145 + 0.03 * arcL, 0.03 + 0.095 * arcL, 0.068 + 0.035 * arcL, -0.45 * arcL]
    out.rightPaw = [0.145 + 0.03 * arcR, 0.03 + 0.095 * arcR, -0.068 - 0.035 * arcR, -0.45 * arcR]
    // Slow continuous graceful waltz pirouette every 12 beats
    out.spin = smooth(6.0, 11.5, beat % 12) * TAU
    out.tailLift = 0.65
    out.tailSwing = 0.45
  } else if (style === 'hiphop') {
    // 4. Street Hip-Hop Bounce (heavy boom-bap head nod, cool swagger shoulder pop, double-tap paws!)
    out.baseSit = 0.55 // semi-crouched cool stance!
    const snap = powPos(sin(beat * PI), 3)
    out.bodyBounce = -0.022 * abs(s1) + 0.014 * beatPulse
    out.chestShiftX = 0.018 * beatPulse
    out.chestSway = 0.028 * half
    out.shoulderTwist = 0.36 * snap
    out.shoulderRoll = -0.18 * half
    out.headBobY = -0.022 * beatPulse
    out.headShiftX = 0.018 * beatPulse
    out.headPitch = -0.12 + 0.28 * beatPulse // iconic rhythmic head-nod!
    out.headYaw = 0.32 * half
    out.headRoll = -0.22 * half
    out.earBounce = 0.28 * beatPulse
    out.jawOpen = bar > 6.5 ? 0.55 * beatPulse : 0

    // Cool cross-chest paw pumps
    const pumpL = max(0, sin(beat * PI))
    const pumpR = max(0, -sin(beat * PI))
    out.leftPaw = [0.14 + 0.03 * pumpL, 0.025 + 0.075 * pumpL, 0.02 + 0.04 * (1 - pumpL), -0.6 * pumpL]
    out.rightPaw = [0.14 + 0.03 * pumpR, 0.025 + 0.075 * pumpR, -0.02 - 0.04 * (1 - pumpR), -0.6 * pumpR]
    out.hindStep = s1 * 0.7
    out.tailLift = 0.75
    out.tailSwing = 0.9
  } else if (style === 'samba') {
    // 5. Happy Samba Zoomies (standing high-energy carnival prance, bouncy double-time trot & festive wiggle!)
    out.baseSit = 0 // full standing joyful dance!
    out.bodyBounce = 0.018 * abs(s2)
    out.chestLift = 0.015 * abs(s1)
    out.chestSway = 0.034 * s1
    out.hipSway = -0.032 * s1
    out.shoulderTwist = 0.28 * c1
    out.shoulderRoll = 0.16 * s1
    out.headBobY = 0.018 * abs(s2)
    out.headYaw = 0.30 * s1
    out.headPitch = 0.14 + 0.10 * s2
    out.headRoll = 0.25 * s1
    out.earBounce = 0.24 * s2
    out.jawOpen = 0.35 + 0.45 * abs(s1)

    // Prancing high-step paws on every beat!
    const stepL = max(0, s2)
    const stepR = max(0, -s2)
    out.leftPaw = [0.135 + 0.038 * stepL, 0.016 + 0.075 * stepL, 0.048, -0.65 * stepL]
    out.rightPaw = [0.135 + 0.038 * stepR, 0.016 + 0.075 * stepR, -0.048, -0.65 * stepR]
    out.hindStep = s2 * 1.15
    // Joyful spinning figure turn
    out.spin = sin(beat * PI * 0.25) * 1.15 + smooth(5.5, 7.6, bar) * TAU
    out.tailLift = 1.0
    out.tailSwing = 1.3
  } else {
    // 6. Lo-Fi Chill Sway & Biscuit Kneading (cozy dreamy swaying + slow rhythmic paw kneading!)
    out.baseSit = 1
    out.bodyBounce = 0.006 * sin(beat * PI)
    out.chestSway = 0.018 * half
    out.shoulderRoll = 0.12 * half
    out.headSwayZ = 0.016 * half
    out.headYaw = 0.18 * half
    out.headPitch = 0.12 + 0.08 * sin(beat * PI)
    out.headRoll = 0.24 * half
    out.earBounce = 0.08 * half

    // Adorable alternating slow biscuit-making (kneading paws softly in time with the lo-fi beat!)
    const knL = 0.5 + 0.5 * s1
    const knR = 0.5 - 0.5 * s1
    out.leftPaw = [0.126 + 0.016 * knL, 0.016 + 0.042 * knL, 0.036, -0.45 * knL]
    out.rightPaw = [0.126 + 0.016 * knR, 0.016 + 0.042 * knR, -0.036, -0.45 * knR]
    out.tailLift = 0.25
    out.tailSwing = 0.42
  }

  return out
}

function powPos(x: number, p: number): number {
  return Math.sign(x) * Math.pow(Math.abs(x), p)
}
