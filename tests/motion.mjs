import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Matrix4, Ray, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createServer } from 'vite'

// Use the same TypeScript modules and GLBs as the browser, without a DOM or a listening port.
const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true }, appType: 'custom'
})
const [{ PRESET_PETS }, { bindGlbPetSurface, getModelKeyForPreset }, { PetSkeleton, sampleStride, strideDistance, STANCE },
  { PetReactionSystem, pickPetBody }, { PetWalker }, { DanceController, DANCE_LIST }, { MUSIC_TRACKS }] =
  await Promise.all(['pet/presets', 'pet/glbCatLoader', 'pet/skeleton', 'animation/reactions',
    'animation/walker', 'animation/dances', 'audio/soundEngine'].map(path => vite.ssrLoadModule(`/src/${path}.ts`)))
    .finally(() => vite.close())

const dt = 1 / 60
const loader = new GLTFLoader().register(() => ({
  name: 'geometryOnly', loadTexture: async () => new Texture()
}))

async function bindModel(key, morph) {
  const file = await readFile(new URL(`../public/models/${key}.glb`, import.meta.url))
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
  scene.updateMatrixWorld()
  const mesh = scene.getObjectByProperty('isMesh', true)
  const { attributes, index } = mesh.geometry.applyMatrix4(mesh.matrixWorld)
  return bindGlbPetSurface(key, morph, {
    sculpt: mesh.geometry, positions: attributes.position.array, normals: attributes.normal.array, uvs: attributes.uv.array,
    indices: index.array, baseColorTex: new Texture(), normalTex: null, roughnessTex: null
  })
}

