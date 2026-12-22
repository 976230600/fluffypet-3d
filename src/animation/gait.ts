// Normalized time from touchdown to the next touchdown of the same paw.
export const STANCE = 0.625
const FORE_LAG = 0.21

// The hind paw lands near the previous fore print after (1 - FORE_LAG)
// strides. Use the longer adult reach while keeping the tracks clear.
export const strideDistance = (legScale: number) =>
  Math.min(0.262, 0.212 * Math.sqrt(legScale) + 0.15 * Math.max(0,legScale - 1))

export function stridePhase(phase: number, leg: number) {
  const clock = phase + (leg % 2) * .5 - (leg < 2 ? FORE_LAG : 0)
  return clock - Math.floor(clock)
}

/** Forward offset, clearance and toe pitch. Leg order is FL, FR, HL, HR. */
export function sampleStride(phase: number, leg: number, legScale: number): [number, number, number] {
  const front = leg < 2
  const u = stridePhase(phase,leg)
  const travel = strideDistance(legScale)
  const planted = (STANCE * 0.5 - u) * travel
  if (u <= STANCE) return [planted, 0, 0]

  // Retract the wrist early, then reach forward and flatten before contact.
  // The forepaw clears the returning hind paw. Both ends of the arch have
  // zero slope and the forward velocity joins the planted segment exactly.
  const t = (u - STANCE) / (1 - STANCE)
  const arch = 16 * t * t * (1 - t) * (1 - t)
  const reach = t * t * (3 - 2 * t) + (front ? 0.016 : -0.012) * arch
  const height = (front ? 0.024 : 0.021) * legScale * arch * (1.34 - 0.68 * t)
  const toe = (front ? 1.0 : 0.73) * arch * (1.01 * t - 0.75)
  return [planted + travel * reach, height, toe]
}
