import * as THREE from 'three'

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

/**
 * Smooth 360° spring-damped orbit & zoom camera controller.
 * Keeps floor-safe elevation, smoothly tracks the walking cat, and supports optional Dance Stage Cam
 * while STILL allowing free 360° user orbit even during dances!
 */
export class OrbitCameraController {
  // Target state (user manipulated)
  targetYaw = 0.68
  targetTilt = 0.21
  targetZoom = 1.0

  // Smoothed current state
  yaw = 0.68
  tilt = 0.21
  zoom = 1.0

  // Smoothly followed look-at world point
  focus = new THREE.Vector3(0.01, 0.175, 0)
  stageCam = false

  private readonly homeYaw = 0.72
  private readonly homeTilt = 0.17
  private readonly baseDistance = 1.24

  orbit(deltaYaw: number, deltaTilt: number) {
    this.targetYaw += deltaYaw
    this.targetTilt = clamp(this.targetTilt + deltaTilt, 0.04, 1.38)
  }

  zoomBy(factor: number) {
    this.targetZoom = clamp(this.targetZoom * factor, 0.58, 3.2)
  }

  setZoom(val: number) {
    this.targetZoom = clamp(val, 0.58, 3.2)
  }

  reset() {
    const turns = Math.round((this.targetYaw - this.homeYaw) / (Math.PI * 2))
    this.targetYaw = this.homeYaw + turns * Math.PI * 2
    this.targetTilt = this.homeTilt
    this.targetZoom = 1.0
  }

  update(
    camera: THREE.PerspectiveCamera,
    dt: number,
    time: number,
    petPos: THREE.Vector3,
    petHeading: number,
    isWalking: boolean,
    isBellyUp: boolean,
    isDancing: boolean
  ) {
    const damp = 1 - Math.exp(-12 * dt)

    // Optional playful Dance Stage Camera gently orbits around the dancing cat!
    if (isDancing && this.stageCam) {
      const desiredYaw = -petHeading + Math.sin(time * 0.45) * 0.55
      const diff = Math.atan2(Math.sin(desiredYaw - this.targetYaw), Math.cos(desiredYaw - this.targetYaw))
      this.targetYaw += diff * (1 - Math.exp(-2.5 * dt))
      this.targetTilt += (0.28 - this.targetTilt) * (1 - Math.exp(-2.5 * dt))
      this.targetZoom += (1.06 - this.targetZoom) * (1 - Math.exp(-2.5 * dt))
    }

    this.yaw += (this.targetYaw - this.yaw) * damp
    this.tilt += (this.targetTilt - this.tilt) * damp
    this.zoom += (this.targetZoom - this.zoom) * damp

    // Smoothly track the pet's world position as it walks around the room!
    const followSpeed = isWalking ? 4.2 : 5.5
    const desiredY = isBellyUp ? 0.12 : isDancing ? 0.185 : 0.172
    // Subtle forward bias toward pet's head when zoomed in!
    const headBias = clamp((this.zoom - 1.1) * 0.55, 0, 1) * 0.14
    const targetX = petPos.x + Math.cos(petHeading) * headBias
    const targetZ = petPos.z - Math.sin(petHeading) * headBias

    const fDamp = 1 - Math.exp(-followSpeed * dt)
    this.focus.x += (targetX - this.focus.x) * fDamp
    this.focus.y += (desiredY - this.focus.y) * fDamp
    this.focus.z += (targetZ - this.focus.z) * fDamp

    const dist = this.baseDistance / this.zoom
    const cosT = Math.cos(this.tilt)
    const sinT = Math.sin(this.tilt)
    const cx = this.focus.x + dist * Math.cos(this.yaw) * cosT
    const cy = Math.max(0.06, this.focus.y + dist * sinT)
    const cz = this.focus.z + dist * Math.sin(this.yaw) * cosT

    camera.position.set(cx, cy, cz)
    camera.lookAt(this.focus)
  }
}
