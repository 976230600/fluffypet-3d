import * as THREE from 'three'
import { PERIOD, strideDistance } from './gait'

const { sin, cos, atan2, hypot, max, min, PI } = Math
const TAU = PI * 2

function wrapAngle(a: number): number {
  let r = (a + PI) % TAU
  if (r < 0) r += TAU
  return r - PI
}

// +X is forward. The same stride length drives world displacement and paw motion.
export class PetWalker {
  pos = new THREE.Vector3(0, 0, 0)
  heading = 0 // radians around +Y; 0 means facing +X!
  walkPhase = 0
  speed = 0 // m/s
  normalizedSpeed = 0 // 0..1
  turnRate = 0 // -1..1 for spine curvature

  private target = new THREE.Vector3(0.75, 0, 0.35)
  private pauseTimer = 0
  private pauseDuration = 1.5
  private hasUserTarget = false
  private desiredIdleHeading: number | null = null
  private roomRadiusX = 1.28
  private roomRadiusZ = 0.98
  private waypointIndex = -1

  // Long sides and rounded corners, visited in order. Skipping a corner
  // here would force an about-face immediately after a rest.
  private readonly patrolPoints: [number, number][] = [
    [.83,.16], [.69,-.61], [-.74,-.62], [-.92,.31], [-.35,.63], [.80,.59]
  ]

  setUserTarget(worldX: number, worldZ: number) {
    // Clamp cleanly within walkable wooden floor area
    const tx = max(-this.roomRadiusX, min(this.roomRadiusX, worldX))
    const tz = max(-this.roomRadiusZ, min(this.roomRadiusZ, worldZ))
    this.target.set(tx, 0, tz)
    this.hasUserTarget = true
    this.pauseTimer = 0
  }

  pickNextRoamTarget() {
    this.pauseTimer = 0
    this.pauseDuration = 1.15 + Math.random() * 0.8
    this.waypointIndex = (this.waypointIndex + 1) % this.patrolPoints.length
    const [bx, bz] = this.patrolPoints[this.waypointIndex]
    const jx = (Math.random() - 0.5) * 0.072
    const jz = (Math.random() - 0.5) * 0.072
    this.target.set(
      max(-this.roomRadiusX, min(this.roomRadiusX, bx + jx)),
      0,
      max(-this.roomRadiusZ, min(this.roomRadiusZ, bz + jz))
    )
    this.hasUserTarget = false
  }

  faceToward(worldX: number, worldZ: number, angleOffset = 0.42) {
    const dx = worldX - this.pos.x
    const dz = worldZ - this.pos.z
    if (hypot(dx, dz) > 0.05) {
      const toCam = atan2(-dz, dx)
      // Only turn if facing away from viewer so normal Sit/Loaf/Stand clicks stay steady
      if (Math.abs(wrapAngle(toCam - this.heading)) > 1.15) {
        this.desiredIdleHeading = wrapAngle(toCam + angleOffset)
      }
    }
  }

  resetToCenter() {
    this.pos.set(0, 0, 0)
    this.waypointIndex = -1
    this.heading = 0
    this.desiredIdleHeading = null
    this.walkPhase = 0
    this.speed = 0
    this.normalizedSpeed = 0
    this.turnRate = 0
    this.hasUserTarget = false
    this.pauseTimer = 0
  }

  step(dt: number, walkWeight: number, legScale: number, isBeingPetted: boolean) {
    const active = walkWeight > 0.08 && !isBeingPetted
    const stride = strideDistance(legScale)
    let targetSpeed = 0
    let targetTurn = 0
    const startHeading = this.heading
    if (active) {
      this.desiredIdleHeading = null
      const dx = this.target.x - this.pos.x
      const dz = this.target.z - this.pos.z
      const dist = hypot(dx, dz)
      if (dist < 0.036) {
        this.pauseTimer += dt
        if (this.pauseTimer >= (this.hasUserTarget ? 2.4 : this.pauseDuration)) {
          this.pauseTimer = 0
          this.pickNextRoamTarget()
        }
      } else {
        const diff = wrapAngle(atan2(-dz, dx) - this.heading)
        // Limit curvature as well as angular velocity. Turn across a
        // broad arc, easing into the selected point for the last step.
        const alignment = .79 + .21 * max(0, cos(diff))
        const braking = min(1, dist / .173)
        targetSpeed = stride / PERIOD * walkWeight * alignment * braking
        const steering = max(-1, min(1, diff / .49))
        targetTurn = steering * min(1, targetSpeed / .132)
        // A very near target can lie inside the turning circle. If it
        // is already beside a forepaw, stop instead of orbiting it.
        if (dist < .149 && Math.abs(diff) > 1.18) {
          targetSpeed=targetTurn=0
          this.pauseTimer+=dt
          if(this.pauseTimer>2.4)this.pickNextRoamTarget()
        }
      }
    } else if (this.desiredIdleHeading !== null && !isBeingPetted) {
      const diff = wrapAngle(this.desiredIdleHeading - this.heading)
      const step = diff * (1 - Math.exp(-4.5 * dt))
      this.heading = wrapAngle(this.heading + max(-.62 * dt, min(.62 * dt, step)))
      if (Math.abs(diff) < 0.01) this.desiredIdleHeading = null
    }

    this.turnRate += (targetTurn - this.turnRate) * (1 - Math.exp(-5.2 * dt))
    if (active) this.heading = wrapAngle(this.heading + .58 * this.turnRate * dt)
    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-(active ? 4.8 : 7.2) * dt))
    if (this.speed < 0.0005) this.speed = 0
    // Integrate around the midpoint of a turn, even across the +/- PI seam.
    const heading = startHeading + 0.5 * wrapAngle(this.heading - startHeading)
    const { x, z } = this.pos
    this.pos.x = max(-this.roomRadiusX - 0.1, min(this.roomRadiusX + 0.1, x + cos(heading) * this.speed * dt))
    this.pos.z = max(-this.roomRadiusZ - 0.1, min(this.roomRadiusZ + 0.1, z - sin(heading) * this.speed * dt))

    // Shorten the arc on approach. Advance by actual ground travel so the
    // supporting paw cancels forward motion on a straight, level stride.
    const fullStride = stride * (active ? walkWeight : 1)
    const cadence=1/PERIOD
    this.normalizedSpeed=min(1,this.speed/(fullStride*cadence))
    if (!this.normalizedSpeed) return
    const travel=hypot(this.pos.x-x,this.pos.z-z)
    this.walkPhase=(this.walkPhase+travel/(fullStride*this.normalizedSpeed))%1
  }
}
