import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {existsSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{host:'127.0.0.1',port:0,open:false},logLevel:'error'})
let browser
try {
 await server.listen()
 const home=process.env.LOCALAPPDATA+'/ms-playwright'
 const cached=existsSync(home)?readdirSync(home).filter(n=>n.startsWith('chromium-')).sort().reverse().map(n=>home+'/'+n+'/chrome-win64/chrome.exe'):[]
 const executablePath=[process.env.CHROME_PATH,chromium.executablePath(),...cached].find(p=>p&&existsSync(p))
 const flags=['--enable-webgl','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling']
 if(process.platform==='win32')flags.push('--use-angle=d3d11')
 browser=await chromium.launch({headless:true,args:flags,...(executablePath?{executablePath}:{channel:'chrome'})})
 const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID|WebGL.*error/i.test(msg.text()))errors.push(msg.text())})
 await page.goto(server.resolvedUrls.local[0])
 await page.waitForFunction(()=>window.studio&&document.getElementById('boot').classList.contains('ready'))
 const result=await page.evaluate(()=>{
  const {renderer,fur,cat}=studio,gl=renderer.getContext()
  return {renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
   firstFrameMs:performance.now(),size:[gl.drawingBufferWidth,gl.drawingBufferHeight],shells:fur.count,
   shared:fur.layers.every(f=>f.skeleton===cat.coat.skeleton&&f.morphTargetInfluences===cat.coat.morphTargetInfluences),
   clips:[],errors:[gl.getError()]}
 })
 assert.ok(result.shared&&result.shells>=10)
 await page.waitForTimeout(550)
 for(const clip of ['StandIdle','Walk','Loaf','SleepCurl','Playful','SitIdle']){
  await page.locator('[data-pose="'+clip+'"]').click()
  await page.waitForTimeout(710)
  const sample=await page.evaluate(()=>[studio.c.current,studio.renderer.getContext().getError()])
  assert.equal(sample[0],clip);result.clips.push(sample[0]);result.errors.push(sample[1])
  if(clip==='Walk'){
   result.walk=await page.evaluate(async()=>{
    const {c,cat,fur}=studio, action=c.mixer.clipAction(cat.clips.Walk)
    const anchors={},times=[],start=performance.now()
    let drift=0
    for(let i=0;i<150;i++){
     times.push(await new Promise(requestAnimationFrame))
     for(const [name,offset] of Object.entries({FrontPaw_L:.25,FrontPaw_R:.75,HindPaw_L:0,HindPaw_R:.5})){
      const t=(action.time/action.getClip().duration-offset+1)%1
      const bone=cat.bones[name],world=bone.getWorldPosition(bone.position.clone())
      if(t>=cat.stance){delete anchors[name];continue}
      anchors[name]??=world.clone()
      drift=Math.max(drift,world.distanceTo(anchors[name]))
     }
    }
    const durations=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
    return {fps:149000/(times.at(-1)-times[0]),ms:performance.now()-start,p95:durations[Math.floor(durations.length*.95)],shells:fur.count,driftMm:drift*1000}
   })
   await page.mouse.click(851,554)
   assert.ok(await page.evaluate(()=>!!studio.c.target || studio.c.current==='StandIdle'))
   await page.waitForTimeout(500)
  }
 }
 const point=await page.evaluate(()=>{
  const {cat,camera}=studio,b=cat.bones.Chest
  const v=b.getWorldPosition(b.position.clone()).project(camera)
  return [(v.x+1)*innerWidth/2,(1-v.y)*innerHeight/2]
 })
 await page.mouse.click(...point)
 await page.waitForTimeout(220)
 result.meow=await page.evaluate(()=>studio.c.current)
 assert.equal(result.meow,'Meow')
 await page.waitForTimeout(1550)
 await page.mouse.move(...point);await page.mouse.down()
 for(let i=0;i<42;i++){await page.mouse.move(point[0]+Math.sin(i*.32)*50,point[1]+Math.cos(i*.32)*15);await page.waitForTimeout(32)}
 result.pet=await page.evaluate(()=>({clip:studio.c.current,affection:studio.c.affection,hearts:document.querySelectorAll('.heart').length}))
 assert.equal(result.pet.clip,'PetRoll');assert.ok(result.pet.hearts>0)
 await page.mouse.up()
 await page.locator('#lang').click()
 assert.equal(await page.locator('[data-pose="Loaf"]').innerText(),'Loaf')
 await page.locator('#reset').click()
 await page.locator('#audio').click()
 assert.equal(await page.locator('#audio').getAttribute('aria-pressed'),'false')
 const download=page.waitForEvent('download',{timeout:5000})
 await page.locator('#photo').click()
 assert.ok((await download).suggestedFilename().endsWith('.png'))
 result.errors.push(await page.evaluate(()=>studio.renderer.getContext().getError()))
 result.consoleErrors=errors
 console.log(JSON.stringify(result,null,2))
 assert.deepEqual(errors,[])
 assert.ok(result.errors.every(e=>e===0))
 assert.ok(result.walk.driftMm<.5)
}finally{
 await browser?.close()
 await server.close()
}
