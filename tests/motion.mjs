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
const [{ PRESET_PETS }, { bindGlbPetSurface, getModelKeyForPreset, opticalLayers }, { PetSkeleton, sampleStride, strideDistance, stridePhase, STANCE, TOE_OFF, PERIOD },
  { PetReactionSystem, pickPetBody }, { PetWalker }, { pickingMesh }, { DanceController, DANCE_LIST }, { MUSIC_TRACKS }, { pupilAperture }] =
  await Promise.all(['pet/presets', 'pet/glbCatLoader', 'pet/skeleton', 'animation/reactions',
    'animation/walker', 'pet/support', 'animation/dances', 'audio/soundEngine', 'pet/catEyes'].map(path => vite.ssrLoadModule(`/src/${path}.ts`)))
    .finally(() => vite.close())

// Dimensions in the V5 portrait chart translate with the corneal poles.
const headShift = s => s.face.eyeL[1] - .2571
const dt = 1 / 60
const loader = new GLTFLoader().register(() => ({
  name: 'geometryOnly', loadTexture: async () => new Texture()
}))

async function bindModel(key, morph) {
  const file = await readFile(new URL(`../public/models/${key}.glb`, import.meta.url))
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
  scene.updateMatrixWorld()
  const mesh = scene.getObjectByProperty('isMesh', true)
  mesh.geometry.userData={...mesh.userData,...mesh.geometry.userData}
  const { attributes, index } = mesh.geometry.applyMatrix4(mesh.matrixWorld)
  return bindGlbPetSurface(key, morph, {
    eyes:key==='dango'?opticalLayers(scene):undefined, sculpt: mesh.geometry, positions: attributes.position.array, normals: attributes.normal.array, uvs: attributes.uv.array,
    indices: index.array, baseColorTex: new Texture(), normalTex: null, roughnessTex: null
  })
}

test('Ruirui is one closed adult surface with rigid, symmetric eyes and attached fur', async () => {
  const { morph } = PRESET_PETS.find(p => p.id === 'ruirui')
  const s = await bindModel('dango', morph)
  const { positions: p, indices: tri, skinWeights, skinIndices, normals, furFlows, face } = s
  const count = p.length / 3
  assert.ok(count>=54918 && count<=56000)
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
    if(!(x>.202 && y>.208+headShift(s) && y<.245+headShift(s) && Math.abs(z)<.026))mirrored.push(key(x,y,-z))
    if (Math.abs(z)<.009 && x>.135) {
      crown=Math.max(crown,y)
      if (x>.2) chin=Math.min(chin,y)
    }
    if (skinIndices[i*4]===6) earTip=Math.max(earTip,y)
    if (s.furParams[i*4+3]<-.1) tufts++
    if (y>face.eyeL[1]-.037 && y<rig.earL[1] && x>.141) faceWidth=Math.max(faceWidth,Math.abs(z)*2)
    if (x>.064 && x<.11 && y>.135 && y<.215) chestWidth=Math.max(chestWidth,Math.abs(z)*2)
    if (x>.066 && x<.11 && skinIndices[i*4]===2) shoulder=Math.max(shoulder,y)

    if (x>.025 && x<.078 && Math.abs(z)<.012) belly=Math.min(belly,y)
    const eye = z > 0 ? face.eyeL : face.eyeR
    if (x > .19 && Math.hypot(y-eye[1],z-eye[2]) < .010) {
      assert.equal(skinIndices[i*4],4)
      assert.ok(weights[0] > .999)
      // The mobile roll is furred, but its wet edge and posterior
      // socket are bare. Both remain attached rigidly to the skull.
      if(Math.abs(s.lids[4*i+3])>=1) assert.equal(s.furParams[4*i],0)
      else assert.ok(s.furParams[4*i]<.45)
      assert.ok(s.furParams[i*4+2]<.001)
      const side = z > 0 ? 0 : 1
      depths[side] = Math.max(depths[side],x)
    }
  }
  // A broad, almost planar flank may have no vertex in a narrow
  // measuring band. Intersect the triangulated centre section directly.
  const bounds=sectionAt(s,new Vector3(-.4,.164,0),new Vector3(1,0,0),'x')
  rear=bounds[0]
  front=bounds[1]
  assert.equal(active.size,28)
  assert.ok(Math.abs(depths[0]-depths[1])<.0005)
  const paired = mirrored.filter(k=>points.has(k)).length / mirrored.length
  const [rx,ry,tilt]=face.eyeShapeL
  const projection=face.nose[0]-face.eyeL[0]
  const tail=rig.tail.slice(1).reduce((total,point,i)=>total+new Vector3(...point).distanceTo(new Vector3(...rig.tail[i])),0)
  const torso=rig.chest[0]-rig.pelvis[0]
  console.log({length:front-rear,faceWidth,chestWidth,ratio:faceWidth/chestWidth,shoulder,belly,projection,torso,tail,paired,rx,ry,aspect:rx/ry})
  assert.ok(front-rear>=.309 && front-rear<=.311)
  assert.equal(paired,40200/52003)
  const aspect=faceWidth/(crown-chin)
  console.log({aspect,headHeight:crown-chin,earHeight:earTip-rig.earL[1],tufts})
  assert.ok(faceWidth>=.130 && faceWidth<=.132 && crown-chin>=.095 && crown-chin<=.096)
  assert.ok(aspect>=1.32 && aspect<=1.45)
  assert.ok(earTip-rig.earL[1]>=.044 && earTip-rig.earL[1]<=.046 && tufts>100)
  assert.ok(rig.earL[0]>=.152 && rig.earL[0]<=.156)
  assert.ok(face.corneaDepth>=.0061 && face.corneaDepth<=.0062 && face.globeRadius>.01339)
  assert.ok(face.orbitAngle>=Math.PI*13.99/180 && face.orbitAngle<=Math.PI*14.01/180)
  assert.ok(faceWidth/chestWidth>=.812 && faceWidth/chestWidth<=.819)
  assert.ok(shoulder>=.245 && shoulder<=.275 && belly>=.112 && belly<=.115)
  assert.ok(torso>=.20 && torso<=.225 && tail>=.27 && tail<=.31)
  assert.ok(face.eyeL[0]>=.218 && face.eyeL[0]<=.2183 && projection>=.0189 && projection<=.0192 && Math.abs(face.eyeL[1]-face.nose[1]-.02265)<.0003)
  assert.ok(rx>=.01085 && rx<=.01095 && ry>=.0079 && ry<=.0080)
  assert.ok(ry/rx>=.72 && ry/rx<=.74)
  const degrees=Math.atan(tilt*ry/rx)*180/Math.PI
  console.log({degrees,front,rear})
  assert.ok(degrees>=8.1 && degrees<=8.3)
  assert.ok(front<.175,'Shoulder should not project beyond the forelegs')
  const spacing = (face.eyeL[2]-face.eyeR[2])/faceWidth
  assert.ok(spacing > .392 && spacing < .399)
  const bridge=(face.eyeL[2]-face.eyeR[2])/(2*rx)-1
  assert.ok(bridge>=1.35 && bridge<=1.39 && face.eyeL[2]>=.0245 && face.eyeL[2]<=.0265)
})

