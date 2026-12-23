// Four lateral beats. Each sole rolls gently onto the digits before
// the next paw takes the load. The final quarter is the swing phase.
export const STANCE = .73
export const TOE_OFF = .75
export const PERIOD = 1.14
const FORE_LAG = .25
const TOE = .0143

export const strideDistance = (legScale: number) =>
  Math.min(.185, .1705 * Math.sqrt(legScale))

export function stridePhase(phase: number, leg: number) {
  const clock = phase + (leg % 2) * .5 - (leg < 2 ? FORE_LAG : 0)
  return clock - Math.floor(clock)
}

const progress = (u: number) => Math.max(0, (u - TOE_OFF) / (1 - TOE_OFF))
// Integrate a trapezoidal velocity with smooth acceleration ramps.
// A broad constant-speed section avoids whipping the feet past each other.
function ease(q: number) {
  const ramp = .31
  const s = Math.min(q,1-q)
  const t = s / ramp
  const offset = s < ramp ? ramp * t ** 3 * (1 - .5*t) : s - .5*ramp
  const distance = offset / (1-ramp)
  return q <= .5 ? distance : 1-distance
}

export function swingAmount(u: number) {
  return Math.sin(Math.PI * progress(u)) ** 2
}

/** Leg order FL, FR, HL, HR. X offset, clearance and paw pitch. */
export function sampleStride(phase: number, leg: number, legScale: number): [number, number, number] {
  const front = leg < 2
  const u = stridePhase(phase, leg)
  const travel = strideDistance(legScale)
  const planted = (STANCE * .5 - u) * travel
  if (u <= STANCE) return [planted, 0, 0]

  const t = (u - STANCE) / (1 - STANCE)
  const q = progress(u)
  // The planted point continues to drift backwards in body space.
  // Add a smooth world-space step with zero end velocity and acceleration.
  const reach = ease(q)
  const pitch = -(front ? .566 : .34) * Math.sin(Math.PI * t) ** 2 * (1.51 - 1.1 * t)
  const lift = (front ? .0206 : .0195) * Math.sqrt(legScale) * swingAmount(u) * (1.14 - .28 * q)
  const pivot = -TOE * Math.sin(pitch) + .012 * (Math.cos(pitch) - 1)
  return [planted + travel * reach, lift + pivot, pitch]
}
