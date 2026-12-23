// Run from the project root with node tests/performance.mjs.
// Test-only instrumentation is served by an ephemeral loopback Vite server.
import {build} from 'vite'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

async function profile(app,proxy){
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  while(!app.furSystem || !document.getElementById('boot').classList.contains('ready'))await tick()
  const now=()=>performance.now()
  const s=app.surface,sk=app.skeleton
  const gl=app.renderer.getContext()
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const result={firstFrameMs:now(),width:innerWidth,height:innerHeight,renderer:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'WebGL',
    strands:app.furSystem.getStrandCount(),proxyTriangles:proxy(s).indices.length/3,contactSamples:sk.envelope.seeds.length}
  for(let i=0;i<10;i++)await tick()
  const cpu=[],frames=[]
  const run=app.loop.bind(app)
  app.loop=ms=>{
    const start=now()
    run(ms)
    cpu.push(now()-start)
    frames.push(ms)
  }
  app.setPose('walk');app.walker.setUserTarget(1.15,0)
  while(frames.length<100)await tick()
  const time=frames.at(-1)-frames[0]
  result.fps=(frames.length-1)*1000/time
  result.cpuMeanMs=cpu.reduce((a,b)=>a+b,0)/cpu.length
  result.cpuP95Ms=cpu.sort((a,b)=>a-b)[Math.floor(cpu.length*.95)]
  result.finalStrands=app.furSystem.getStrandCount()
  app.setPose('sit')
  app.walker.resetToCenter()
  app.camCtrl.reset()
  for(let i=0;i<60;i++)await tick()
  const batch=fn=>{
    let t=now()
    for(let i=0;i<500;i++)fn(i)
    t=now()
    for(let i=0;i<2000;i++)fn(i)
    return (now()-t)/2000
  }
  let hits=0
  result.pickMs=batch(i=>{if(app.pickPet(innerWidth*.5+Math.sin(i)*10,innerHeight*.5))hits++})
  result.hits=hits
  app.setPose('sleep')
  for(let i=0;i<85;i++)await tick()
  result.floorMs=batch(()=>sk.lowestY())
  const low=Array(9)
  result.groupsMs=batch(()=>sk.lowestY(low.fill(Infinity),0))
  result.glError=gl.getError()
  return result
}
const chrome=[process.env.CHROME_BIN,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(f=>f&&existsSync(f))
assert.ok(chrome,'Provide CHROME_BIN')
let done,fail,timer,browser
const received=new Promise((ok,bad)=>{done=ok;fail=bad})
const result=await build({logLevel:'silent',build:{write:false},
  plugins:[{name:'timings',enforce:'pre',
    transform(code,id){
      if(!id.endsWith('/src/main.ts'))return
      return code.replace(/new FluffyPetApp\(\)\s*$/,()=>`import {pickingMesh} from './pet/support'
        const app=new FluffyPetApp()
        ;(${profile.toString()})(app,pickingMesh).then(r=>fetch('/__stats',{method:'POST',body:JSON.stringify(r)}))`)
    }
  }]})
const assets=new Map(result.output.map(file=>['/'+file.fileName,file.code??file.source]))
for(const key of ['/paw.svg','/models/dango.glb'])assets.set(key,await readFile('public'+key))
const server=createServer((req,res)=>{
  if(req.url==='/__stats'){
    let data=''
    req.on('data',s=>data+=s)
    req.on('end',()=>{res.end();done(JSON.parse(data))})
    return
  }
  const path=req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]
  if(!assets.has(path)){res.writeHead(404);res.end();return}
  const type={css:'text/css',js:'text/javascript',html:'text/html',glb:'model/gltf-binary',svg:'image/svg+xml'}[path.split('.').pop()]
  res.setHeader('Content-Type',type+';charset=utf-8')
  res.end(assets.get(path))
})
const dir=await mkdtemp(resolve('node_modules','.ruirui-bench-'))
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  browser=spawn(chrome,['--headless=new','--disable-background-networking','--no-first-run','--window-size=1280,900',
    '--enable-unsafe-swiftshader','--user-data-dir='+dir,'http://127.0.0.1:'+server.address().port+'/?lang=zh'],{windowsHide:true,stdio:'ignore'})
  browser.on('error',fail)
  browser.on('exit',code=>fail(new Error('Browser exited '+code)))
  timer=setTimeout(()=>fail(new Error('Chromium timing run timed out')),155000)
  const data=await received
  data.glbBytes=assets.get('/models/dango.glb').byteLength
  console.log(JSON.stringify(data,null,2))
  assert.ok(data.glbBytes<=5_200_000 && data.fps>=55,'Check V6 web payload and hardware frame budget')
  assert.ok(data.hits>2000 && data.pickMs<1 && data.floorMs<1 && data.groupsMs<1 && data.glError===0)
}finally{
  clearTimeout(timer)
  if(browser && browser.exitCode===null)browser.kill()
  server.close()
  await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:200})
}