test('Dango is one closed adult surface with rigid, symmetric eyes and attached fur', async () => {
  const { morph } = PRESET_PETS.find(p => p.id === 'dango')
  const s = await bindModel('dango', morph)
  const { positions: p, indices: tri, skinWeights, skinIndices, normals, furFlows, face } = s
  const count = p.length / 3
  const edges = new Map()
  const parent = Uint32Array.from({length:count},(_,i)=>i)
  function root(i) {
    while (parent[i]!==i) i=parent[i]=parent[parent[i]]
    return i
  }
  for (let k = 0; k < tri.length; k++) {
    const a = tri[k], b = tri[k % 3 === 2 ? k - 2 : k + 1]
    const key = Math.min(a,b) * count + Math.max(a,b)
    const entry = edges.get(key) ?? { uses: 0, sum: 0 }
    parent[root(a)] = root(b)
    entry.uses++
    entry.sum += Math.sign(b-a)
    edges.set(key,entry)
  }
  assert.ok([...edges.values()].every(e => e.uses === 2 && e.sum === 0))
  assert.ok(parent.every((_,i)=>root(i)===root(0)))
  assert.equal(morph.frame,'adult')
  assert.equal(count - edges.size + tri.length / 3, 2)
  const active = new Set()
  const depths = [-Infinity,-Infinity]
  const n = new Vector3(), dir = new Vector3()
  let front=-Infinity,rear=Infinity
  let faceWidth = 0, chestWidth = 0, shoulder = 0, belly = Infinity
  const points = new Set()
  const key = (x,y,z) => [x,y,z].map(v=>Math.round(v*1e6)).join(',')
  const mirrored=[]
  const rig=s.rig
  let chin=Infinity, crown=-Infinity, earTip=-Infinity, tufts=0
  for (let i = 0; i < count; i++) {
    const [x,y,z] = p.subarray(i*3, i*3+3)
    const weights = skinWeights.subarray(i*4,i*4+4)
    assert.ok(Math.abs(weights.reduce((a,b)=>a+b,0)-1) < 1e-5)
    for (let k = 0; k < 4; k++) {
      assert.ok(weights[k] >= 0 && weights[k] <= (k ? weights[k-1] : 1))
      if (weights[k]) active.add(skinIndices[i*4+k])
    }
    n.fromArray(normals,i*3)
    dir.fromArray(furFlows,i*3)
    assert.ok(Math.abs(dir.dot(n)) < 1e-4)
    points.add(key(x,y,z))
    mirrored.push(key(x,y,-z))
    if (Math.abs(z)<.009 && x>.135) {
      crown=Math.max(crown,y)
      if (x>.19) chin=Math.min(chin,y)
    }
    if (skinIndices[i*4]===6) earTip=Math.max(earTip,y)
    if (s.furParams[i*4+3]<-.1) tufts++
    if (y>.245 && y<rig.earL[1] && x>.13) faceWidth=Math.max(faceWidth,Math.abs(z)*2)
    if (x>.064 && x<.11 && y>.135 && y<.215) chestWidth=Math.max(chestWidth,Math.abs(z)*2)
    if (x>.066 && x<.11 && skinIndices[i*4]===2) shoulder=Math.max(shoulder,y)
    if (Math.abs(z)<.02 && y>=.166 && y<.186 && skinIndices[i*4]<=2) {
      rear=Math.min(rear,x)
      front=Math.max(front,x)
    }
    if (Math.abs(x)<.026) belly=Math.min(belly,y)
    const eye = z > 0 ? face.eyeL : face.eyeR
    if (x > .19 && Math.hypot(y-eye[1],z-eye[2]) < .010) {
      assert.equal(skinIndices[i*4],4)
      assert.ok(weights[0] > .999)
      // Closing the lids must reveal real short hair. The GPU cuts
      // the open aperture dynamically and the skull cannot be indented.
      assert.ok(s.furParams[i*4] > .13 && s.furParams[i*4] < .45)
      assert.ok(s.furParams[i*4+2]<.001)
      const side = z > 0 ? 0 : 1
      depths[side] = Math.max(depths[side],x)
    }
  }
  assert.equal(active.size,28)
  assert.ok(Math.abs(depths[0]-depths[1])<.0005)
  const paired = mirrored.filter(k=>points.has(k)).length / count
  const [rx,ry,tilt]=face.eyeShapeL
  const projection=face.nose[0]-face.eyeL[0]
  const tail=rig.tail.slice(1).reduce((total,point,i)=>total+new Vector3(...point).distanceTo(new Vector3(...rig.tail[i])),0)
  const torso=rig.chest[0]-rig.pelvis[0]
  console.log({length:front-rear,faceWidth,chestWidth,ratio:faceWidth/chestWidth,shoulder,belly,projection,torso,tail,paired,rx,ry,aspect:rx/ry})
  assert.ok(front-rear>=.335 && front-rear<=.37)
  assert.equal(paired,1)
  const aspect=faceWidth/(crown-chin)
  console.log({aspect,headHeight:crown-chin,earHeight:earTip-rig.earL[1],tufts})
  assert.ok(faceWidth>=.120 && faceWidth<=.123 && crown-chin>=.092 && crown-chin<=.097)
  assert.ok(aspect>=1.32 && aspect<=1.42)
  assert.ok(earTip-rig.earL[1]>=.045 && earTip-rig.earL[1]<=.048 && tufts>100)
  assert.ok(rig.earL[0]>=.152 && rig.earL[0]<=.156)
  assert.ok(face.corneaDepth>=.0028 && face.corneaDepth<=.0035)
  assert.ok(face.orbitAngle>=Math.PI*10/180 && face.orbitAngle<=Math.PI*13/180)
  assert.ok(faceWidth/chestWidth>=.88 && faceWidth/chestWidth<=.90)
  assert.ok(shoulder>=.245 && shoulder<=.265 && belly>=.1 && belly<=.12)
  assert.ok(torso>=.20 && torso<=.225 && tail>=.27 && tail<=.31)
  assert.ok(projection>=.018 && projection<=.021)
  assert.ok(rx>=.0102 && rx<=.0108 && ry>=.0071 && ry<=.0078)
  assert.ok(rx/ry>=1.38 && rx/ry<=1.48)
  const degrees=Math.atan(tilt*ry/rx)*180/Math.PI
  console.log({degrees,front,rear})
  assert.ok(degrees>=9.5 && degrees<=10.2)
  assert.ok(front<.164,'Shoulder should not project beyond the forelegs')
  const spacing = (face.eyeL[2]-face.eyeR[2])/faceWidth
  assert.ok(spacing > .38 && spacing < .415)
  const bridge=(face.eyeL[2]-face.eyeR[2])/(2*rx)-1
  assert.ok(bridge>=1.15 && bridge<=1.35 && face.eyeL[2]>=.0245 && face.eyeL[2]<=.0265)
})

test('Dango keeps head and torso supported on either flank throughout the resting roll', async () => {
  const { morph } = PRESET_PETS.find(p => p.id === 'dango')
  const s = await bindModel('dango', morph)
  const skeleton = new PetSkeleton(s.rig)
  skeleton.setContactSurface(s)
  const vertex = skin(s,skeleton.matrices)
  const p = new Vector3()
  for (const side of [-1,1]) {
    const reactions = new PetReactionSystem()
    reactions.state.roll.side = side
    reactions.state.roll.age = 2.48
    reactions.state.roll.lead = .68
    for (let frame = 0; frame < 50; frame++) {
      skeleton.update({time:frame*.135,weights:[0,1,0,0],walkPhase:0,walkSpeed:0,turnRate:0,
        petIntensity:.5+.5*Math.cos(frame*.25),lookX:0,lookY:0,reaction:reactions.state,dance:null,morph})
      const bottom=[Infinity,Infinity,Infinity]
      for (let i = 0; i < s.positions.length / 3; i++) {
        const bone=s.skinIndices[4*i]
        if (bone >= 14) continue
        const group = bone <= 2 ? 0 : bone < 8 ? 1 : 2
        bottom[group]=Math.min(bottom[group],vertex(i,p).y)
      }
      assert.ok(bottom[0] < .012 && bottom[1] < .012 && bottom[2] < .02, 'torso/head/tail gap in m: '+bottom)
    }
  }
})

