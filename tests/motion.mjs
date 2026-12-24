import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { Matrix4, Quaternion, Vector3 } from 'three'
const glb=readFileSync('public/models/ruirui.glb'), size=glb.readUInt32LE(12)
const doc=JSON.parse(glb.toString('utf8',20,20+size))
const binary=glb.subarray(28+size)
const parts=doc.meshes[0].primitives[0], slots=doc.skins[0].joints
const names=slots.map(j=>doc.nodes[j].name)
const poses={SitIdle:4,StandIdle:4,Walk:1.08,Loaf:5,SleepCurl:6,PetRoll:3.8,Playful:3.2,Meow:1.2}
const components={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}
const types={5126:Float32Array,5123:Uint16Array,5121:Uint8Array}
function read(i){
 const acc=doc.accessors[i],arr=types[acc.componentType],stride=components[acc.type]
 const out=new arr(acc.count*stride)
 function array(id,type,len){
  const v=doc.bufferViews[id]
  return new type(binary.buffer,binary.byteOffset+v.byteOffset,len)
 }
 if(acc.bufferView!=null)out.set(array(acc.bufferView,arr,out.length))
 if(acc.sparse){
  const {count,indices,values}=acc.sparse
  const ids=array(indices.bufferView,types[indices.componentType],count),vals=array(values.bufferView,arr,count*stride)
  ids.forEach((j,i)=>out.set(vals.subarray(i*stride,(i+1)*stride),j*stride))
 }
 return out
}
const joint=read(parts.attributes.JOINTS_0),weight=read(parts.attributes.WEIGHTS_0),pos=read(parts.attributes.POSITION)
const keys=parts.targets.map(t=>read(t.POSITION))
const ib=read(doc.skins[0].inverseBindMatrices)
const parent=slots.map(node=>doc.nodes.findIndex(n=>n.children?.includes(node)))
test('GLB budget, self-contained surface, eyes and four expression targets',()=>{
 assert.equal(glb.readUInt32LE(0),0x46546c67)
 assert.equal(glb.readUInt32LE(4),2)
 assert.equal(glb.readUInt32LE(8),glb.length)
 assert.ok(glb.length<=8_000_000)
 assert.equal(doc.images.length,3)
 for(const image of doc.images)assert.ok(!image.uri && Number.isInteger(image.bufferView))
 assert.deepEqual(doc.meshes[0].extras.targetNames,['Blink','HappySquint','Meow','EarRelax'])
 for(const key of keys)assert.ok(key.some(x=>Math.abs(x)>.002))
 for(const n of ['CorneaL','CorneaR','Whiskers','InnerLip']){
  const i=doc.nodes.findIndex(v=>v.name===n)
  assert.ok(doc.nodes[names.indexOf('Head')].children.includes(i))
 }
 assert.equal(read(parts.indices).length/3,41600)
 console.log('bytes',glb.length,'vertices',pos.length/3)
})
test('articulated parents, normalized skin and no opposing limb influences',()=>{
 function chain(s){
  const path=s.split(' ')
  for(let i=1;i<path.length;i++)assert.equal(names[parent[names.indexOf(path[i])]],path[i-1])
 }
 chain('Root Pelvis Spine1 Spine2 Spine3 Chest Neck1 Neck2 Head Jaw')
 chain('Pelvis Tail1 Tail2 Tail3 Tail4 Tail5 Tail6 Tail7 Tail8')
 for(const side of ['L','R']){
  chain('Head Ear_'+side)
  chain('Chest '+'Scapula UpperArm Forearm Wrist FrontPaw FrontToe'.split(' ').map(n=>n+'_'+side).join(' '))
  chain('Pelvis '+'Thigh Shin Hock HindPaw HindToe'.split(' ').map(n=>n+'_'+side).join(' '))
 }
 assert.equal(doc.accessors[parts.attributes.WEIGHTS_0].normalized,true)
 assert.equal(weight.length,4*pos.length/3)
 for(let i=0;i<weight.length;i+=4){
  let sum=0
  for(let j=0;j<4;j++){
   const w=weight[i+j],b=names[joint[i+j]]
   sum+=w;assert.ok(b)
   if(w>0&&b.endsWith('_L'))assert.ok(pos[3*i/4]>=0)
   if(w>0&&b.endsWith('_R'))assert.ok(pos[3*i/4]<=0)
  }
  assert.equal(sum,65535)
 }
})
function tracks(clip){
 return clip.channels.map(({sampler,target})=>{
  const {input,output}=clip.samplers[sampler]
  return {t:read(input),values:read(output),id:target.node,path:target.path}
 })
}
test('eight native clips, duration, frame cadence and loop closure',()=>{
 assert.deepEqual(doc.animations.map(a=>a.name).sort(),Object.keys(poses).sort())
 for(const a of doc.animations){
  assert.equal(a.extras.fps,30)
  for(const {t,values,path} of tracks(a)){
   assert.equal(t[0],0);assert.ok(Math.abs(t.at(-1)-poses[a.name])<1e-6)
   assert.ok(values.every(Number.isFinite))
   if(t.length>2)for(let i=1;i<t.length;i++)assert.ok(t[i]-t[i-1]<=1/30+.00001)
   if(a.name!=='Meow'){
    const m=path==='translation'?3:4
    const start=values.slice(0,m),end=values.slice(-m)
    const distance=s=>Math.hypot(...start.map((x,i)=>x-s*end[i]))
    assert.ok(Math.min(distance(1),path==='rotation'?distance(-1):Infinity)<1e-5,a.name+' '+path)
   }
  }
 }
})
// Evaluate the actual packed channels, skin matrices and morph displacements at every key.
function sample(clip){
 const list=tracks(clip),frames=list.reduce((a,b)=>a.length>b.t.length?a:b.t,[])
 const joints=slots.map(i=>({p:new Vector3().fromArray(doc.nodes[i].translation),q:new Quaternion(),w:new Matrix4(),bind:new Matrix4().fromArray(ib,16*i),skin:new Matrix4()}))
 const scale=new Vector3(1,1,1),face=[0,0,0,0],rows=new Float64Array(joints.length*4)
 let lo=Infinity,hi=-Infinity,slide=0,peak=0,contacts=0
 const anchors={}
 for(const [frame,sec] of frames.entries()){
  for(const {id,t,values,path} of list){
   const i=t.length===2?0:frame
   if(path==='translation')joints[id].p.fromArray(values,i*3)
   if(path==='rotation')joints[id].q.fromArray(values,i*4)
   if(path==='weights')for(let k=0;k<4;k++)face[k]=values[i*4+k]
  }
  joints.forEach((b,k)=>{
   b.w.compose(b.p,b.q,scale)
   if(k)b.w.premultiply(joints[parent[k]].w)
   const m=b.skin.multiplyMatrices(b.w,b.bind).elements
   for(let j=0;j<4;j++)rows[4*k+j]=m[4*j+1]
  })
  let floor=Infinity
  const active=face.map((n,i)=>n?[keys[i],n]:null).filter(Boolean)
  for(let i=0,v=0;i<pos.length;i+=3,v+=4){
   let x=pos[i],y=pos[i+1],z=pos[i+2],h=0
   for(let m=0;m<active.length;m++){
    const [delta,w]=active[m];x+=w*delta[i];y+=w*delta[i+1];z+=w*delta[i+2]
   }
   for(let j=v;j<v+4;j++){
    const b=4*joint[j];h+=weight[j]*(rows[b]*x+rows[b+1]*y+rows[b+2]*z+rows[b+3])
   }
   floor=Math.min(floor,h/65535)
  }
  lo=Math.min(lo,floor);hi=Math.max(hi,floor)
  for(const paw of ['FrontPaw_L','FrontPaw_R','HindPaw_L','HindPaw_R']){
   const v=new Vector3().setFromMatrixPosition(joints[names.indexOf(paw)].w)
   if(clip.name==='Walk'){
    const u=sec/poses.Walk,off=clip.extras.footfalls[paw]
    const step=Math.floor(u-off+1e-6),phase=u-off-step
    peak=Math.max(peak,v.y-(paw.startsWith('Front')?.022:.024))
    if(phase>clip.extras.stance+.00001)continue
    v.z+=clip.extras.strideMeters*(u-step)
   }else if(clip.name==='Playful'){
    if(v.y>(paw.startsWith('Front')?.02202:.02402)){delete anchors[paw];continue}
   }else if(!['SitIdle','StandIdle','Loaf','SleepCurl','Meow'].includes(clip.name))continue
   v.y=0
   anchors[paw]??=v.clone();slide=Math.max(slide,v.distanceTo(anchors[paw]));contacts++
  }
 }
 console.log(clip.name,frames.length,'frames, floor mm', (1000*lo).toFixed(4),(1000*hi).toFixed(4),'stance drift mm',(1000*slide).toFixed(4),'lift mm',(1000*peak).toFixed(2))
 assert.ok(lo>=-.00005&&hi<.0004,clip.name+' floor')
 assert.ok(slide<.00005,clip.name+' sliding')
 if(clip.name==='Walk')assert.ok(peak>.022 && peak<.028 && contacts>60)
}
for(const a of doc.animations)test('ground and stance / '+a.name,()=>sample(a))
test('no private sources or filesystem paths in app and bundle',()=>{
 function check(dir){
  for(const item of readdirSync(dir,{withFileTypes:true})){
   const path=dir+'/'+item.name
   if(item.isDirectory()){check(path);continue}
   assert.doesNotMatch(path,/\.(jpg|png|mp4|mov|blend|npz)$/i)
   const s=readFileSync(path).toString('latin1')
   assert.doesNotMatch(s,/([a-z]:[\\/]+(?:Users|Project)|[\\/]AppData[\\/]|[a-z0-9]{8}-[a-z0-9-]{27}[\\/]|[a-f0-9]{64}|pasted\.jpg)/i)
  }
 }
 for(const d of ['src','public','dist'])if(existsSync(d))check(d)
})
