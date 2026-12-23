import * as THREE from 'three'

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

/**
 * Smooth 360° spring-damped orbit & zoom camera controller.
 * Keeps floor-safe elevation, smoothly tracks the walking cat, and supports optional Dance Stage Cam
 * while STILL allowing free 360° user orbit even during dances!
 */
export class OrbitCameraController {
  // Target state (user manipulated)
  targetYaw = 0.78
  targetTilt = 0.135
  targetZoom = 1.0

  // Smoothed current state
  yaw = 0.78
  tilt = 0.135
  zoom = 1.0

  // Smoothly followed look-at world point
  focus = new THREE.Vector3(0.02, 0.19, 0)
  stageCam = true
  private framing = 1
  private stageYaw: number | undefined

  private readonly homeYaw = 0.78
  private readonly homeTilt = 0.135
  private readonly baseDistance = 0.99
  private fitWidth = 0.48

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
    rollPhase: number,
    isDancing: boolean,
    loaf: number,
    headHeight: number,
    optionsVisible: boolean,
    seated = 0,
    posedHead?: THREE.Vector3,
    tailReach = 0
  ) {
    const damp = 1 - Math.exp(-12 * dt)

    // Frame the performance separately so exiting returns to the user's orbit.
    const performanceCam = isDancing && this.stageCam
    if (performanceCam && this.stageYaw === undefined) this.stageYaw = this.targetYaw
    if (!performanceCam) this.stageYaw = undefined
    const desiredYaw = performanceCam
      ? -petHeading + 0.08 + Math.sin(time * 0.54) * 0.24 + this.targetYaw - this.stageYaw!
      : this.targetYaw
    const delta = Math.atan2(Math.sin(desiredYaw - this.yaw), Math.cos(desiredYaw - this.yaw))
    this.yaw += delta * (1 - Math.exp(-(performanceCam ? 5.2 : 12) * dt))
    const roll = clamp((rollPhase - 0.16) * 0.82, 0, 1)
    const tiltOffset = performanceCam ? 0.36 : 0.27 * roll
    this.tilt += (Math.min(1.38, this.targetTilt + tiltOffset) - this.tilt) * damp
    this.zoom += (this.targetZoom - this.zoom) * damp

    // Smoothly track the pet's world position as it walks around the room!
    const followSpeed = isWalking ? 8 : 6
    const portrait = clamp((0.82 - camera.aspect) / 0.26, 0, 1)
    const shortScreen = clamp((1080 - window.innerHeight) / 360, 0, 1) * (1 - portrait)
    const panel = optionsVisible ? 1 : 0
    const centerY = isDancing ? 0.174 - 0.02 * portrait - 0.067 * panel :
      0.203 - 0.021 * seated - 0.078 * loaf - .026 * roll - 0.021 * shortScreen
    const closeUp = clamp((this.zoom - 1.08) * 0.56, 0, 1)
    const desiredY = centerY + closeUp * (headHeight - centerY)
    const sideOn = Math.abs(Math.sin(this.yaw + petHeading))
    const extended = isWalking ? sideOn * THREE.MathUtils.smoothstep(tailReach,.26,.388) : 0
    const headBias = (isWalking ? .008 - .06 * extended : 0) - roll * .078
    const x = petPos.x + Math.cos(petHeading) * headBias
    const z = petPos.z - Math.sin(petHeading) * headBias
    const targetX = x + closeUp * ((posedHead?.x ?? x+.12*Math.cos(petHeading)) - x)
    const targetZ = z + closeUp * ((posedHead?.z ?? z-.12*Math.sin(petHeading)) - z)

    const fDamp = 1 - Math.exp(-followSpeed * dt)
    this.focus.x += (targetX - this.focus.x) * fDamp
    this.focus.y += (desiredY - this.focus.y) * fDamp
    this.focus.z += (targetZ - this.focus.z) * fDamp

    // Fit a side-on cat including the tail at 1x, regardless of aspect.
    const width = isWalking ? .71 + .081 * extended : isDancing ? .68 : .39 + (.27 - .15*seated) * sideOn + .20 * roll
    this.fitWidth += (width - this.fitWidth) * damp
    const fov = THREE.MathUtils.degToRad(camera.fov)
    const fitDistance = this.fitWidth / (2 * Math.tan(fov * 0.5) * camera.aspect)
    const extraSpace = isDancing ? 0.042 + 0.11 * shortScreen + 0.205 * panel : 0.056 * shortScreen
    this.framing += (this.baseDistance + .075 * (1-seated-loaf) + .073 * roll + extraSpace - this.framing) * damp
    const dist = Math.max(this.framing, fitDistance) / this.zoom
    const cosT = Math.cos(this.tilt)
    const sinT = Math.sin(this.tilt)
    const cx = this.focus.x + dist * Math.cos(this.yaw) * cosT
    const cy = Math.max(0.06, this.focus.y + dist * sinT)
    const cz = this.focus.z + dist * Math.sin(this.yaw) * cosT

    camera.position.set(cx, cy, cz)
    camera.lookAt(this.focus)
  }
}