// Reconstruct the posed skin independently, before the shader clamps Y to the floor.
function skin(surface, bones) {
  const { positions, skinIndices, skinWeights } = surface
  const tmp = new Vector3()
  return (i, out) => {
    out.set(0, 0, 0)
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      if (!skinWeights[j]) continue
      tmp.fromArray(positions, 3 * i).applyMatrix4(bones[skinIndices[j]])
      out.addScaledVector(tmp, skinWeights[j])
    }
    return out
  }
}

test('a stationary finger does not accumulate strokes, and releasing lets the fur settle', () => {
  const pet = new PetReactionSystem()
  const point = new Vector3(0, 0.2, 0)
  for (let frame = 0; frame < 60; frame++) {
    pet.addBrushStroke(point, frame * dt)
    pet.step(dt, true, 1, false, 0, false)
  }
  assert.equal(pet.brushTrail.length, 1)
  assert.ok(pet.brushTrail[0].strength > 0.5)
  for (let i = 0; i < 24; i++) pet.addBrushStroke(point.setX(0.004 * i), 1 + i * dt)
  assert.ok(pet.brushTrail.length > 0)
  assert.ok(pet.brushTrail.every(p => Math.abs(p.x - point.x) < 0.035 && p.strength <= 1))
  pet.endStroke()
  for (let i = 0; i < 60; i++) pet.step(dt, false, 0, false, 0, false)
  assert.equal(pet.brushTrail.length, 0)
})

test('each supporting paw stays planted and has a smooth landing across the gait loop', () => {
  const scale = 0.91
  const travel = strideDistance(scale)
  const h = 1e-5
  for (let i = 0; i < 4; i++) {
    const offset = (i % 2) * 0.5 + (i < 2 ? 0.79 : 0)
    const at = t => sampleStride(2 + t - offset, i, scale)
    for (let t = 0; t < STANCE; t += 0.05) {
      const [x, y] = at(t)
      assert.ok(Math.abs(x + t * travel - at(0)[0]) < 1e-5 && y < 1e-5)
    }
    assert.ok(at((1 + STANCE) * 0.5)[1] > 0.015)
    for (const t of [0, STANCE]) {
      const left = at(t - h)
      const right = at(t + h)
      assert.ok(Math.abs((right[0] - left[0]) / (2 * h) + travel) < 0.001)
      assert.ok(Math.abs(right[1] - left[1]) / (2 * h) < 0.001)
    }
  }
})

test('waking from a short loaf entry preserves roll phase and gives the cat time to rise', () => {
  const pet = new PetReactionSystem()
  for (let i = 0; i < 260; i++) pet.step(dt, true, 1, true, 1, true)
  const roll = pet.state.roll
  const phase = roll.phase
  assert.ok(roll.bellyUp)
  roll.wake()
  assert.equal(roll.phase, phase)
  let risingFrames = 0
  for (let i = 0; i < 210; i++) {
    pet.step(dt, false, 0, false, 1, false)
    if (roll.gather > 0 && roll.gather < 1) risingFrames++
  }
  assert.ok(!roll.active && risingFrames >= 25)
})