test('Ruirui keeps head and torso supported on either flank throughout the resting roll', async () => {
  const { morph } = PRESET_PETS.find(p => p.id === 'ruirui')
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
    const offset = (i % 2) * 0.5 + (i < 2 ? 0.75 : 0)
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
    if (key==='dango') console.log('Ruirui paw clearance',paws)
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
      pose.weights = [1, 0, 0, 0]
      pose.dance = null
      pose.petIntensity = 1
      const angle = i => Math.atan2(bones[i].elements[9], bones[i].elements[10])
      for (let frame = 0; frame < 300; frame++) {
        pet.step(dt, true, 1, false, side, true)
        pose.time += dt
        skeleton.update(pose)
        if (!roll.active || frame % 10) continue
        // A single roll should carry the shoulders, pelvis and all four paws together.
        for (const bone of [2, 16, 19, 22, 25]) {
          assert.ok(Math.abs(angle(bone) - angle(0)) < 0.72, `twist at bone ${bone}, frame ${frame}`)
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

    // Exercise the actual favourite for every imported rig as well.
    pose.dance=null
    pose.weights=[0,1,0,0]
    pose.walkSpeed=0
    skeleton.update(pose)
    let support=Infinity, torso=Infinity
    for (let i=0; i<positions.length/3; i++) {
      const y=vertex(i,p).y
      support=Math.min(support,y)
      if(skinIndices[i*4]<3)torso=Math.min(torso,y)
    }
    assert.ok(Math.abs(support)<.001 && torso<.012, id+' sleep contact '+[support,torso])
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
    assert.ok(walker.pos.x > 1.72*strideDistance(rig.legScale)/PERIOD)
    assert.ok(peak > 0.00001 && peak < 0.012, `peak local tail jump at 60 Hz (m): ${peak}`)
  })
}

test('Ruirui adult sitting proportions, roll contacts and dance support', async () => {
  const { morph }=PRESET_PETS.find(p=>p.id==='ruirui')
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
          if(s.positions[i*3]>.2) chin=Math.min(chin,y)
          crown=Math.max(crown,y)
        }
      }
    }
    return {low,top,chin,crown,ratio:top/(crown-chin)}
  }
  const sit=measure()
  // Measure the seated head without ears and full silhouette including ears.
  console.log('Sit',sit)
  assert.ok(sit.top>.343 && sit.top<.37 && sit.crown-sit.chin>=.095 && sit.crown-sit.chin<=.096)
  assert.ok(sit.ratio>=3.7 && sit.ratio<=3.76)
  assert.ok(sit.low[0]<.006 && sit.low.slice(3).every(y=>Math.abs(y)<.003))
  assert.ok(Math.abs(sit.low[2])<.004)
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
    let floor=-Infinity,depth=Infinity,accents=0,left=0,right=0,spacing=Infinity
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
        spacing=Math.min(spacing,limbSeparation(sk))
      }
    }
    assert.ok(depth>-.00001 && floor<.003, id+' floor and highest supporting paw '+[depth,floor])
    assert.ok(Math.abs(accents-12*bpm/60)<=1 && left>.05 && right>.05,id+' beats and reaches')
    console.log(id, {bpm,accents,depth,floor,spacing})
    assert.ok(spacing>.050,id+' legs overlap')
  }
})

// Compare both paw centres and the metacarpal/metatarsal ends. At
// 48.3 mm across the larger paws, leave at least 1.7 mm extra space.
function limbSeparation(sk){
  const {fl,fr,hl,hr}=sk.rig
  let spacing=Infinity
  for(const k of [2,3]){
    const points=[fl,fr,hl,hr].map((leg,j)=>
      new Vector3(...leg[k]).applyMatrix4(sk.matrices[13+3*j+k]))
    for(let a=0;a<4;a++)for(let b=0;b<a;b++)spacing=Math.min(spacing,points[a].distanceTo(points[b]))
  }
  return spacing
}

test('Lateral sequence, toe roll, narrow prints, scapular glide and level gaze at cruise',async()=>{
  const {sk,pose}=await adultFixture()
  const walker=new PetWalker()
  const legs=[sk.rig.fl,sk.rig.fr,sk.rig.hl,sk.rig.hr]
  const last=[null,null,null,null],order=[],heads=[],blade=[],tracks=[],prints=[],swings=[]
  const interval=PERIOD/120
  walker.setUserTarget(1.25,0)
  assert.ok(PERIOD>=1.08 && PERIOD<=1.18 && STANCE>=.72 && STANCE<=.75)
  let minSupport=4, maxLift=0
  for(let n=0;n<360;n++){
    walker.step(interval,1,sk.rig.legScale,false)
    sk.update({...pose,time:n*interval,weights:[0,0,1,0],ground:walker,walkPhase:walker.walkPhase,
      walkSpeed:walker.normalizedSpeed,turnRate:walker.turnRate})
    if(n<119)continue
    let support=0
    for(let j=0;j<4;j++){
      const phase=stridePhase(walker.walkPhase,j),leg=legs[j]
      const toe=new Vector3(...leg[3]);toe.x+=.0143;toe.y=0
      toe.applyMatrix4(sk.matrices[16+3*j])
      if(phase<=TOE_OFF && Math.abs(toe.y)<.0005)support++
      maxLift=Math.max(maxLift,toe.y)
      if(phase>.83 && phase<.88 && j<2)swings.push(sk.matrices[16+3*j].elements[1])
      if(phase<1/120-1.e-7 || phase>1-1.e-7){
        order.push(j)
        tracks.push(Math.abs(toe.z))
        toe.add(walker.pos)
        if(j>=2 && last[j-2])prints.push(toe.distanceTo(last[j-2]))
        last[j]=toe
      }
    }
    minSupport=Math.min(minSupport,support)
    heads.push(new Vector3(...sk.rig.head).applyMatrix4(sk.matrices[4]).y)
    blade.push(new Vector3(...legs[0][0]).applyMatrix4(sk.matrices[14]).y)
  }
  const span=a=>Math.max(...a)-Math.min(...a)
  console.log({order,minSupport,maxLift,prints,track:Math.max(...tracks),headBounce:span(heads),scapula:span(blade)})
  assert.deepEqual(order.slice(0,8),[2,0,3,1,2,0,3,1])
  assert.ok(minSupport>=3 && maxLift>.026 && maxLift<=.032 && swings.every(s=>s<-.22))
  assert.ok(span(heads)<.004 && span(blade)>.008)
  assert.ok(tracks.every(t=>t<.033) && prints.length>=2 && Math.max(...prints)<.093)
})

test('The dorsal paw arch is continuous above the short divisions at the toes',async()=>{
  const {surface:s}=await adultFixture()
  const v=new Vector3(), a=new Vector3(), b=new Vector3(), c=new Vector3()
  const p=s.positions, triangles=[]
  for(let n=0;n<s.indices.length;n+=3){
    const i=s.indices[n]
    if(p[i*3+1]<.032)triangles.push(n)
  }
  const depth=(x,y,z)=>{
    const ray=new Ray(new Vector3(x+.05,y,z),new Vector3(-1,0,0))
    let end=-Infinity
    for(const n of triangles){
      a.fromArray(p,3*s.indices[n])
      b.fromArray(p,3*s.indices[n+1])
      c.fromArray(p,3*s.indices[n+2])
      if(ray.intersectTriangle(a,b,c,false,v))end=Math.max(end,v.x)
    }
    assert.ok(end>x && end<x+.036)
    return (end-x)*1000
  }
  let deepest=-Infinity, lower=-Infinity
  for(const leg of [s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]){
    const [x,,centre]=leg[3]
    for(const h of [6,7,16,18,20]){
      for(const gap of [-.00845,0,.00845]){
        const at=dz=>depth(x,h*.001,centre+gap+dz)
        const groove=(at(-.0024)+at(.0024))*.5-at(0)
        if(h<10) lower=Math.max(lower,groove)
        else deepest=Math.max(deepest,groove)
      }
    }
  }
  console.log({signedDorsalHollowMm:deepest,tipGrooveMm:lower})
  assert.ok(deepest<9.9 && lower>2.2 && lower<2.4)
})

