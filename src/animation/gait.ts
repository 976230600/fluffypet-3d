// One lateral sequence per 0.97 seconds. A planted sole gives way to
// toe support for the last 5% before the next paw leaves the floor.
export const STANCE = .70
export const TOE_OFF = .75
export const PERIOD = .97
const FORE_LAG = .25

export const strideDistance = (legScale:number) => Math.min(.266,.2445*Math.sqrt(legScale))

export function stridePhase(phase:number,leg:number) {
  const clock=phase+(leg%2)*.5-(leg<2?FORE_LAG:0)
  return clock-Math.floor(clock)
}

export function swingAmount(u:number) {
  const t=Math.max(0,(u-TOE_OFF)/(1-TOE_OFF))
  return 16*t*t*(1-t)*(1-t)
}

/** Leg order FL, FR, HL, HR. X offset, clearance and paw pitch. */
export function sampleStride(phase:number,leg:number,legScale:number):[number,number,number]{
  const front=leg<2
  const u=stridePhase(phase,leg)
  const travel=strideDistance(legScale)
  const planted=(STANCE*.5-u)*travel
  if(u<=STANCE) return [planted,0,0]
  const t=(u-STANCE)/(1-STANCE)
  const q=Math.max(0,(u-TOE_OFF)/(1-TOE_OFF))
  const arc=swingAmount(u)
  const reach=q*q*(3-2*q)+(front?-.012:-.03)*arc
  const clearance=(front?.036:.0362)*legScale*arc*(1.26-.52*q)
  const pitch=-(front?.82:.565)*16*t*t*(1-t)*(1-t)*(1.71-1.76*t)
  const roll=-.0143*Math.sin(pitch)+.012*(Math.cos(pitch)-1)
  return [planted+travel*reach,clearance+roll,pitch]
}