for (const { id, presetPattern, morph } of PRESET_PETS) {
  const key = getModelKeyForPreset(presetPattern, morph.earStyle)
  test(`${id}: matching eyes, paw contact, picking, roll recovery and tail motion`, async () => {
    const surface = await bindModel(key, morph)
    const { positions, skinIndices, skinWeights, rig, face } = surface
    assert.deepEqual(face.eyeShapeL, face.eyeShapeR, 'the two apertures must use identical radii and tilt')
    if (key === 'realistic-kitten') {
      // Compare front-facing eye widths independently of camera foreshortening.
      const centers = [face.eyeL, face.eyeR]
      assert.equal(centers[0][0], centers[1][0])
      assert.equal(centers[0][1], centers[1][1])
      const socketDepth = centers.map(eye => {
        let height = -Infinity
        for (let j = 0; j < positions.length; j += 3) {
          const r = Math.hypot(positions[j + 1] - eye[1], positions[j + 2] - eye[2])
          if (r < 0.008) height = Math.max(height, positions[j])
        }
        return height
      })
      assert.ok(Math.abs(socketDepth[0] - socketDepth[1]) < 0.002)
    }
    const skeleton = new PetSkeleton(rig, surface.isCurledBackTail)
    skeleton.setContactSurface(surface)
    const bones = skeleton.matrices
    const vertex = skin(surface, bones)
    const p = new Vector3()
    const pet = new PetReactionSystem()
    const pose = {
      time: 0, weights: [0, 0, 0, 1], walkPhase: 0, walkSpeed: 0, turnRate: 0,
      petIntensity: 0, lookX: 0, lookY: 0, reaction: pet.state, dance: null, morph
    }
    skeleton.update(pose)
    const paws = [Infinity, Infinity, Infinity, Infinity]
    const tip = new Vector3(...rig.tail.at(-1))
    let tipIndex = 0, closest = Infinity
    for (let i = 0; i < positions.length / 3; i++) {
      // A low, hooked tail can lie beside the haunch without being part of the hind leg.
      let tail = 0, legWeight = 0
      for (let j = i * 4; j < i * 4 + 4; j++) {
        if (skinIndices[j] >= 8 && skinIndices[j] <= 13) tail += skinWeights[j]
        if (skinIndices[j] >= 20) legWeight += skinWeights[j]
      }
      assert.ok(Math.min(tail, legWeight) < 0.1, `tail pulling on hind leg at vertex ${i}`)
      p.fromArray(positions, 3 * i)
      const d = p.distanceToSquared(tip)
      if (d < closest) { closest = d; tipIndex = i }
      if (p.y >= 0.03) continue
      const leg = (p.x > 0 ? 0 : 2) + (p.z > 0 ? 0 : 1)
      paws[leg] = Math.min(paws[leg], vertex(i, p).y)
    }
    if (key==='dango') console.log('Dango paw clearance',paws)
    assert.ok(paws.every(y => Math.abs(y) < (key==='dango' ? 1e-6 : .004)), `standing paw heights (m): ${paws}`)

    const world = new Matrix4().makeRotationY(1.1).setPosition(0.4, 0, -0.2)
    const ray = new Ray(new Vector3(...rig.head).add(new Vector3(0.5, 0.01, 0)), new Vector3(-1, 0, 0))
      .applyMatrix4(bones[4]).applyMatrix4(world)
    const hit = pickPetBody(ray, world, bones, surface)
    assert.equal(hit?.region, 'head')
    assert.ok(ray.distanceToPoint(hit.worldPoint) < 1e-4)
    assert.ok(hit.bindPoint.applyMatrix4(bones[4]).distanceTo(hit.localPoint) < 0.005)

    for (const side of [-1, 1]) {
      const roll = pet.state.roll
      pose.weights = [0, 1, 0, 0]
      pose.dance = null
      pose.petIntensity = 1
      const angle = i => Math.atan2(bones[i].elements[9], bones[i].elements[10])
      for (let frame = 0; frame < 300; frame++) {
        pet.step(dt, true, 1, true, side, true)
        pose.time += dt
        skeleton.update(pose)
        if (!roll.active || frame % 10) continue
        // A single roll should carry the shoulders, pelvis and all four paws together.
        for (const bone of [2, 16, 19, 22, 25]) {
          assert.ok(Math.abs(angle(bone) - angle(0)) < 0.3, `twist at bone ${bone}, frame ${frame}`)
        }
        if (Math.abs(angle(0)) > 0.25) {
          let floor = Infinity
          for (let i = 0; i < positions.length / 3; i++) floor = Math.min(floor, vertex(i, p).y)
          assert.ok(Math.abs(floor) < 0.005, `roll floor (m): ${floor}`)
        }
      }
      assert.ok(roll.bellyUp && angle(0) * side > 1.5, `failed roll toward side ${side}`)
      const dance = new DanceController()
      dance.setActive(side > 0)
      const walk = new PetWalker()
      walk.setUserTarget(1, 0)
      pose.petIntensity = 0
      pose.weights = side > 0 ? [1, 0, 0, 0] : [0, 0, 1, 0]
      for (let i = 0; i < 210; i++) {
        pet.step(dt, false, 0, false, side, false)
        pose.time += dt
        pose.dance = dance.step(roll.active ? 0 : dt, 124)
        walk.step(dt, pose.weights[2], rig.legScale, roll.active)
        skeleton.update({ ...pose, walkPhase: walk.walkPhase, walkSpeed: walk.normalizedSpeed })
      }
      const up = p.set(0, 1, 0).transformDirection(bones[0])
      assert.ok(!roll.active && up.y > 0.8, 'roll did not finish when changing mode')
      if (side > 0) assert.ok(pose.dance?.blend > 0.5)
      else assert.ok(walk.pos.x > 0.1)
    }

    // A large elapsed time exposes phase jumps caused by multiplying time by a varying speed.
    const walker = new PetWalker()
    walker.setUserTarget(1, 0.2)
    pose.weights = [0, 0, 1, 0]
    pose.dance = null
    const previous = new Vector3()
    let peak = 0
    for (let i = 0; i < 180; i++) {
      const paused = i >= 55 && i < 105
      walker.step(dt, 1, rig.legScale, paused)
      if (i === 60) pet.triggerTailSwish()
      pet.step(dt, paused, 0, false, 0, false)
      skeleton.update({ ...pose, time: 900 + i * dt, walkPhase: walker.walkPhase,
        walkSpeed: walker.normalizedSpeed, turnRate: walker.turnRate })
      vertex(tipIndex, p)
      if (i) peak = Math.max(peak, previous.distanceTo(p))
      previous.copy(p)
    }
    assert.ok(walker.pos.x > 0.3)
    assert.ok(peak > 0.00001 && peak < 0.012, `peak local tail jump at 60 Hz (m): ${peak}`)
  })
}

