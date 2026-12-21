import * as THREE from 'three'

const { sin, cos, atan2, hypot, max, min, PI } = Math
const TAU = PI * 2

function wrapAngle(a: number): number {
  let r = (a + PI) % TAU
  if (r < 0) r += TAU
  return r - PI
}

/**
 * True root-motion feline walking controller.
 * Moves the pet physically across the sunlit room floor with zero foot sliding,
 * supports autonomous curious roaming AND click-on-floor "come here" targets!
 */
export class PetWalker {
  pos = new THREE.Vector3(0, 0, 0)
  heading = 0 // radians around +Y; 0 means facing +X!
  walkPhase = 0
  speed = 0 // m/s
  normalizedSpeed = 0 // 0..1
  turnRate = 0 // -1..1 for spine curvature

  private target = new THREE.Vector3(0.75, 0, 0.35)
  private pauseTimer = 0
  private hasUserTarget = false
  private desiredIdleHeading: number | null = null
  private roomRadiusX = 1.28
  private roomRadiusZ = 0.98
  private waypointIndex = 0

  // Smooth curated scenic loop waypoints mixed with gentle randomness
  private readonly patrolPoints: [number, number][] = [
    [0.75, 0.42],
    [0.95, -0.45],
    [0.12, -0.78],
    [-0.82, -0.38],
    [-0.95, 0.45],
    [-0.18, 0.72],
    [0.45, 0.15]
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
    this.waypointIndex = (this.waypointIndex + 1 + Math.floor(Math.random() * 2)) % this.patrolPoints.length
    const [bx, bz] = this.patrolPoints[this.waypointIndex]
    const jx = (Math.random() - 0.5) * 0.32
    const jz = (Math.random() - 0.5) * 0.32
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
    this.heading = 0
    this.desiredIdleHeading = null
    this.speed = 0
    this.normalizedSpeed = 0
    this.turnRate = 0
    this.hasUserTarget = false
    this.pauseTimer = 0
  }

  step(dt: number, walkWeight: number, legScale: number, isBeingPetted: boolean) {
    // Slow down gently if user stops to pet the cat while it's walking!
    const active = walkWeight > 0.08 && !isBeingPetted

    if (!active) {
      this.speed *= Math.exp(-8 * dt)
      this.normalizedSpeed = min(1, this.speed / 0.36)
      this.turnRate *= Math.exp(-8 * dt)
      if (this.speed > 0.005) {
        const strideLen = 0.078 * legScale
        this.walkPhase = (this.walkPhase + (this.speed * dt) / (strideLen * 3.333)) % 1
      }
      if (this.desiredIdleHeading !== null) {
        const diff = wrapAngle(this.desiredIdleHeading - this.heading)
        if (Math.abs(diff) < 0.01) {
          this.heading = this.desiredIdleHeading
          this.desiredIdleHeading = null
        } else {
          this.heading = wrapAngle(this.heading + diff * (1 - Math.exp(-5.5 * dt)))
        }
      }
      return
    }
    this.desiredIdleHeading = null

    const dx = this.target.x - this.pos.x
    const dz = this.target.z - this.pos.z
    const dist = hypot(dx, dz)

    if (dist < 0.14) {
      // Arrived! Pause briefly to look around, then pick a fresh spot
      this.speed *= Math.exp(-7 * dt)
      this.turnRate *= Math.exp(-6 * dt)
      this.pauseTimer += dt
      const waitDur = this.hasUserTarget ? 2.4 : 1.15 + Math.random() * 0.8
      if (this.pauseTimer >= waitDur) {
        this.pauseTimer = 0
        this.pickNextRoamTarget()
      }
    } else {
      // Desired heading (+X is angle 0, Three.js rotation.y rotates +X toward -Z -> heading = atan2(-dz, dx))
      const desiredHeading = atan2(-dz, dx)
      const angleDiff = wrapAngle(desiredHeading - this.heading)
      const maxTurn = 2.35 // rad/s graceful feline turn
      const turnStep = max(-maxTurn * dt, min(maxTurn * dt, angleDiff * 3.6 * dt))
      this.heading = wrapAngle(this.heading + turnStep)
      const instantTurn = max(-1, min(1, angleDiff / 1.1))
      this.turnRate += (instantTurn - this.turnRate) * (1 - Math.exp(-7 * dt))

      // Eager happy trot when called by user click, relaxed stroll during autonomous roam!
      const cruiseSpeed = (this.hasUserTarget ? 0.44 : 0.33) * walkWeight
      // Slow gently when making sharp turns or arriving near target
      const turnFactor = max(0.38, cos(min(PI * 0.48, Math.abs(angleDiff))))
      const arriveFactor = min(1, dist / 0.38)
      const targetSpeed = cruiseSpeed * turnFactor * arriveFactor
      this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-5.5 * dt))

      // Advance true root world position along facing vector (+cos(h), 0, -sin(h))
      const stepDist = this.speed * dt
      this.pos.x += cos(this.heading) * stepDist
      this.pos.z += -sin(this.heading) * stepDist

      // Keep cleanly inside walkable oak floor bounds
      this.pos.x = max(-this.roomRadiusX - 0.1, min(this.roomRadiusX + 0.1, this.pos.x))
      this.pos.z = max(-this.roomRadiusZ - 0.1, min(this.roomRadiusZ + 0.1, this.pos.z))

      // Lock gait stride phase mathematically to exact ground distance traveled -> ZERO foot sliding!
      const strideLen = 0.078 * legScale
      const cycleDistance = strideLen * 3.333 // 2 * strideLen / stance(0.60)
      this.walkPhase = (this.walkPhase + stepDist / cycleDistance) % 1
    }

    this.normalizedSpeed = min(1, this.speed / 0.34)
  }
}
