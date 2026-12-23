import type { GlbPetSurfaceData } from './glbCatLoader'

type Skin = Pick<GlbPetSurfaceData,'positions'|'indices'|'skinWeights'|'skinIndices'>

function cells(s:Skin, step:number){
  const cells=new Map<number,number>()
  const ids:number[]=[],errors:number[]=[]
  const p=s.positions, remap=new Uint32Array(p.length/3)
  for(let i=0;i<remap.length;i++){
    const x=p[3*i]/step,y=p[3*i+1]/step,z=p[3*i+2]/step
    const a=Math.round(x),b=Math.round(y),c=Math.round(z)
    const key=a+1024*(b+1024*c), d=(a-x)**2+(b-y)**2+(c-z)**2
    let index=cells.get(key)
    if(index===undefined){
      index=ids.length
      cells.set(key,index)
      ids.push(i);errors.push(d)
    }else if(d<errors[index]){ids[index]=i;errors[index]=d}
    remap[i]=index
  }
  return {ids,remap}
}

const cache=new WeakMap<Skin,Skin>()
export function pickingMesh(s:Skin):Skin{
  const previous=cache.get(s)
  if(previous)return previous
  if(s.indices.length<=7200)return s
  const {ids,remap}=cells(s,.0195)
  const index:number[]=[]
  const seen=new Set<number>()
  for(let i=0;i<s.indices.length;i+=3){
    const a=remap[s.indices[i]],b=remap[s.indices[i+1]],c=remap[s.indices[i+2]]
    if(a===b||b===c||a===c)continue
    const low=Math.min(a,b,c),high=Math.max(a,b,c)
    const key=low+ids.length*(high+ids.length*(a+b+c-low-high))
    if(!seen.has(key)){index.push(a,b,c);seen.add(key)}
  }
  const gather=(src:Float32Array,k:number)=>{
    const out=new Float32Array(ids.length*k)
    for(let i=0;i<ids.length;i++)for(let j=0;j<k;j++)out[i*k+j]=src[ids[i]*k+j]
    return out
  }
  const proxy={indices:new Uint32Array(index),positions:gather(s.positions,3),
    skinIndices:gather(s.skinIndices,4),skinWeights:gather(s.skinWeights,4)}
  cache.set(s,proxy)
  return proxy
}

/** Seed contact queries on a coarse envelope, then follow the actual
 * mesh downhill. Refinement uses the original skin, including pad tips. */
export function contactEnvelope(s:Skin){
  const {ids}=cells(s,.0152)
  const p=s.positions,t=s.indices, n=p.length/3
  const offset=new Uint32Array(n+1)
  for(let j=0;j<t.length;j++)offset[t[j]+1]++
  for(let i=1;i<=n;i++)offset[i]+=offset[i-1]
  const cursor=offset.slice(),edges=new Uint32Array(t.length)
  for(let i=0;i<t.length;i++)edges[cursor[t[i]]++]=t[i%3===2?i-2:i+1]
  const seeds=new Set(ids)
  for(let i=0;i<n;i++)if(p[3*i+1]<=.000001)seeds.add(i)
  return {seeds:Uint32Array.from(seeds),offset,edges}
}