test('The C2 orbital field has a smooth tessellation with a narrow furred margin',async()=>{
  const {surface:s}=await adultFixture()
  const jumps=[],clearances=[],ink=[]
  const p=i=>new Vector3().fromArray(s.positions,i*3)
  const n=i=>new Vector3().fromArray(s.normals,i*3)
  const w=i=>Math.abs(s.lids[i*4+3])
  for(let j=0;j<s.indices.length;j++){
    const a=s.indices[j],b=s.indices[j%3===2?j-2:j+1]
    if(w(a)===0 && w(b)>0 && w(b)<.1)jumps.push(n(a).angleTo(n(b))*180/Math.PI)
  }
  // Find interpolated half-opacity edges in world units. Sampling
  // across the radially adjacent vertices is independent of GLB order.
  const margin=[],roots=[],outline=[]
  for(let j=0;j<s.positions.length/3;j++){
    if(w(j)===1)margin.push(p(j))
    if(w(j)>.70 && w(j)<1 && s.furParams[4*j]>.064)roots.push(p(j))
  }
  for(let j=0;j<s.indices.length;j++){
    const a=s.indices[j],b=s.indices[j%3===2?j-2:j+1]
    const start=s.lids[4*a+2],end=s.lids[4*b+2]
    if(start<.5 && end>=.5 && w(b)<=1)outline.push(p(a).lerp(p(b),(.5-start)/(end-start)))
  }
  const closest=(v,points)=>1000*Math.sqrt(points.reduce((min,k)=>Math.min(min,k.distanceToSquared(v)),Infinity))
  for(const v of margin){
    clearances.push(closest(v,roots))
    ink.push(closest(v,outline))
  }
  const q=(a,t)=>a.sort((a,b)=>a-b)[Math.floor(t*a.length)]
  console.log({normalP99:q(jumps,.99),rootMedian:q(clearances,.5),rootP99:q(clearances,.99),samples:clearances.length,ink:q(ink,.50)})
  assert.ok(jumps.length>350 && q(jumps,.99)<12)
  assert.ok(clearances.length>360 && q(clearances,.5)>.62 && q(clearances,.99)<1.0 && q(ink,.50)>.59 && q(ink,.50)<.89)
})

test('A strolling tail rises from a low root with a travelling hook and gentle lateral balance',async()=>{
  const {sk,pose}=await adultFixture()
  const lateral=[],height=[],angles=[],curves=[],ratios=[]
  for(let i=0;i<720;i++){
    sk.update({...pose,time:i*PERIOD/120,weights:[0,0,1,0],walkPhase:(i%120)/120,walkSpeed:1})
    if(i<120)continue
    const p=sk.rig.tail.map((pt,k)=>new Vector3(...pt).applyMatrix4(sk.matrices[k===0?0:7+k]))
    const links=p.slice(1).map((pt,j)=>pt.clone().sub(p[j]))
    const a=links.map(v=>Math.atan2(v.y,-v.x)*180/Math.PI)
    const delta=a.slice(1).map((v,j)=>v-a[j])
    const bend=delta.reduce((acc,x)=>acc+Math.abs(x),0)
    const ratio=p[0].distanceTo(p[6])/links.reduce((n,v)=>n+v.length(),0)
    angles.push(a);curves.push(bend);ratios.push(ratio)
    assert.ok(delta.every(d=>Math.abs(d)<36),a.join())
    lateral.push(p[6].z-p[1].z)
    height.push(p[6].y-p[1].y)
  }
  const span=a=>Math.max(...a)-Math.min(...a)
  const crossings=lateral.filter((v,i)=>i && v*lateral[i-1]<0).length
  const ranges=angles[0].map((_,j)=>[Math.min(...angles.map(a=>a[j])),Math.max(...angles.map(a=>a[j]))])
  const peak=j=>angles.findIndex(a=>a[j]===ranges[j][1])
  const lag=peak(5)-peak(2)
  console.log({sweepMm:span(lateral)*1000,riseMm:span(height)*1000,crossings,ranges,
    minBend:Math.min(...curves),maxChord:Math.max(...ratios),lag})
  assert.ok(span(lateral)>=.065 && span(lateral)<=.095)
  assert.ok(crossings>=2 && crossings<=4 && span(height)>.012 && span(height)<.061)
  assert.ok(angles.every(a=>a[0]>=-8 && a[0]<=16 && a[3]>35 && a[3]<68 && a[5]>74 && a[5]<105))
  assert.ok(Math.min(...curves)>45 && Math.max(...ratios)<.95)
  assert.ok(lag>65 && lag<245)
})

test('The standing tail leaves the sacrum low and turns smoothly past vertical',async()=>{
  const {sk,pose}=await adultFixture()
  let root=90,hook=180,peak=0
  for(let i=0;i<360;i++){
    sk.update({...pose,time:i/60,weights:[0,0,0,1]})
    const nodes=sk.rig.tail.map((t,k)=>new Vector3(...t).applyMatrix4(sk.matrices[k===0?0:7+k]))
    const tangents=nodes.slice(1).map((p,j)=>p.clone().sub(nodes[j]))
    const a=tangents.map(v=>Math.atan2(v.y,-v.x)*180/Math.PI)
    root=Math.min(root,a[0]);hook=Math.min(hook,a[5])
    for(let j=1;j<6;j++)peak=Math.max(peak,tangents[j-1].angleTo(tangents[j])*180/Math.PI)
    assert.ok(a[0]>4 && a[0]<18 && a[3]>=65 && a[3]<97 && a[5]>108)
  }
  console.log({standingBaseMin:root,standingHookMin:hook,standingMaxBend:peak})
  assert.ok(peak<41)
})

test('The lumbar wave lags the hips and leads the shoulders through toe release', async()=>{
  const {sk,pose}=await adultFixture()
  const r=sk.rig
  const lift=[],rear=[],sternum=[],hock=[]
  const point=(joint,b)=>new Vector3(...joint).applyMatrix4(sk.matrices[b])
  for(let i=0;i<240;i++){
    const phase=i/240
    sk.update({...pose,time:phase*PERIOD,walkPhase:phase,walkSpeed:1,weights:[0,0,1,0]})
    const hip=point(r.pelvis,0).y, chest=point(r.chest,2).y
    lift.push(point(r.spine,1).y-(hip+chest)/2)
    rear.push(hip)
    sternum.push(chest)
    const [pelvis,knee,heel,foot]=r.hl.map((v,j)=>point(v,20+Math.max(0,j-1)))
    hock.push(knee.sub(heel).angleTo(foot.sub(heel))*180/Math.PI)
    if(phase>=.65 && phase<=.76)assert.ok(heel.x<pelvis.x-.053)
  }
  // Twice per stride the spine flexes independently of whole-body bounce.
  const harmonic=a=>Math.atan2(a.reduce((s,v,i)=>s-v*Math.sin(Math.PI*i/60),0),
                                a.reduce((s,v,i)=>s+v*Math.cos(Math.PI*i/60),0))
  const lag=(a,b)=>(harmonic(a)-harmonic(b)+2*Math.PI)%(2*Math.PI)
  const amplitude=(Math.max(...lift)-Math.min(...lift))*500
  const delta=hock.map((v,i)=>v-hock[(i+239)%240])
  const jerk=Math.max(...delta.map((v,i)=>Math.abs(v-delta[(i+239)%240])))
  console.log({amplitude,hipLag:lag(rear,lift),chestLag:lag(lift,sternum),hockDifference:jerk})
  assert.ok(amplitude>=2.5 && amplitude<=3.2)
  for(const delay of [lag(rear,lift),lag(lift,sternum)])assert.ok(delay>1 && delay<2.25)
  assert.ok(hock[180]>hock[156]+3 && hock[180]>hock[204]+25)
  assert.ok(jerk<.4)
})

