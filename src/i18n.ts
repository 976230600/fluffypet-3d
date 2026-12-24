import {actions, type Lang, type Pose} from './types'
const copy={
  zh:{name:'睿睿的午后',intro:'睿睿正在伸懒腰…',hint:'轻点听喵声　·　抚摸睿睿　·　拖动背景环视',walk:'轻点木地板，带睿睿去散步',labels:['坐姿','揣手','站立','走路','睡姿','玩耍'],audio:'声音',reset:'恢复视角',photo:'保存照片',lang:'English',error:'加载失败，点击重试'},
  en:{name:'Ruirui’s afternoon',intro:'Ruirui is stretching…',hint:'Tap to meow  ·  Stroke to pet  ·  Drag the room to orbit',walk:'Tap the floor to guide Ruirui',labels:['Sit','Loaf','Stand','Walk','Sleep','Play'],audio:'Sound',reset:'Reset view',photo:'Save photo',lang:'中文',error:'Couldn’t load. Tap to retry.'}
}
const icons=[
'M10 14 9 5l6 4h4l6-4-1 9q-2 5-7 5t-7-5ZM12 18Q5 23 9 29h16q1-7-4-11M14 24v5m5-5v5m6 0q7-1 4-8M14 13h.2m5.8 0h.2',
'M4 19l1-7 5 3h4l5-3v7q0 6-7 6t-8-6ZM19 16q8-2 11 6 2 5-3 5H8q-4 0-3-4m4-3h.2m5 0h.2m8 6v-2m4 2v-2',
'M3 14 5 6q6 4 10-2V8l-4 3H7L3 8v6Zm5 1h.3m4 0h.3M15 13q10-2 11 5v9h-4l-1-6h-6l-2 6H9v-7m17 1q7-3 3-13',
'M3 13V7l5 3h4l4-3v6q-3 8-12 3Zm13 0q10-2 10 6l4 5-3 3-6-6-6 1-6 5-3-2 5-7m14-3q5-1 4-10m-9 17-1 5m-5-4 1 4M7 13h.1m5 0h.1',
'M15 14q10-4 14 4 6 11-11 10H9q-7-1-5-8v-6l5 3 5-3 2 6q2 6-6 6m-3-5q1 1 2 0m3 0 1 1m13-1q-4 6-11 6M19 10l4-4h-4m0 4h4',
'M4 19v-6l5 3 5-3v6q-2 6-9 3Zm11-2q7-10 11-3l3 12h-4l-3-7-7 6H5m20-13q4 0 5-7M6 8l1-5m4 6 3-4m-6 14h.1m3 0h.1'
]
export const el=(id:string)=>document.getElementById(id)!
export function ui(select:(pose:Pose)=>void){
  let lang:Lang=(new URLSearchParams(location.search).get('lang')==='en'?'en':'zh')
  let selected:Pose='SitIdle'
  const buttons=actions.map((id,i)=>{
    const b=document.createElement('button');b.dataset.pose=id
    b.innerHTML='<svg viewBox="0 0 34 34"><path d="'+icons[i]+'"/></svg><span></span>'
    b.onclick=()=>select(id);el('dock').append(b);return b
  })
  function draw(){
    const t=copy[lang]
    document.documentElement.lang=lang
    el('brand').textContent=t.name;el('intro').textContent=t.intro
    el('lang').textContent=lang==='zh'?'EN':'中'
    el('hint').textContent=selected==='Walk'?t.walk:t.hint
    for(const k of ['audio','photo','reset','lang'] as const){
      el(k).title=t[k];el(k).setAttribute('aria-label',t[k])
    }
    buttons.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(selected===actions[i]))
      b.querySelector('span')!.textContent=t.labels[i]
    })
  }
  el('lang').onclick=()=>{lang=lang==='zh'?'en':'zh';draw()}
  draw()
  return {set:(id:Pose)=>{selected=id;draw()},error:()=>{el('intro').textContent=copy[lang].error;el('boot').onclick=()=>location.reload()}}
}