test('Dango adult sitting proportions, roll contacts and dance support', async () => {
  const { morph }=PRESET_PETS.find(p=>p.id==='dango')
  const s=await bindModel('dango',morph)
  const sk=new PetSkeleton(s.rig)
  sk.setContactSurface(s)
  const pose={time:0,weights:[1,0,0,0],walkPhase:0,walkSpeed:0,turnRate:0,
    petIntensity:0,lookX:0,lookY:0,reaction:new PetReactionSystem().state,dance:null,morph}
  const v=skin(s,sk.matrices), point=new Vector3()
  function measure(){
    sk.update(pose)
    const low=Array(7).fill(Infinity)
    let top=0, chin=Infinity, crown=0
    for(let i=0;i<s.positions.length/3;i++){
      const bone=s.skinIndices[4*i]
      const group=bone<=2?0:bone<=7?1:bone<=13?2:bone<26?3+Math.floor((bone-14)/3):bone-21
      const y=v(i,point).y
      low[group]=Math.min(low[group],y)
      if(group===1) {
        top=Math.max(top,y)
        if(Math.abs(s.positions[3*i+2])<.01) {
          if(s.positions[i*3]>.19) chin=Math.min(chin,y)
          crown=Math.max(crown,y)
        }
      }
    }
    return {low,top,chin,crown,ratio:top/(crown-chin)}
  }
  const sit=measure()
  // Measure the seated head without ears and full silhouette including ears.
  assert.ok(sit.top>.349 && sit.top<.365 && sit.crown-sit.chin>=.092 && sit.crown-sit.chin<=.098)
  assert.ok(sit.ratio>=3.55 && sit.ratio<=3.85)
  assert.ok(sit.low.slice(3).every(y=>Math.abs(y)<.003))
  assert.ok(Math.abs(sit.low[2])<.004)
  console.log('Sit',sit)
  pose.weights=[0,1,0,0]
  const roll=pose.reaction.roll
  roll.lead=.68
  for(const side of [-1,1]){
    roll.side=side
    let tip=null
    for(let i=0;i<=96;i++){
      roll.age=roll.lead+1.58*i/96
      pose.time=roll.age
      const {low}=measure()
      assert.ok(Math.abs(Math.min(...low))<.003, 'roll floor '+low)
      assert.ok(low[0]<.012 && low[2]<.012, 'body or tail raised at '+i+' '+low)
      if(i>=42) assert.ok(low[1]<.012,'head unsupported at '+i+' '+low)
      const next=new Vector3(...s.rig.tail[6]).applyMatrix4(sk.matrices[13])
      if(tip) assert.ok(next.distanceTo(tip)<.025,'abrupt roll tail movement '+next.distanceTo(tip))
      tip=next
    }
  }
  roll.age=0
  for(const {id,bpm,defaultMusic} of DANCE_LIST){
    assert.equal(bpm,MUSIC_TRACKS[defaultMusic].bpm)
    const dance=new DanceController()
    dance.setStyle(id)
    dance.setActive(true)
    let floor=-Infinity,depth=Infinity,accents=0,left=0,right=0
    for(let i=0;i<360;i++){
      pose.time=i/30
      pose.dance=dance.step(1/30,bpm)
      if(pose.dance.sparkleTrigger) accents++
      left=Math.max(left,pose.dance.leftPaw[1])
      right=Math.max(right,pose.dance.rightPaw[1])
      if(i%3===0) {
        const {low}=measure()
        depth=Math.min(depth,...low)
        floor=Math.max(floor,Math.min(...low.slice(3)))
      }
    }
    assert.ok(depth>-.003 && floor<.003, id+' floor and highest supporting paw '+[depth,floor])
    assert.ok(Math.abs(accents-12*bpm/60)<=1 && left>.05 && right>.05,id+' beats and reaches')
    console.log(id, {bpm,accents,depth,floor})
  }
})

