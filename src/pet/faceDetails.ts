import * as THREE from 'three'
import type { PetMorphology } from '../types'
import type { BindRig } from './skeleton'

function createIrisTexture(hexColor: string, isDog: boolean): THREE.CanvasTexture {
  const S = 256
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')!
  const cx = S / 2
  const cy = S / 2

  const base = new THREE.Color(hexColor)
  const dark = base.clone().multiplyScalar(0.36)
  const bright = base.clone().lerp(new THREE.Color('#fff4c4'), 0.42)

  // Sclera / limbal dark ring
  ctx.fillStyle = '#1b1612'
  ctx.fillRect(0, 0, S, S)

  // Rich radial iris gradient
  const grad = ctx.createRadialGradient(cx, cy, S * 0.08, cx, cy, S * 0.47)
  grad.addColorStop(0.0, '#' + bright.getHexString())
  grad.addColorStop(0.52, '#' + base.getHexString())
  grad.addColorStop(0.84, '#' + dark.getHexString())
  grad.addColorStop(1.0, '#14100d')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.47, 0, Math.PI * 2)
  ctx.fill()

  // Delicate radial iris fibers
  ctx.save()
  ctx.translate(cx, cy)
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2
    ctx.rotate((Math.PI * 2) / 96)
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,248,220,0.16)' : 'rgba(20,14,8,0.18)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(S * 0.12, 0)
    ctx.lineTo(S * (0.38 + 0.06 * Math.sin(i * 3.7)), 0)
    ctx.stroke()
  }
  ctx.restore()

  // Pupil: sweet cozy dilated almond pupil for cats, warm round pupil for dogs/bunnies!
  ctx.fillStyle = '#090706'
  ctx.beginPath()
  if (isDog) {
    ctx.arc(cx, cy, S * 0.24, 0, Math.PI * 2)
  } else {
    ctx.ellipse(cx, cy, S * 0.175, S * 0.295, 0, 0, Math.PI * 2)
  }
  ctx.fill()

  // Soft natural upper-eyelid ambient shadow over top of iris (creates gentle, meltingly sweet feline gaze!)
  const lidShadow = ctx.createLinearGradient(0, cy - S * 0.46, 0, cy + S * 0.05)
  lidShadow.addColorStop(0.0, 'rgba(18, 13, 10, 0.56)')
  lidShadow.addColorStop(0.45, 'rgba(18, 13, 10, 0.16)')
  lidShadow.addColorStop(1.0, 'rgba(18, 13, 10, 0.0)')
  ctx.fillStyle = lidShadow
  ctx.fillRect(0, 0, S, S)

  // Warm sunlit window catchlights (gives eyes instant life & soul!)
  ctx.fillStyle = 'rgba(255,253,246,0.96)'
  ctx.beginPath()
  ctx.ellipse(cx - S * 0.11, cy - S * 0.11, S * 0.072, S * 0.092, -0.35, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,246,225,0.72)'
  ctx.beginPath()
  ctx.arc(cx + S * 0.13, cy + S * 0.11, S * 0.036, 0, Math.PI * 2)
  ctx.fill()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export class PetFaceAndPaws {
  group = new THREE.Group()
  private headMount = new THREE.Group()
  private jawMount = new THREE.Group()
  private pawMounts: THREE.Group[] = []
  private upperLids: THREE.Mesh[] = []
  private lowerLids: THREE.Mesh[] = []
  private eyeBalls: THREE.Mesh[] = []
  private tongueMesh!: THREE.Mesh
  private pawPadMeshes: THREE.Mesh[] = []
  private rig: BindRig
  private morph: PetMorphology

  constructor(morph: PetMorphology, rig: BindRig) {
    this.morph = morph
    this.rig = rig
    this.build()
  }

  rebuild(morph: PetMorphology, rig: BindRig) {
    this.dispose()
    this.morph = morph
    this.rig = rig
    this.build()
  }

  getPawPadMeshes(): THREE.Mesh[] {
    return this.pawPadMeshes
  }

  private build() {
    this.group.clear()
    this.headMount = new THREE.Group()
    this.jawMount = new THREE.Group()
    this.headMount.matrixAutoUpdate = false
    this.jawMount.matrixAutoUpdate = false
    this.upperLids = []
    this.lowerLids = []
    this.eyeBalls = []
    this.pawMounts = []
    this.pawPadMeshes = []

    const hx = this.rig.head[0]
    const hy = this.rig.head[1]
    const mzOff = (this.morph.muzzleLength - 1.0) * 0.034
    const isDog = this.morph.muzzleLength > 1.2 || this.morph.earStyle === 'floppy' || this.morph.earStyle === 'shiba'

    // --- 1. EXPRESSIVE GLOSSY EYES & ANIMATED EYELIDS ---
    // Build a custom forward-facing (+X) planar-UV eyeball so the bright iris, vertical pupil,
    // and twin sunlit catchlights are guaranteed to face dead-on forward with zero distortion!
    const eyeRadius = 0.0132
    const eyeGeo = new THREE.SphereGeometry(eyeRadius, 28, 22)
    const ePos = eyeGeo.attributes.position as THREE.BufferAttribute
    const eUv = eyeGeo.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < ePos.count; i++) {
      const ex = ePos.getX(i)
      const ey = ePos.getY(i)
      const ez = ePos.getZ(i)
      if (ex > -0.002) {
        // Front hemisphere maps (z, y) cleanly into iris circle (u, v) in [0..1]
        const u = 0.5 - (ez / (eyeRadius * 1.18)) * 0.5
        const v = 0.5 + (ey / (eyeRadius * 1.18)) * 0.5
        eUv.setXY(i, Math.max(0.01, Math.min(0.99, u)), Math.max(0.01, Math.min(0.99, v)))
      } else {
        eUv.setXY(i, 0.02, 0.02)
      }
    }
    eUv.needsUpdate = true

    const corneaGeo = new THREE.SphereGeometry(eyeRadius * 1.04, 22, 16)
    const corneaMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      specular: 0xffffff,
      shininess: 260,
      transparent: true,
      opacity: 0.14,
      depthWrite: false
    })

    // Separate top (+Y) and bottom (-Y) spherical caps — NO rotation.x flip, so pure rotation.z
    // deterministically tucks both lids behind -X when open and sweeps them shut over +X when blinking!
    const upperLidGeo = new THREE.SphereGeometry(eyeRadius * 1.08, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48)
    const lowerLidGeo = new THREE.SphereGeometry(eyeRadius * 1.08, 22, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
    const lidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f0dfc8'),
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide
    })
    const lashRimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2a1e18'),
      roughness: 0.5
    })

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1
      const eyeColor = i === 1 && this.morph.eyeColorRight ? this.morph.eyeColorRight : this.morph.eyeColor
      const irisTex = createIrisTexture(eyeColor, isDog)
      const eyeMat = new THREE.MeshStandardMaterial({
        map: irisTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: irisTex,
        emissiveIntensity: 0.48, // luminous translucent sunlit cat iris!
        roughness: 0.08,
        metalness: 0.0
      })

      const eyeAnchor = new THREE.Group()
      // Nestled naturally inside the cat's plush eye sockets
      eyeAnchor.position.set(hx + 0.0415, hy + 0.0085, side * 0.0235)
      // Gentle natural feline eye divergence
      eyeAnchor.rotation.y = side * -0.20

      const eyeball = new THREE.Mesh(eyeGeo, eyeMat)
      const cornea = new THREE.Mesh(corneaGeo, corneaMat)
      eyeAnchor.add(eyeball, cornea)
      this.eyeBalls.push(eyeball)

      // Upper (+Y cap): +1.40 rad tucks pole behind -X (wide open), -0.35 closes smoothly over top!
      const upperLid = new THREE.Mesh(upperLidGeo, lidMat)
      upperLid.rotation.z = 1.38
      // Lower (-Y cap): -1.40 rad tucks pole behind -X (wide open), +0.35 closes smoothly from bottom!
      const lowerLid = new THREE.Mesh(lowerLidGeo, lidMat)
      lowerLid.rotation.z = -1.42
      eyeAnchor.add(upperLid, lowerLid)
      this.upperLids.push(upperLid)
      this.lowerLids.push(lowerLid)

      // Delicate almond dark eyeliner rim around front of socket
      const rim = new THREE.Mesh(new THREE.TorusGeometry(eyeRadius * 0.96, 0.0013, 8, 28), lashRimMat)
      rim.rotation.y = Math.PI * 0.5
      rim.position.x = 0.0046
      rim.scale.set(1.04, 0.94, 1.0)
      eyeAnchor.add(rim)

      this.headMount.add(eyeAnchor)
    }

    // --- 2. WET TEXTURED NOSE LEATHER ---
    const noseShape = new THREE.Shape()
    noseShape.moveTo(0, -0.0055)
    noseShape.bezierCurveTo(0.009, -0.003, 0.011, 0.0055, 0.004, 0.0065)
    noseShape.bezierCurveTo(0.001, 0.007, -0.001, 0.007, -0.004, 0.0065)
    noseShape.bezierCurveTo(-0.011, 0.0055, -0.009, -0.003, 0, -0.0055)
    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.0025,
      bevelSegments: 4
    })
    noseGeo.center()
    noseGeo.rotateY(Math.PI * 0.5)
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.morph.noseColor),
      roughness: 0.34,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25
    })
    const nose = new THREE.Mesh(noseGeo, noseMat)
    nose.position.set(hx + 0.068 + mzOff, hy - 0.007, 0)
    nose.scale.setScalar(isDog ? 1.35 : 1.0)
    this.headMount.add(nose)

    // Subtle dark philtrum & cute ":3" feline smile line
    const smileCurveL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx + 0.067 + mzOff, hy - 0.013, 0),
      new THREE.Vector3(hx + 0.064 + mzOff, hy - 0.020, 0.005),
      new THREE.Vector3(hx + 0.056 + mzOff, hy - 0.021, 0.013),
      new THREE.Vector3(hx + 0.049 + mzOff, hy - 0.019, 0.017)
    ])
    const smileCurveR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx + 0.067 + mzOff, hy - 0.013, 0),
      new THREE.Vector3(hx + 0.064 + mzOff, hy - 0.020, -0.005),
      new THREE.Vector3(hx + 0.056 + mzOff, hy - 0.021, -0.013),
      new THREE.Vector3(hx + 0.049 + mzOff, hy - 0.019, -0.017)
    ])
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x3a2520, roughness: 0.65 })
    this.headMount.add(
      new THREE.Mesh(new THREE.TubeGeometry(smileCurveL, 12, 0.0012, 6, false), mouthMat),
      new THREE.Mesh(new THREE.TubeGeometry(smileCurveR, 12, 0.0012, 6, false), mouthMat)
    )

    // --- 3. DELICATE CURVED WHISKERS & EYEBROW VIBRISSAE ---
    const whiskerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.morph.whiskerColor),
      roughness: 0.35,
      transparent: true,
      opacity: 0.88
    })
    for (const side of [1, -1]) {
      // 4 cheek whiskers per side
      for (let w = 0; w < 4; w++) {
        const yOff = -0.014 - w * 0.0032
        const xStart = hx + 0.055 + mzOff * 0.7 - w * 0.0025
        const spread = 0.072 + (w === 1 ? 0.016 : 0) - w * 0.004
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(xStart, hy + yOff, side * 0.020),
          new THREE.Vector3(xStart + 0.004 - w * 0.004, hy + yOff - 0.002, side * (0.020 + spread * 0.52)),
          new THREE.Vector3(xStart - 0.016 - w * 0.005, hy + yOff - 0.013 - w * 0.002, side * (0.020 + spread))
        ])
        const geo = new THREE.TubeGeometry(curve, 10, 0.00058, 4, false)
        this.headMount.add(new THREE.Mesh(geo, whiskerMat))
      }
      // 2 cute eyebrow vibrissae per side
      for (let b = 0; b < 2; b++) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(hx + 0.036, hy + 0.025 + b * 0.004, side * (0.022 + b * 0.004)),
          new THREE.Vector3(hx + 0.044, hy + 0.038 + b * 0.005, side * (0.036 + b * 0.006)),
          new THREE.Vector3(hx + 0.042, hy + 0.048 + b * 0.006, side * (0.048 + b * 0.008))
        ])
        this.headMount.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.00048, 4, false), whiskerMat))
      }
    }

    // --- 4. INNER MOUTH & PINK TONGUE (attached to Jaw bone 5 for meows & dance!) ---
    const innerMouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x6b2832, roughness: 0.5 })
    )
    innerMouth.position.set(hx + 0.046 + mzOff * 0.5, hy - 0.024, 0)
    innerMouth.scale.set(1.1, 0.65, 0.95)
    this.jawMount.add(innerMouth)

    const tongueMat = new THREE.MeshPhysicalMaterial({
      color: 0xe98c96,
      roughness: 0.35,
      clearcoat: 0.45
    })
    this.tongueMesh = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 14, 10), tongueMat)
    this.tongueMesh.position.set(hx + 0.055 + mzOff * 0.6, hy - 0.025, 0)
    this.tongueMesh.scale.set(1.4, 0.38, 0.88)
    this.jawMount.add(this.tongueMesh)

    // --- 5. SQUISHY PINK PAW PADS ("TOE BEANS" — clickable for paw tickle reflex!) ---
    const padMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.morph.pawPadColor),
      roughness: 0.45,
      clearcoat: 0.2
    })
    const mainPadGeo = new THREE.SphereGeometry(0.0095, 12, 10)
    const toePadGeo = new THREE.SphereGeometry(0.0046, 10, 8)

    const pawList: Array<{ boneIdx: number; pos: [number, number, number]; legIdx: number }> = [
      { boneIdx: 16, pos: this.rig.fl[3], legIdx: 0 },
      { boneIdx: 19, pos: this.rig.fr[3], legIdx: 1 },
      { boneIdx: 22, pos: this.rig.hl[3], legIdx: 2 },
      { boneIdx: 25, pos: this.rig.hr[3], legIdx: 3 }
    ]

    for (const p of pawList) {
      const mount = new THREE.Group()
      mount.matrixAutoUpdate = false
      mount.userData = { boneIdx: p.boneIdx, legIdx: p.legIdx }

      // Main metacarpal cushion on the underside of the paw
      const mainPad = new THREE.Mesh(mainPadGeo, padMat)
      mainPad.position.set(p.pos[0] - 0.002, p.pos[1] - 0.0125, p.pos[2])
      mainPad.scale.set(1.15, 0.48, 1.1)
      mainPad.userData = { isPawPad: true, legIdx: p.legIdx }
      mount.add(mainPad)
      this.pawPadMeshes.push(mainPad)

      // 4 adorable little toe beans arranged in an arc!
      const toeOffsets: [number, number][] = [
        [0.012, -0.009],
        [0.0155, -0.003],
        [0.0155, 0.003],
        [0.012, 0.009]
      ]
      for (const [tx, tz] of toeOffsets) {
        const toe = new THREE.Mesh(toePadGeo, padMat)
        toe.position.set(p.pos[0] + tx, p.pos[1] - 0.0118, p.pos[2] + tz)
        toe.scale.set(1.1, 0.55, 0.95)
        toe.userData = { isPawPad: true, legIdx: p.legIdx }
        mount.add(toe)
        this.pawPadMeshes.push(toe)
      }

      this.pawMounts.push(mount)
      this.group.add(mount)
    }

    this.group.add(this.headMount, this.jawMount)
  }

  update(boneMatrices: THREE.Matrix4[], blink: number, happySquint: number, jawOpen: number, lookX: number, lookY: number) {
    this.headMount.matrix.copy(boneMatrices[4])
    this.headMount.matrixWorldNeedsUpdate = true

    this.jawMount.matrix.copy(boneMatrices[5])
    this.jawMount.matrixWorldNeedsUpdate = true
    this.tongueMesh.visible = jawOpen > 0.04

    // Eyelid closure (blinking + blissful squinting when being petted!)
    // upperLid: +1.38 = fully open (tucked behind -X), -0.45 = closed over upper half of +X
    // lowerLid: -1.42 = fully open (tucked behind -X), +0.35 = closed over lower half of +X
    const shut = Math.min(1, Math.max(blink, happySquint * 0.82))
    for (let i = 0; i < 2; i++) {
      this.upperLids[i].rotation.z = 1.38 - shut * 1.82
      this.lowerLids[i].rotation.z = -1.42 + shut * 1.72
      // Subtle eye gaze tracking toward cursor/hand
      this.eyeBalls[i].rotation.y = lookX * 0.16
      this.eyeBalls[i].rotation.z = lookY * 0.12
    }

    for (const mount of this.pawMounts) {
      const bIdx = mount.userData.boneIdx as number
      mount.matrix.copy(boneMatrices[bIdx])
      mount.matrixWorldNeedsUpdate = true
    }
  }

  dispose() {
    this.group.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose())
        else obj.material.dispose()
      }
    })
    this.group.clear()
  }
}
