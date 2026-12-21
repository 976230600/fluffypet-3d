import * as THREE from 'three'
import type { PetMorphology } from '../types'
import type { FaceLandmarks } from './glbCatLoader'

/**
 * Delicate 3D sunlit whiskers & eyebrow vibrissae anchored precisely to the sculpted GLB muzzle & brow.
 * Sculpted eyes, eyelids (live conformal blink/happy-squint shader), wet nose, and paws belong natively
 * to the 19.5k-tri GLB mesh — ZERO protruding eyeball spheres and ZERO detached floating paw pads!
 */
export class PetFaceAndPaws {
  group = new THREE.Group()
  private headMount = new THREE.Group()
  private morph: PetMorphology
  private face: FaceLandmarks
  private isDog = false

  constructor(morph: PetMorphology, face: FaceLandmarks, isDog = false) {
    this.morph = morph
    this.face = face
    this.isDog = isDog
    this.build()
  }

  rebuild(morph: PetMorphology, face: FaceLandmarks, isDog = false) {
    this.dispose()
    this.morph = morph
    this.face = face
    this.isDog = isDog
    this.build()
  }

  private build() {
    this.group.clear()
    this.headMount = new THREE.Group()
    this.headMount.matrixAutoUpdate = false

    // Delicate semi-translucent sunlit whiskers catching the warm room rim light!
    const whiskerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.morph.whiskerColor || '#fff9ee'),
      emissive: new THREE.Color('#fff5e0'),
      emissiveIntensity: 0.14,
      roughness: 0.35,
      transparent: true,
      opacity: this.isDog ? 0.55 : 0.84
    })

    const wl = this.face.whiskerL
    const wr = this.face.whiskerR
    const el = this.face.eyeL
    const er = this.face.eyeR

    const cheekCount = this.isDog ? 3 : 4
    const spreadScale = this.isDog ? 0.52 : 1.0

    for (const side of [1, -1]) {
      const pad = side > 0 ? wl : wr
      const eye = side > 0 ? el : er

      // Cheek whiskers anchored right inside the sculpted muzzle whisker pad
      for (let w = 0; w < cheekCount; w++) {
        const yOff = 0.002 - w * 0.0032
        const xStart = pad[0] - w * 0.002
        const zStart = pad[2] * 0.86
        const spread = (0.068 + (w === 1 ? 0.015 : 0) - w * 0.004) * spreadScale

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(xStart, pad[1] + yOff, zStart),
          new THREE.Vector3(xStart + 0.004 - w * 0.003, pad[1] + yOff - 0.001, zStart + side * spread * 0.50),
          new THREE.Vector3(xStart - 0.014 - w * 0.005, pad[1] + yOff - 0.011 - w * 0.002, zStart + side * spread)
        ])
        const geo = new THREE.TubeGeometry(curve, 10, 0.00046, 4, false)
        this.headMount.add(new THREE.Mesh(geo, whiskerMat))
      }

      // Cute delicate eyebrow vibrissae above sculpted feline eyes
      if (!this.isDog) {
        for (let b = 0; b < 2; b++) {
          const sx = eye[0] - 0.003
          const sy = eye[1] + this.face.eyeRadius * 1.15 + b * 0.003
          const sz = eye[2] + side * (0.002 + b * 0.004)
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, sy, sz),
            new THREE.Vector3(sx + 0.007, sy + 0.013 + b * 0.003, sz + side * 0.013),
            new THREE.Vector3(sx + 0.004, sy + 0.023 + b * 0.004, sz + side * 0.025)
          ])
          this.headMount.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.00038, 4, false), whiskerMat))
        }
      }
    }

    this.group.add(this.headMount)
  }

  update(boneMatrices: THREE.Matrix4[]) {
    this.headMount.matrix.copy(boneMatrices[4])
    this.headMount.matrixWorldNeedsUpdate = true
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