test('Dango plants supporting pads in world coordinates through a turn', async () => {
  const {morph}=PRESET_PETS.find(p=>p.id==='dango')
  const s=await bindModel('dango',morph)
  const sk=new PetSkeleton(s.rig)
  sk.setContactSurface(s)
  const walker=new PetWalker()
  walker.setUserTarget(.8,.72)
  const reaction=new PetReactionSystem().state
  const legs=[s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]
  const prev=Array(4).fill(null)
  let total=0, peak=0, excursion=0, spacing=Infinity, jointGap=0
  for(let frame=0;frame<420;frame++){
    if(frame===60)walker.setUserTarget(.99,-.49)
    if(frame===142) walker.setUserTarget(-.51,.33)
    if(frame===247) walker.setUserTarget(-1,-.78)
    if(frame===346) walker.setUserTarget(.48,.68)
    walker.step(dt,1,s.rig.legScale,false)
    sk.update({ground:walker,time:frame*dt,weights:[0,0,1,0],walkPhase:walker.walkPhase,
      walkSpeed:walker.normalizedSpeed,turnRate:walker.turnRate,petIntensity:0,
      lookX:0,lookY:0,reaction,dance:null,morph})
    const world=new Matrix4().makeRotationY(walker.heading).setPosition(walker.pos)
    const contacts=[]
    for (let i=0;i<4;i++){
      const planted=sampleStride(walker.walkPhase,i,s.rig.legScale)[1]===0 && walker.normalizedSpeed>.075
      const pad=new Vector3(...legs[i][3])
      pad.y=0
      const wrist=new Vector3(...legs[i][2])
      if(i<2)jointGap=Math.max(jointGap,wrist.clone().applyMatrix4(sk.matrices[15+i*3]).distanceTo(wrist.applyMatrix4(sk.matrices[16+i*3])))
      pad.applyMatrix4(sk.matrices[16+i*3])
      excursion=Math.max(excursion,Math.abs(pad.z-legs[i][3][2]))
      for(const p of contacts){
        spacing=Math.min(spacing,p.distanceTo(pad))
      }
      contacts.push(pad.clone())
      pad.applyMatrix4(world)
      if(planted){
        assert.ok(Math.abs(pad.y)<.003)
        if(prev[i]){
          total++
          peak=Math.max(peak,pad.distanceTo(prev[i]))
        }
      }
      prev[i]=planted?pad:null
    }
  }
  console.log({total,peak,excursion,spacing,jointGap})
  assert.ok(spacing>.038 && excursion<.09 && jointGap<.003)
  assert.ok(total>900 && peak<.001, 'world foot drift '+peak)
})

async function adultFixture(){
  const {morph}=PRESET_PETS.find(p=>p.id==='dango')
  const surface=await bindModel('dango',morph)
  const sk=new PetSkeleton(surface.rig)
  sk.setContactSurface(surface)
  const pose={time:0,weights:[0,0,0,1],walkPhase:0,walkSpeed:0,turnRate:0,
    petIntensity:0,lookX:0,lookY:0,reaction:new PetReactionSystem().state,dance:null,morph}
  return {surface,sk,pose}
}

test('Dango has a domed crown, tapered lower cheeks and streamlined hindquarters', async()=>{
  const {surface:s}=await adultFixture()
  const p=s.positions
  function extent(axis,where){
    let high=-Infinity
    for(let i=0;i<p.length;i+=3)
      if(where(p[i],p[i+1],Math.abs(p[i+2]))) high=Math.max(high,Math.abs(p[i+axis]))
    assert.ok(Number.isFinite(high))
    return high*1000
  }
  const crown=extent(1,(x,y,z)=>x>.135 && z<.006)
  const arch=crown-extent(1,(x,y,z)=>x>.138 && Math.abs(z-.022)<.0015)
  const half=h=>extent(2,(x,y)=>x>.136 && Math.abs(y-h)<.0018)
  const cheek=half(.270), chin=half(.245), temple=half(.29)
  const muzzle=extent(2,(x,y)=>x>.222 && y>.243 && y<.263)
  assert.ok(arch>2.5 && arch<7.5 && muzzle>=23.5 && muzzle<=26.5)
  assert.ok(cheek-chin>9 && cheek-temple>3.5 && cheek-temple<9)
  assert.ok(half(.26)>half(.25) && half(.28)>half(.29))
  const span=(l,r)=>2*extent(2,(x,y)=>x>l && x<r && y>.125 && y<.218)
  const hip=span(-.13,-.073), waist=span(-.047,-.02), shoulder=span(.06,.12)
  assert.ok(hip<shoulder*.96 && hip<129 && hip>waist && waist>98)
  for(const leg of [s.rig.hl,s.rig.hr]){
    assert.ok(Math.abs(leg[3][2])>=.034 && Math.abs(leg[3][2])<=.038)
    assert.ok(Math.abs(leg[3][2]-leg[2][2])<.0005)
  }
  console.log({arch,cheek,chin,temple,muzzle,hip,waist,shoulder})
})

