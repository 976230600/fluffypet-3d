import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PetMorphology } from '../types'
import type { FaceLandmarks } from './glbCatLoader'

/** Tapered whiskers and brow hairs, attached to the moving skull. */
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

    const roots = this.face.follicles
    const strands: THREE.BufferGeometry[] = []
    const addHair = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, width: number) => {
      const path = new THREE.QuadraticBezierCurve3(a, b, c)
      const geometry = new THREE.TubeGeometry(path, 14, width, 4, false)
      const pos = geometry.getAttribute('position')
      const point = new THREE.Vector3()
      for (let j = 0; j <= 14; j++) {
        const t = j / 14
        const axis = path.getPointAt(t)
        for (let k = j * 5; k < j * 5 + 5; k++) {
          const emergence = THREE.MathUtils.smoothstep(t,0,roots ? .061 : .21)
          point.fromBufferAttribute(pos,k).lerp(axis,1 - (1 - 0.92*t*t) * emergence)
          pos.setXYZ(k,point.x,point.y,point.z)
        }
      }
      strands.push(geometry)
    }
    const dango = this.face.corneaDepth !== undefined
    const adult = this.morph.frame === 'adult'
    const length = this.isDog ? 0.04 : adult ? 0.088 : 0.084
    for (const side of [1, -1]) {
      const pad = side > 0 ? this.face.whiskerL : this.face.whiskerR
      const eye = side > 0 ? this.face.eyeL : this.face.eyeR
      const count = this.isDog ? 3 : (roots?.length ?? 9)
      for (let i = 0; i < count; i++) {
        const row = i / (count - 1)
        if (roots) {
          // Root positions are the exact points used by the follicle shader.
          const [x,y,z] = side<0 && this.face.folliclesR ? this.face.folliclesR[i] : roots[i]
          const root = new THREE.Vector3(x,y,Math.abs(z)*side)
          const phase = Math.sin(i*4.39+side*.74)
          const fan = .056 + .034*Math.sin(i*2.09+.61*side)**2 + .011*(1-row)
          const rise = .013-.021*row+.005*phase
          const guide = root.clone().add(new THREE.Vector3(.015+.003*phase,rise,side*fan*.46))
          const tip = root.clone().add(new THREE.Vector3(-.008-.012*row+.007*phase,
            .009-.038*row+.008*phase,side*fan))
          addHair(root,guide,tip,.000128*(.93+.18*phase))
          continue
        }
        const fan = length * (0.56 + 0.42 * Math.sin(i*1.79 + 0.55)**2 + 0.03*side)
        const root = new THREE.Vector3(pad[0] - 0.007 + 0.0015 * (i % 4), pad[1] + 0.006 - row*0.009,
          pad[2] + side*(i % 3)*0.002)
        const curve = root.clone().add(new THREE.Vector3(0.029 - 0.015*row,
          fan*(0.19-0.13*row), side*fan*0.60))
        const tip = root.clone().add(new THREE.Vector3(-fan*(0.08+0.38*row),
          fan*(0.178-0.58*row + 0.045*Math.sin(i*3.76)), side*fan))
        addHair(root,curve,tip, (adult ? 0.000245 : 0.00031) * (1 - 0.23*(i%2)))
      }
      if (this.isDog) continue
      for (let i = 0; i < 3; i++) {
        const root = new THREE.Vector3(eye[0] - (adult ? .009 : .012), eye[1] + (adult ? .015 : .011) + i*0.002,
          eye[2] + side*0.0018*i)
        const anchor = (side > 0 ? this.face.browL : this.face.browR)?.[i]
        if (anchor) root.fromArray(anchor)
        else if (dango) root.x -= .003
        const tip = root.clone().add(new THREE.Vector3(-0.004 + i*0.003,(adult ? .027 : .032)+0.008*Math.sin(i*4+side),side*(0.009+0.009*i)))
        const curve = root.clone().lerp(tip,0.5).add(new THREE.Vector3(0.008,0.009,-side*0.003))
        addHair(root,curve,tip,dango ? .000115 : .00018)
      }
    }
    const whiskers = new THREE.Mesh(mergeGeometries(strands), new THREE.MeshBasicMaterial({
      color: this.morph.whiskerColor, transparent: true,
      opacity: this.isDog ? 0.43 : dango ? .76 : .67, depthWrite: false
    }))
    for (const g of strands) g.dispose()
    whiskers.renderOrder = 2
    this.headMount.add(whiskers)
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