test('A four-beat walk keeps a soft elbow and a low, quiet paw arc',async()=>{
  const {sk,pose}=await adultFixture()
  const legs=[sk.rig.fl,sk.rig.fr,sk.rig.hl,sk.rig.hr]
  const measure=legs.map(()=>({toe:0,fold:180,extension:0,pitch:0,slide:0}))
  let roll=0
  const stride=strideDistance(sk.rig.legScale)
  assert.ok(stride>=.195 && stride<=.225 && PERIOD>=1.05 && PERIOD<=1.18)
  for(let i=0;i<240;i++){
    const clock=i/240
    sk.update({...pose,time:clock*PERIOD,weights:[0,0,1,0],walkPhase:clock,walkSpeed:1})
    const head=new Vector3(...sk.rig.head).applyMatrix4(sk.matrices[4])
    const gaze=new Vector3(1,0,0).transformDirection(sk.matrices[4])
    roll=Math.max(roll,Math.abs(sk.matrices[2].elements[6]))
    assert.ok(head.x>sk.rig.head[0]+.019 && gaze.y>-.13 && gaze.y<-.052)
    legs.forEach((leg,j)=>{
      const b=14+j*3, out=measure[j]
      const [root,hinge,cuff,pad]=leg.map((v,i)=>new Vector3(...v).applyMatrix4(sk.matrices[b+Math.max(0,i-1)]))
      const angle=(a,b,c)=>a.clone().sub(b).angleTo(c.clone().sub(b))*180/Math.PI
      const joint=j<2?angle(root,hinge,cuff):angle(hinge,cuff,pad)
      out.extension=Math.max(out.extension,joint)
      out.fold=Math.min(out.fold,joint)
      out.slide=Math.max(out.slide,Math.abs(root.x-leg[0][0]))
      const toe=new Vector3(leg[3][0]+.0143,0,leg[3][2]).applyMatrix4(sk.matrices[b+2])
      out.toe=Math.max(out.toe,toe.y)
      out.pitch=Math.min(out.pitch,Math.asin(sk.matrices[b+2].elements[1])*180/Math.PI)
    })
  }
  console.log({stride,roll,front:measure[0],rear:measure[2]})
  assert.ok(roll<.041)
  for(const p of measure)assert.ok(p.toe>=.026 && p.toe<=.032)
  for(const p of measure.slice(2))assert.ok(p.extension>117 && p.fold<82)
  for(const p of measure.slice(0,2)){
    assert.ok(p.fold<94 && p.extension<=156 && Math.abs(p.pitch*Math.PI/180+.56)<.025)
    assert.ok(p.slide<=.022)
  }
})

test('The walker steers along a broad arc and settles without dropping toe locks',async()=>{
  const {sk,pose}=await adultFixture()
  const {fl,fr,hl,hr,legScale}=sk.rig
  const walker=new PetWalker()
  walker.setUserTarget(.62,.43)
  let peakRate=0,peakStep=0,arm=0,slide=0,slow=0
  const last=Array(4).fill(null)
  for(let i=0;i<415;i++){
    const angle=walker.heading
    walker.step(dt,1,legScale,false)
    const delta=walker.heading-angle
    const rate=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))/dt
    peakRate=Math.max(peakRate,rate)
    if(rate>.12 && walker.speed>.075)assert.ok(walker.speed/rate>.194)
    sk.update({...pose,time:i*dt,weights:[0,0,1,0],ground:walker,
      walkSpeed:walker.normalizedSpeed,walkPhase:walker.walkPhase,turnRate:walker.turnRate})
    const world=new Matrix4().makeRotationY(walker.heading).setPosition(walker.pos)
    for(const [j,leg] of [fl,fr,hl,hr].entries()){
      if(j<2){
        const [a,b,c]=leg.map((v,k)=>new Vector3(...v).applyMatrix4(sk.matrices[14+3*j+Math.max(0,k-1)]))
        slide=Math.max(slide,Math.hypot(a.x-leg[0][0],a.z-leg[0][2]))
        arm=Math.max(arm,a.sub(b).angleTo(c.sub(b))*180/Math.PI)
      }
      const p=new Vector3(leg[3][0]+.0143,0,leg[3][2]).applyMatrix4(sk.matrices[16+3*j]).applyMatrix4(world)
      const contact=stridePhase(walker.walkPhase,j)<=TOE_OFF
      if(contact && last[j])peakStep=Math.max(peakStep,p.distanceTo(last[j]))
      last[j]=contact?p:null
    }
    if(i>90 && walker.speed<.0005)slow++
  }
  console.log({peakRate,arm,slide,peakStep,slow})
  assert.ok(slow>10 && peakRate>.51 && peakRate<=.61)
  assert.ok(arm<=156 && slide<.022 && peakStep<1e-9)
})