test('Dango has three staggered whisker rows anchored on each cheek and rotated pinnae',async()=>{
  const {surface:s}=await adultFixture()
  const {follicles,earYaw,noseSize}=s.face
  const extraYaw=(earYaw-Math.atan(.55))*180/Math.PI
  assert.ok(extraYaw>=8 && extraYaw<=12)
  assert.ok(noseSize[0]>=.013 && noseSize[0]<=.015 && noseSize[1]>=.008 && noseSize[1]<=.009)
  assert.equal(follicles.length,12)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  let error=0
  for(const [i,[x,y,z]] of follicles.entries()){
    if(i%4)assert.ok(z>follicles[i-1][2]+.003)
    if(i>3)assert.ok(y<follicles[i-4][1]-.002)
    const ray=new Ray(new Vector3(.27,y,z),new Vector3(-1,0,0))
    let front=-Infinity
    for(let k=0;k<s.indices.length;k+=3){
      const idx=s.indices[k]*3
      if(s.positions[idx]<.20)continue
      a.fromArray(s.positions,idx)
      b.fromArray(s.positions,s.indices[k+1]*3)
      c.fromArray(s.positions,s.indices[k+2]*3)
      if(ray.intersectTriangle(a,b,c,false,hit))front=Math.max(front,hit.x)
    }
    error=Math.max(error,Math.abs(x-front))
  }
  console.log({extraYaw,rootErrorMm:1000*error})
  assert.ok(error<.00045)
})

test('All twenty pad domes meet the floor and rise at least 2.5 mm above the surrounding web',async()=>{
  const {surface:s}=await adultFixture()
  const p=s.positions, heights=[]
  for (const leg of [s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]){
    const foot=[]
    for(let k=0;k<p.length;k+=3){
      const x=1000*(p[k]-leg[3][0]), z=1000*(p[k+2]-leg[3][2])
      if(Math.abs(x)<25 && Math.abs(z)<19 && p[k+1]<.006)
        foot.push({x,z,y:1000*p[k+1],mask:s.furParams[k/3*4+3],fur:s.furParams[k/3*4]})
    }
    for (const [x,z,r] of [[-6,0,5],[13.6,4.45,2],[13.6,-4.45,2],[8.3,12,2],[8.3,-12,2]]){
      const apex=foot.filter(v=>Math.hypot(v.x-x,v.z-z)<r)
      assert.ok(apex.some(v=>v.y===0 && v.mask>.6 && v.fur<.001))
      const gap=foot.filter(v=>v.mask<.01 && v.y<3.55 && Math.hypot(v.x-x,v.z-z)<(z===0?11:6))
      assert.ok(gap.length>=3 && gap.some(v=>v.fur>.10))
      const values=gap.map(v=>v.y).sort((a,b)=>a-b)
      const relief=values[Math.floor(values.length/2)]-Math.min(...apex.map(v=>v.y))
      assert.ok(z===0 ? relief>=2.8 && relief<=3.5 : relief>=2.5 && relief<=2.8)
      heights.push(+relief.toFixed(2))
    }
    assert.ok(foot.length>2200)
  }
  console.log({reliefMm:heights})
})

test('The brow slopes into the crown, both rear ankles taper and all four heels curve up',async()=>{
  const {surface:s}=await adultFixture()
  const p=s.positions
  function section(axis,where,high=true) {
    let edge=high ? -Infinity : Infinity
    for(let i=0;i<p.length;i+=3){
      if(where(1000*p[i],1000*p[i+1],1000*p[i+2]))
        edge=(high ? Math.max : Math.min)(edge,1000*p[i+axis])
    }
    assert.ok(Number.isFinite(edge))
    return edge
  }
  const front=[290,305,315].map(h=>section(0,(_,y,z)=>Math.abs(z)<6 && Math.abs(y-h)<1.8))
  assert.ok(front[0]-front[1]>9 && front[0]-front[1]<14 && front[1]-front[2]>8)
  const ankles=[]
  for(const sign of [-1,1]) for(const h of [32,42,52]){
    const slice=(x,y,z)=>x<0 && z*sign>0 && Math.abs(y-h)<1.4
    const span=section(2,slice)-section(2,slice,false)
    assert.ok(span>24.5 && span<28)
    ankles.push(span)
  }
  const heels=[]
  for(const leg of [s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]){
    const [cx,,cz]=leg[3].map(t=>1000*t)
    const heights=[-16,-18,-20].map(u=>section(1,(x,_,z)=>Math.abs(x-cx-u)<.92 && Math.abs(z-cz)<4,false))
    assert.ok(heights[1]>heights[0] && heights[2]>heights[1] && heights[2]-heights[0]>2)
    heels.push(heights)
  }
  console.log({front,ankles,heels})
})

test('Pelvis, sacrum and all six caudal segments remain connected through poses, rolls and dances',async()=>{
  const {sk,pose}=await adultFixture()
  const r=sk.rig, bones=sk.matrices
  let maxGap=0,maxRootAngle=0,maxTwist=0,frames=0
  function verify(){
    sk.update(pose)
    for(let i=0;i<6;i++){
      const a=new Vector3(...r.tail[i])
      maxGap=Math.max(maxGap,a.clone().applyMatrix4(bones[i===0?0:7+i]).distanceTo(a.applyMatrix4(bones[8+i])))
    }
    const tangent=new Vector3(...r.tail[1]).sub(new Vector3(...r.tail[0]))
    maxRootAngle=Math.max(maxRootAngle,tangent.clone().transformDirection(bones[0]).angleTo(tangent.transformDirection(bones[8])))
    const lateral=new Vector3(0,0,1)
    maxTwist=Math.max(maxTwist,lateral.clone().transformDirection(bones[0]).angleTo(lateral.transformDirection(bones[8])))
    pose.time+=dt
    frames++
  }
  for(const w of [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]){
    pose.weights=w
    for(let frame=0;frame<60;frame++){pose.walkSpeed=w[2];pose.walkPhase=frame/60;verify()}
  }
  const roll=pose.reaction.roll
  for(const side of [-1,1]){
    roll.side=side;roll.lead=.68
    for(let frame=0;frame<=300;frame++){
      roll.age=Math.min(frame,300-frame)*dt
      verify()
    }
  }
  for(const {id,bpm} of DANCE_LIST){
    const dance=new DanceController()
    dance.setStyle(id);dance.setActive(true)
    for(let i=0;i<400;i++){pose.dance=dance.step(dt,bpm);verify()}
  }
  console.log({frames,maxGapMm:maxGap*1000,maxRootAngle,maxTwist})
  assert.equal(frames,3242)
  assert.ok(maxGap*1000<1e-10 && maxRootAngle<.18 && maxTwist<.001)
})

test('Folded forearms have no isolated ventral spike and the rear paws stay tucked symmetrically',async()=>{
  const {surface:s,sk,pose}=await adultFixture()
  const vertex=skin(s,sk.matrices)
  const p=new Vector3(), v=new Vector3()
  const n=s.positions.length/3
  const ring=Array.from({length:n},()=>[])
  for(let k=0;k<s.indices.length;k++){
    ring[s.indices[k]].push(s.indices[k%3===2?k-2:k+1])
  }
  let spike=0,longest=0,low=Infinity
  for(const loaf of [.65,.85,1]){
    pose.weights=[1-loaf,loaf,0,0]
    sk.update(pose)
    for(let i=0;i<n;i++){
      const x=s.positions[3*i], y=s.positions[3*i+1]
      if(x<.022 || x>.16 || y<.035 || y>.165)continue
      vertex(i,p)
      let neighbor=Infinity
      for(const j of ring[i]){
        vertex(j,v)
        neighbor=Math.min(neighbor,v.y)
        longest=Math.max(longest,p.distanceTo(v))
      }
      spike=Math.max(spike,neighbor-p.y)
      low=Math.min(low,p.y)
    }
  }
  pose.weights=[1,0,0,0]
  sk.update(pose)
  const flanks=[0,0],paws=[0,0]
  for(let i=0;i<n;i++){
    const b=s.skinIndices[4*i]
    if(b>=8 && b<=13) continue
    vertex(i,p)
    if(p.y>.13) continue
    const side=p.z>0?0:1
    flanks[side]=Math.max(flanks[side],Math.abs(p.z))
    if(b===22 || b===25)paws[side]=Math.max(paws[side],Math.abs(p.z))
  }
  console.log({spike,longest,low,flanks,paws})
  assert.ok(low>=-.001 && spike<.0025 && longest<.024)
  assert.ok(Math.abs(flanks[0]-flanks[1])<.002 && Math.abs(paws[0]-paws[1])<.001)
  assert.ok(paws.every((w,i)=>w<flanks[i]-.005))
})