test('Ruirui plants supporting pads in world coordinates through a turn', async () => {
  const {morph}=PRESET_PETS.find(p=>p.id==='ruirui')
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
    spacing=Math.min(spacing,limbSeparation(sk))
    const contacts=[]
    for (let i=0;i<4;i++){
      const planted=stridePhase(walker.walkPhase,i)<=TOE_OFF && walker.normalizedSpeed>.075
      const pad=new Vector3(...legs[i][3])
      pad.x+=.0143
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
  assert.ok(spacing>.05 && excursion<.09 && jointGap<.003)
  assert.ok(total>900 && peak<.001, 'world foot drift '+peak)
})

async function adultFixture(){
  const {morph}=PRESET_PETS.find(p=>p.id==='ruirui')
  const surface=await bindModel('dango',morph)
  const sk=new PetSkeleton(surface.rig)
  sk.setContactSurface(surface)
  const pose={time:0,weights:[0,0,0,1],walkPhase:0,walkSpeed:0,turnRate:0,
    petIntensity:0,lookX:0,lookY:0,reaction:new PetReactionSystem().state,dance:null,morph}
  return {surface,sk,pose}
}

function sectionAt(s,origin,direction,axis) {
  const ray=new Ray(origin,direction)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  let low=Infinity,high=-Infinity
  for(let j=0;j<s.indices.length;j+=3){
    a.fromArray(s.positions,3*s.indices[j])
    b.fromArray(s.positions,3*s.indices[j+1])
    c.fromArray(s.positions,3*s.indices[j+2])
    if(!ray.intersectTriangle(a,b,c,false,hit))continue
    low=Math.min(low,hit[axis])
    high=Math.max(high,hit[axis])
  }
  assert.ok(Number.isFinite(low) && high>low)
  return [low,high]
}

test('Ruirui has a dense ruff, soft flank, full tail and clear short-haired eye rims',async()=>{
  const {surface:s,pose}=await adultFixture()
  const samples=[[],[],[],[]]
  for(let j=0;j<s.positions.length/3;j++){
    const [x,y,z]=s.positions.subarray(3*j,3*j+3)
    const len=s.furParams[4*j]
    if(x>.144 && x<.19 && Math.abs(z)>.055 && y>.205+headShift(s) && y<.270+headShift(s))samples[0].push(len)
    if(Math.abs(x)<.06 && Math.abs(z)>.06)samples[1].push(len)
    if(s.skinIndices[4*j]===13 && y>.38)samples[2].push(z)
    if(x>.20 && Math.hypot(y-s.face.eyeL[1],z-s.face.eyeL[2])<.01)samples[3].push(len)
  }
  assert.ok(samples.every(arr=>arr.length>24))
  const mean=a=>a.reduce((v,n)=>v+n,0)/a.length
  const [jowls,flank,tip,rims]=samples
  const width=Math.max(...tip)-Math.min(...tip)
  console.log({jowls:mean(jowls),flank:mean(flank),width,rims:mean(rims)})
  assert.ok(mean(jowls)>1.22 && mean(flank)>1.25 && width>.026 && width<.0265)
  assert.ok(Math.max(...rims)<.45 && pose.morph.furSoftness>=1.32)
})

test('Thoracic depth, flank fold, sloping croup and raised neck follow the sagittal section',async()=>{
  const {surface:s}=await adultFixture()
  const section=(x,z=0)=>sectionAt(s,new Vector3(x*.001,0,z*.001),new Vector3(0,1,0),'y').map(y=>y*1000)
  const back=[],underside=[]
  for(let x=-150;x<=120;x+=15){
    const [y0,y1]=section(x)
    back.push(y1);underside.push(y0)
  }
  const crest=Math.max(...back.slice(6,11)), withers=Math.max(...back.slice(14,16))
  const tuck=Math.max(...underside.slice(6,9)),sternum=Math.min(...underside.slice(12,16))
  console.log({back,underside,crest,withers,tuck,sternum})
  assert.ok(crest>263 && crest<271 && withers>=258 && withers<=260)
  assert.ok(crest-back[0]>27 && crest-back[0]<39 && back.slice(1,6).every((h,i)=>h>back[i]))
  assert.ok(back[16]<withers && back[18]>withers+19 && s.rig.head[1]*1000>withers+11)
  assert.ok(sternum>113 && sternum<114 && tuck>=130 && tuck<=131 && tuck-sternum>=12)
  // Follow a continuous longitudinal section through the lateral web:
  // a missing span would return infinities or a large single jump.
  const fold=Array.from({length:13},(_,i)=>section(-67+i*5,40)[0])
  const deltas=fold.slice(1).map((h,i)=>h-fold[i])
  console.log({fold})
  assert.ok(fold.every(Number.isFinite) && fold[0]<105 && fold.at(-1)>136)
  assert.ok(deltas.every(d=>d>-4 && d<19))
})

test('Ruirui has a domed crown, full jowls, a broad rib cage and rounded hips', async()=>{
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
  const half=h=>extent(2,(x,y)=>x>.141 && Math.abs(y-headShift(s)-h)<.0018)
  const cheek=half(.245), chin=half(.223), temple=half(.268)
  const muzzle=extent(2,(x,y)=>x>s.face.nose[0]-.0127 && y>.221+headShift(s) && y<.241+headShift(s))
  assert.ok(arch>2.4 && arch<5.5 && muzzle>=22.5 && muzzle<=23)
  assert.ok(cheek>=65 && cheek<=66 && chin>59 && cheek-chin>1.5 && cheek-temple>1 && cheek-temple<7)
  const eyeLine=half(s.face.eyeL[1])
  // The broadest part sits below the eye, with a smooth return into
  // both the lower jaw and temple, even when viewed from above.
  assert.ok(eyeLine>59 && eyeLine<60 && cheek>eyeLine+.6)
  assert.ok(half(.238)>half(.228) && half(.258)>half(.268))
  assert.ok(cheek>half(.255) && Math.abs(cheek-half(.240))<1)
  const top=x0=>extent(2,(x,y)=>Math.abs(x-x0)<.0025 && y>.215+headShift(s) && y<.28+headShift(s))
  assert.ok(top(.139)>59 && top(.159)>65 && top(.179)>60)
  assert.ok(Math.abs(top(.159)-top(.169))<1.3 && top(.169)-top(.179)<4.5)
  const span=(l,r)=>2*extent(2,(x,y)=>x>l && x<r && y>.125 && y<.218)
  const hip=span(-.13,-.073), waist=span(-.047,-.02), shoulder=span(.06,.12)
  assert.ok(shoulder>=160 && shoulder<=161 && hip>=155 && hip<=156 && waist>=122 && waist<=124 && waist<Math.min(shoulder,hip)-6)
  for(const leg of [s.rig.hl,s.rig.hr]){
    assert.ok(Math.abs(leg[3][2])>=.040 && Math.abs(leg[3][2])<=.043)
    assert.ok(Math.abs(leg[3][2]-leg[2][2])<.0005)
  }
  console.log({arch,cheek,chin,temple,muzzle,hip,waist,shoulder})
})

test('Ruirui has four staggered whisker rows anchored on each cheek and rotated pinnae',async()=>{
  const {surface:s}=await adultFixture()
  const {follicles,earYaw,noseSize}=s.face
  const extraYaw=(earYaw-Math.atan(.55))*180/Math.PI
  assert.ok(extraYaw>=4 && extraYaw<=7)
  assert.ok(noseSize[0]>=.0095 && noseSize[0]<=.010 && noseSize[1]>=.0052 && noseSize[1]<=.0055)
  assert.equal(follicles.length,16)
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

test('All twenty pad domes meet the floor and rise at least 2.6 mm above the surrounding web',async()=>{
  const {surface:s}=await adultFixture()
  const p=s.positions, heights=[]
  for (const leg of [s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]){
    const foot=[]
    for(let k=0;k<p.length;k+=3){
      const x=1000*(p[k]-leg[3][0]), z=1000*(p[k+2]-leg[3][2])
      if(Math.abs(x)<25 && Math.abs(z)<19 && p[k+1]<.006)
        foot.push({x,z,y:1000*p[k+1],mask:s.furParams[k/3*4+3],fur:s.furParams[k/3*4]})
    }
    for (const [x,z,r] of [[-7.25,0,5],[12.92,4.515,2],[12.92,-4.515,2],[9,13.545,2],[9,-13.545,2]]){
      const apex=foot.filter(v=>Math.hypot(v.x-x,v.z-z)<r)
      assert.ok(apex.some(v=>v.y===0 && v.mask>.6 && v.fur<.001))
      const gap=foot.filter(v=>v.mask<.01 && v.y<3.55 && Math.hypot(v.x-x,v.z-z)<(z===0?14:6.5))
      assert.ok(gap.length>=3 && gap.some(v=>v.fur>.10))
      const values=gap.map(v=>v.y).sort((a,b)=>a-b)
      const relief=values[Math.floor(values.length/2)]-Math.min(...apex.map(v=>v.y))
      assert.ok(z===0 ? relief>=2.78 && relief<=2.86 : relief>=2.6 && relief<=3.2)
      heights.push(+relief.toFixed(2))
    }
    assert.ok(foot.length>1050)
  }
  console.log({reliefMm:heights})
})

test('The brow slopes into the crown, the forearms and ankles are thick and all four heels curve up',async()=>{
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
  const front=[268,283,293].map(h=>section(0,(_,y,z)=>Math.abs(z)<6 && Math.abs(y-1000*headShift(s)-h)<1.8))
  assert.ok(front[0]-front[1]>4 && front[0]-front[1]<4.5 && front[1]-front[2]>8)
  const ankles=[],arms=[]
  for(const sign of [-1,1]) for(const h of [32,42,57]){
    const slice=(x,y,z)=>x<0 && z*sign>0 && Math.abs(y-h)<1.4
    const span=section(2,slice)-section(2,slice,false)
    assert.ok(span>21.5 && span<24)
    const arm=(x,y,z)=>x>0 && z*sign>0 && Math.abs(y-h)<1.4
    const armSpan=section(2,arm)-section(2,arm,false)
    assert.ok(armSpan>23 && armSpan<26)
    arms.push(armSpan);ankles.push(span)
  }
  assert.ok([0,3].every(i=>arms[i+2]>arms[i] && arms[i]<34.5))
  const heels=[]
  for(const leg of [s.rig.fl,s.rig.fr,s.rig.hl,s.rig.hr]){
    const [cx,,cz]=leg[3].map(t=>1000*t)
    const heights=[-17,-20,-24].map(u=>section(1,(x,_,z)=>Math.abs(x-cx-u)<.92 && Math.abs(z-cz)<4,false))
    assert.ok(heights[1]>heights[0] && heights[2]>heights[1] && heights[2]-heights[0]>2)
    const paw=(x,y,z)=>Math.abs(z-cz)<30 && Math.abs(x-cx)<24 && y<22
    const width=section(2,paw)-section(2,paw,false)
    assert.ok(width>=39 && width<40)
    heels.push(heights)
  }
  console.log({front,ankles,arms,heels})
})

test('Pelvis, sacrum and all six caudal segments remain connected through poses, rolls and dances',async()=>{
  const {sk,pose}=await adultFixture()
  const r=sk.rig, bones=sk.matrices
  let maxGap=0,maxRootAngle=0,maxTwist=0,frames=0,lengthError=0,limbGap=0
  function verify(){
    sk.update(pose)
    for(const [i,leg] of [r.fl,r.fr,r.hl,r.hr].entries()){
      const index=14+3*i
      const segments=[index,index+1,i<2?index+2:24+i,index+2]
      for(let j=0;j<3;j++){
        const a=new Vector3(...leg[j]),b=new Vector3(...leg[j+1])
        const rest=a.distanceTo(b)
        a.applyMatrix4(bones[segments[j]])
        const other=b.clone().applyMatrix4(bones[segments[j+1]])
        b.applyMatrix4(bones[segments[j]])
        lengthError=Math.max(lengthError,Math.abs(rest-a.distanceTo(b)))
        limbGap=Math.max(limbGap,b.distanceTo(other))
      }
    }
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
  pose.weights=[0,1,0,0]
  for(const sleepStyle of ['sphinx','loaf','supine']){
    pose.morph={...pose.morph,sleepStyle}
    for(let frame=0;frame<180;frame++){
      roll.stepBackSleep(dt,sleepStyle==='supine' && frame<100,1)
      verify()
    }
  }
  pose.weights=[1,0,0,0]
  pose.morph={...pose.morph,sleepStyle:'sphinx'}
  for(const side of [-1,1]){
    roll.side=side
    roll.age=2.48
    roll.wake()
    for(let i=0;i<140;i++){
      roll.step(dt,false,false,side)
      verify()
    }
    assert.ok(!roll.active)
  }
  for(const {id,bpm} of DANCE_LIST){
    const dance=new DanceController()
    dance.setStyle(id);dance.setActive(true)
    for(let i=0;i<400;i++){pose.dance=dance.step(dt,bpm);verify()}
  }
  console.log({frames,maxGapMm:maxGap*1000,maxRootAngle,maxTwist})
  console.log({lengthErrorMm:1000*lengthError,limbGapMm:1000*limbGap})
  assert.ok(lengthError<1e-12 && limbGap<1e-12)
  assert.equal(frames,4062)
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
  for (const sleepStyle of ['sphinx','loaf']) for(const loaf of [.65,.85,1]){
    pose.morph={...pose.morph,sleepStyle}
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

test('five actions, Ruirui first, and three custom sleep choices',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8')
  assert.deepEqual([...html.matchAll(/data-pose="([^"]+)"/g)].map(m=>m[1]),['stand','sit','sleep','walk','dance'])
  assert.match(html,/aria-pressed="true" data-pose="sit"/)
  assert.deepEqual([...html.matchAll(/data-sleep="([^"]+)"/g)].map(m=>m[1]),['sphinx','loaf','supine'])
  assert.equal(PRESET_PETS[0].id,'ruirui')
  assert.equal(PRESET_PETS[0].morph.sleepStyle,'sphinx')
  assert.equal(PRESET_PETS[0].morph.pawPadColor,'#332d2d')
  assert.deepEqual(new Set(PRESET_PETS.map(p=>p.morph.sleepStyle)),new Set(['loaf','sphinx','supine']))
})

test('sleep styles keep a supported torso and distinct paw positions through breathing',async()=>{
  const {surface:s,sk,pose}=await adultFixture()
  const vertex=skin(s,sk.matrices), p=new Vector3()
  const count=s.positions.length/3
  assert.ok(s.cornerUV.length===2*s.indices.length && s.cornerUV.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
  for (const sleepStyle of ['sphinx','loaf','supine']){
    pose.morph={...pose.morph,sleepStyle}
    for(let frame=0;frame<=60;frame++){
      const u=Math.min(1,frame/30)
      pose.weights=[1-u,u,0,0]
      pose.time=frame*.15
      sk.update(pose)
      const floor=Array(7).fill(Infinity)
      for(let i=0;i<count;i++){
        const b=s.skinIndices[4*i],k=b<3?0:b<8?1:b<14?2:b>=26?b-21:3+Math.floor((b-14)/3)
        floor[k]=Math.min(floor[k],vertex(i,p).y)
      }
      assert.ok(Math.min(...floor)>-.0001 && Math.min(...floor)<.002, sleepStyle+' '+frame+' '+floor)
      if (frame<30) continue
      assert.ok(floor[0]<.008 && floor[2]<.004, sleepStyle+' '+floor)
      if (sleepStyle==='supine'){
        assert.ok(floor[1]<.006 && floor.slice(3).every(h=>h>.04))
        assert.ok(sk.matrices[0].elements[5]<-.92)
      } else {
        const paws=[s.rig.fl,s.rig.fr].map((leg,i)=>new Vector3(...leg[3]).applyMatrix4(sk.matrices[16+3*i]))
        assert.ok(Math.abs(paws[0].z+paws[1].z)<.001 && paws[0].z-paws[1].z>.04)
        assert.ok(paws.every(a=>sleepStyle==='sphinx'?Math.abs(a.x-.193)<.003:a.x<.105))
        assert.ok(floor[3]<.001 && floor[4]<.001)
      }
    }
  }
})

test('flop leads with hips, ends on one flank and pushes off with head and forelimbs',async()=>{
  const {sk,pose}=await adultFixture()
  const r=pose.reaction.roll
  pose.weights=[1,0,0,0]
  const lean=b=>Math.abs(Math.atan2(sk.matrices[b].elements[9],sk.matrices[b].elements[10]))
  for(const side of [1,-1]){
    Object.assign(r,{lead:.68,side,rising:false,age:1.52})
    sk.update(pose)
    const angle=lean(2),head=new Vector3(...sk.rig.head).applyMatrix4(sk.matrices[4])
    assert.ok(lean(0)>angle+.25)
    r.age=2.45
    sk.update(pose)
    assert.ok(lean(0)>98*Math.PI/180 && lean(0)<116*Math.PI/180)
    r.wake()
    r.age=1.52
    sk.update(pose)
    assert.ok(lean(2)<angle-.10)
    assert.ok(new Vector3(...sk.rig.head).applyMatrix4(sk.matrices[4]).y>head.y+.005)
  }
})

test('Ruirui can roll directly out of a sphinx sleep and recover on either side',async()=>{
  const {surface:s,sk,pose}=await adultFixture()
  const vertex=skin(s,sk.matrices), pos=new Vector3()
  for(const side of [-1,1]){
    const pet=new PetReactionSystem()
    pose.weights=[0,1,0,0]
    pose.reaction=pet.state
    const roll=pet.state.roll
    const head=new Vector3(),previous=new Vector3()
    let peak=0
    for(let i=0;i<398;i++){
      if(i===250)roll.wake()
      pet.step(dt,i<250,i<250?1:0,true,side,true)
      sk.update(pose)
      pose.time+=dt
      head.fromArray(s.rig.head).applyMatrix4(sk.matrices[4])
      if(i)peak=Math.max(peak,head.distanceTo(previous))
      previous.copy(head)
      if(i%8===0){
        let floor=Infinity
        for(let j=0;j<s.positions.length/3;j++)floor=Math.min(floor,vertex(j,pos).y)
        assert.ok(floor>-.0001 && floor<.002, 'support '+floor)
      }
      if(i===249)assert.ok(roll.bellyUp && roll.side===side)
    }
    console.log({side,peakHeadStepMm:peak*1000})
    assert.ok(peak<.018 && !roll.active)
  }
})

test('Both corneas sit below the supraorbital arch and the lids slide on their caps',async()=>{
  const {surface:s}=await adultFixture()
  const {face,lids}=s
  assert.equal(s.eyes.length,2)
  assert.ok(face.lidCoverage>=.155 && face.lidCoverage<=.175)
  assert.ok(face.upperLidDrop>=.00061 && face.upperLidDrop<=.00066)
  assert.ok(face.pinna[1]>=46.5 && face.pinna[1]<=48.5 && face.pinna[2]>=22 && face.pinna[2]<=23)
  for(const [j,layers] of s.eyes.entries()){
    const origin=j?face.eyeR:face.eyeL,side=j?-1:1
    const [inner,dome]=layers.map(g=>g.getAttribute('position'))
    assert.ok(inner.count>=3000 && dome.count>=1700)
    const c=Math.cos(face.orbitAngle),d=Math.sin(face.orbitAngle)
    const coords=(x,y,z)=>[(z-origin[2])*side*c-(x-origin[0])*d,y-origin[1],(x-origin[0])*c+(z-origin[2])*side*d]
    let centre=-1,rim=-1,high=-1
    for(let i=0;i<inner.count;i++){
      const [x,y,h]=coords(inner.getX(i),inner.getY(i),inner.getZ(i))
      if(Math.hypot(x,y)<.001)centre=Math.max(centre,h)
      if(Math.abs(Math.hypot(x,y)-.01075)<.00018)rim=Math.max(rim,h)
    }
    assert.ok(rim>centre+.0003 && centre<-.005)
    const margins=[]
    for(let i=0;i<s.positions.length/3;i++){
      if(s.positions[i*3+2]*side<=0)continue
      const [u,v,h]=coords(...s.positions.subarray(3*i,3*i+3))
      if(Math.abs(u)<.005 && v>.008 && v<.016)high=Math.max(high,h)
      if(Math.abs(lids[i*4+3])===1)margins.push([u,v,h,lids[i*4],lids[i*4+1]])
    }
    assert.ok(high>.00135 && high<.00150 && margins.length>160)
    const axis=margins.filter(([u])=>Math.abs(u)<.00035).map(([,v])=>v)
    const drop=face.eyeShapeL[1]-0-Math.max(...axis)
    const cover=(face.irisRadius-Math.max(...margins.map(p=>p[1])))/(2*face.irisRadius)
    assert.ok(drop>=.00061 && drop<=.00089 && Math.abs(Math.min(...axis)+.00863)<.00012)
    assert.ok(cover>=.155 && cover<=.175 && Math.abs(cover-face.lidCoverage)<.011)
    for(const [u,v,h,blink,smile] of margins){
      const sag=y=>Math.sqrt(face.globeRadius**2-u*u-y*y)-face.globeRadius
      assert.ok(h-sag(v)>.00032 && h-sag(v)<.0006)
      for(const offset of [blink,smile]){
        for(let k=0;k<=10;k++){
          const y=v+offset*k/10
          const depth=h+sag(y)-sag(v)
          assert.ok(Math.hypot(u,y,depth+face.globeRadius)>face.globeRadius)
        }
      }
    }
    for (const column of [3,4]){
      const seam=margins.filter(p=>Math.abs(p[0])<.00055).map(p=>p[1]+p[column])
      assert.ok(seam.length>2 && Math.max(...seam)-Math.min(...seam)<.0002)
    }
    console.log({side,centre,rim,high,lidSamples:margins.length})
  }
})

test('The side of the sleeping neck stays unfolded from the cheek to the shoulder', async()=>{
  const {surface:s,sk,pose}=await adultFixture()
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),v=skin(s,sk.matrices)
  const patch=[]
  for(let j=0;j<s.indices.length;j+=3){
    const i=s.indices[j],l=s.indices[j+1],m=s.indices[j+2]
    a.fromArray(s.positions,3*i)
    if(a.x<.084 || a.x>.17 || a.y<.168 || a.y>.258 || Math.abs(a.z)<.042) continue
    const normal=b.fromArray(s.positions,3*l).sub(a).cross(c.fromArray(s.positions,3*m).sub(a))
    if(normal.z*Math.sign(a.z)>.65*normal.length())patch.push([i,l,m,normal.z])
  }
  assert.ok(patch.length>1000)
  let minArea=Infinity
  pose.weights=[0,1,0,0]
  for(const sleepStyle of ['loaf','sphinx']){
    pose.morph={...pose.morph,sleepStyle}
    for(let frame=0;frame<40;frame++){
      pose.time=frame*.23
      sk.update(pose)
      for(const [i,l,m,area] of patch){
        v(i,a)
        const projected=v(l,b).sub(a).cross(v(m,c).sub(a)).z
        minArea=Math.min(minArea,projected/area)
      }
    }
  }
  console.log({neckTriangles:patch.length,minArea})
  assert.ok(minArea>.01,'Inverted side of neck at rest')
})

test('Ribs support the rolling body before the nose approaches the floor', async()=>{
  const {surface:s,sk,pose}=await adultFixture()
  const v=skin(s,sk.matrices),p=new Vector3(),roll=pose.reaction.roll
  const ribs=[],nose=[]
  for(let i=0;i<s.positions.length/3;i++){
    if(s.skinIndices[4*i]===2)ribs.push(i)
    if(s.positions[3*i]>.230)nose.push(i)
  }
  assert.ok(ribs.length>500 && nose.length>12)
  let maxGap=0,clearance=Infinity
  for(const side of [-1,1]) for(const asleep of [false,true]){
    pose.weights=asleep?[0,1,0,0]:[1,0,0,0]
    for(let k=20;k<=60;k++){
      roll.side=side
      roll.lead=asleep?.14:.68
      roll.age=roll.lead+1.58*k/60
      pose.time=roll.age
      sk.update(pose)
      let gap=Infinity
      for(const i of ribs)gap=Math.min(gap,v(i,p).y)
      for(const i of nose)clearance=Math.min(clearance,v(i,p).y)
      maxGap=Math.max(maxGap,gap)
    }
  }
  console.log({ribGapMm:1000*maxGap,noseClearanceMm:1000*clearance})
  assert.ok(maxGap<.004 && clearance>.008)
})

test('Elbows, wrists, knees and hocks stay flexed on the flank and on the back', async()=>{
  const {sk,pose}=await adultFixture()
  const {fl,fr,hl,hr}=sk.rig
  const bend=(a,b,c)=>b.clone().sub(a).angleTo(c.clone().sub(b))*180/Math.PI
  const angles=[180,180,180,180]
  for(const back of [false,true]) for(const side of [-1,1]){
    pose.weights=back?[0,1,0,0]:[1,0,0,0]
    pose.morph={...pose.morph,sleepStyle:back?'supine':'sphinx'}
    Object.assign(pose.reaction.roll,{age:back?0:2.42,lead:.68,side})
    for(let i=0;i<20;i++){
      pose.time=i*.29
      sk.update(pose)
      for(const [j,leg] of [fl,fr,hl,hr].entries()){
        const b=14+3*j
        const place=(k,id)=>new Vector3(...leg[k]).applyMatrix4(sk.matrices[id])
        const start=place(0,b), joint=place(1,b+1), cuff=place(2,b+1), paw=place(3,b+2)
        const k=j<2?0:2
        angles[k]=Math.min(angles[k],bend(start,joint,cuff))
        angles[k+1]=Math.min(angles[k+1],bend(joint,cuff,paw))
      }
    }
  }
  console.log({minBendDegrees:angles})
  assert.ok(angles.every(a=>a>30 && a<160))
})

test('The silver portrait uses a sage iris, umber nose and a path-free embedded atlas',async()=>{
  const {morph}=PRESET_PETS.find(p=>p.id==='ruirui')
  assert.equal(morph.eyeColor,'#91ab80')
  assert.equal(morph.noseColor,'#7d5146')
  const blob=await readFile(new URL('../public/models/dango.glb',import.meta.url))
  const header=blob.toString('utf8',20,20+blob.readUInt32LE(12))
  const doc=JSON.parse(header)
  assert.equal(doc.images.length,3)
  for (const image of doc.images) {
    assert.equal(image.uri,undefined)
    assert.equal(image.mimeType,'image/jpeg')
    assert.ok(Number.isInteger(image.bufferView))
  }
  assert.doesNotMatch(header,/file:|agent-session-attachments|[a-z]:[\\/]/i)
})

test('The compact web mesh preserves a localized lip opening and the closed body volume',async()=>{
  const blob=await readFile(new URL('../public/models/dango.glb',import.meta.url))
  const json=JSON.parse(blob.toString('utf8',20,20+blob.readUInt32LE(12)))
  const body=json.meshes[0].primitives[0]
  assert.ok(blob.length<=5_200_000 && !body.targets)
  const accessor=name=>json.accessors[body.attributes[name]]
  assert.ok(accessor('POSITION').count<65535 && json.accessors[body.indices].componentType===5123)
  assert.equal(accessor('_WELD').componentType,5123)
  assert.equal(accessor('_BONES').componentType,5121)
  assert.ok(accessor('_WEIGHTS').normalized && json.images.reduce((n,i)=>n+json.bufferViews[i.bufferView].byteLength,0)<1100000)
  const {surface:s}=await adultFixture()
  const a=new Vector3(),b=a.clone(),c=a.clone()
  let volume=0
  for(let k=0;k<s.indices.length;k+=3){
    a.fromArray(s.positions,3*s.indices[k])
    b.fromArray(s.positions,3*s.indices[k+1])
    c.fromArray(s.positions,3*s.indices[k+2])
    volume+=a.dot(b.cross(c))
  }
  volume*=1000/6
  assert.ok(volume>=6.28 && volume<=6.29)
  const depth=(y,z)=>sectionAt(s,new Vector3(.30,y*.001+headShift(s),z*.001),new Vector3(-1,0,0),'x')[1]*1000
  const profile=z=>Array.from({length:81},(_,i)=>[217.4+i*.1,depth(217.4+i*.1,z)])
  const trench=z=>profile(z).filter(([h])=>h>=217.4 && h<223.4).sort((a,b)=>a[1]-b[1])[0][0]
  const skew=trench(3.35)-trench(-3.35)
  const centre=profile(0).filter(([h])=>h>=219.4 && h<=221.4).sort((a,b)=>a[1]-b[1])[0]
  console.log({volume,skew,centre,bytes:blob.length})
  const recess=(depth(centre[0]-1.8,0)+depth(centre[0]+1.8,0))/2-centre[1]
  console.log({recess})
  assert.ok(skew>=1.2-1e-6 && skew<=1.4+1e-6 && centre[1]>s.face.eyeL[0]*1000+3)
  assert.ok(recess>4.2 && recess<4.5)
})

test('Shoulders and outer thighs swing above the knees as weight shifts across the pelvis',async()=>{
 const {surface:s,sk,pose}=await adultFixture()
const v=skin(s,sk.matrices),p=new Vector3()
for(const [bone,cx] of [[14,.107],[17,.107],[20,-.100],[23,-.100]]){
 const ids=[]
 for(let i=0;i<s.positions.length/3;i++){
 const [x,y,z]=s.positions.slice(i*3,i*3+3)
 if(Math.abs(x-cx)<.03&& y>.147&&y<.18 &&z*([14,20].includes(bone)?1:-1)>.05)ids.push(i)
 }
 const a=[],b=[],tilt=[]
 for(let i=0;i<120;i++){
 sk.update({...pose,time:i/120*PERIOD,walkPhase:i/120,walkSpeed:1,weights:[0,0,1,0]})
 a.push(ids.reduce((acc,j)=>acc+v(j,p).x,0)/ids.length)
 tilt.push(sk.matrices[0].elements[6]);b.push(new Vector3(...sk.rig.pelvis).applyMatrix4(sk.matrices[0]).z)
 }
 const span=x=>Math.max(...x)-Math.min(...x)
 assert.ok(ids.length>=25 && span(a)>(bone<20?.019:.033))
 assert.ok(span(b)>=.012 && span(b)<=.018 && span(tilt)>.109 && span(tilt)<.151)
 console.log(bone,ids.length,Math.max(...a)-Math.min(...a),Math.max(...b)-Math.min(...b))
}
})

test('Idle ear turns are independent, damped and return to neutral',async()=>{
 const {sk,pose}=await adultFixture(),pet=new PetReactionSystem()
 let left=0,right=0,peak=0,prev=[0,0]
 for(let i=0;i<720;i++){
   pet.step(dt,false,0,false,0,true)
   sk.update({...pose,reaction:pet.state,time:i*dt})
   const [a,b]=pet.state.listen.map(v=>v.yaw)
   left=Math.max(left,a-b);right=Math.max(right,b-a)
   peak=Math.max(peak,Math.abs(a-prev[0]),Math.abs(b-prev[1]))
   prev=[a,b]
 }
 console.log({left,right,peak})
 assert.ok(left>.21 && right>.21 && peak<.065)
})

test('Envelope tracks the full mesh during flank rolls, sleep and recovery',async()=>{
 const {surface:s,sk,pose}=await adultFixture(),v=skin(s,sk.matrices),p=new Vector3()

 let difference=0,angle=0
 for(let i=0;i<240;i++){
   pose.time=i/60
   pose.weights=i<15?[0,0,1,0]:i<30?[1,0,0,0]:i<40?[0,0,0,1]:[0,1,0,0]
   pose.walkSpeed=pose.weights[2];pose.walkPhase=i/15
   const u=(i-40)%100/99
   pose.morph={...pose.morph,sleepStyle:i>=140?'supine':'sphinx'}
   Object.assign(pose.reaction.roll,{lead:.68,side:i%2?-1:1,age:i<40 || i>=140?0:.68+u*1.58,sleepTurn:i>=140?u:0})
   sk.update(pose)
   let low=Infinity
   for(let j=0;j<s.positions.length/3;j++)low=Math.min(low,v(j,p).y)
   difference=Math.max(difference,Math.abs(sk.lowestY()-low))
   const tail=s.rig.tail.map((xyz,k)=>new Vector3(...xyz).applyMatrix4(sk.matrices[k?k+7:0]))
   for(let j=1;j<6;j++)angle=Math.max(angle,tail[j].clone().sub(tail[j-1]).angleTo(tail[j+1].clone().sub(tail[j])))
 }
 const proxy=pickingMesh(s).indices.length/3
 console.log({floorErrorMm:difference*1000,angle:angle*180/Math.PI,samples:sk.envelope.seeds.length,proxy})
 assert.ok(proxy>=1200 && proxy<=2400 && sk.envelope.seeds.length<=2000 && difference<.00015)
 assert.ok(angle<1.1)
})

test('both irises receive room light and go black at zero irradiance', {timeout:60000},async t=>{
  const {existsSync}=await import('node:fs')
  const {mkdtemp,rm}=await import('node:fs/promises')
  const {spawn}=await import('node:child_process')
  const {resolve}=await import('node:path')
  const exe=[process.env.CHROME_BIN,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium','/usr/bin/google-chrome']
    .find(p=>p&&existsSync(p))
  if(!exe)return t.skip('Set CHROME_BIN to run WebGL checks on this machine')
  // Wait on a local completion message. --dump-dom can return before
  // GLTFLoader has decoded the 2K maps with createImageBitmap.
  let complete,fail,browser,timeout
  const result=new Promise((ok,bad)=>{complete=ok;fail=bad})
  const server=await createServer({configFile:false,
    plugins:[{name:'frame-readback',configureServer(s){
      s.middlewares.use('/__measured',(req,res)=>{
        let text=''
        req.on('data',s=>text+=s)
        req.on('end',()=>{res.end('ok');complete(text)})
      })
    }}],server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'})
  const dir=await mkdtemp(resolve('node_modules','.ruirui-light-'))
  try {
    await server.listen()
    const url='http://127.0.0.1:'+server.httpServer.address().port+'/tests/lighting.html?report'
    browser=spawn(exe,['--headless','--no-first-run','--disable-background-networking',
      '--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+dir,url],
      {windowsHide:true,stdio:'ignore'})
    browser.on('error',fail)
    browser.on('exit',code=>fail(Error('Browser exited early '+code)))
    timeout=setTimeout(()=>fail(Error('Timed out awaiting actual WebGL pixels')),44000)
    const raw=await result
    assert.ok(raw?.startsWith('[['),raw)
    const [lit,dark,pupil,resting,joy,sun,maps,blinkLeaks,smileLeaks]=JSON.parse(raw)
    console.log({lit,dark,pupil,driver:{resting,joy,sun},opticalWidth:{
      day:pupilAperture(resting,.87),joy:pupilAperture(joy,.87),sun:pupilAperture(sun,1.5)
    },maps,blinkLeaks,smileLeaks})
    // The shared driver is unchanged. The optical material maps its
    // measured values to aperture; measure the rendered strip as well.
    const width=pupilAperture(resting,.87)
    assert.ok(width>=.50 && width<=.54 && Math.abs(pupilAperture(sun,1.5)-.24)<.015)
    for(const dilated of [pupilAperture(joy,.87),pupilAperture(resting,.25)])
      assert.ok(dilated>=.61 && dilated<=.65)
    assert.deepEqual(maps,[[2048,2048],[1024,1024],[1024,1024]])
    assert.equal(blinkLeaks+smileLeaks,0)
    assert.ok(pupil.every(v=>v>=.49 && v<=.56))
    assert.ok(lit.every(v=>v>12))
    assert.deepEqual(dark,[0,0])
  } finally {
    clearTimeout(timeout)
    if(browser && browser.exitCode===null)browser.kill()
    await server.close()
    await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:200})
  }
})
