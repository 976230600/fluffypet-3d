// Build the same Vite entry in memory and embed all GLBs for file:// review.
import { build } from 'vite'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const archive = resolve('../output/pet-3d-studio/Mochi')
const models = {}
for (const file of await readdir('public/models')) {
  if (file.endsWith('.glb')) models[file.slice(0,-4)] = (await readFile('public/models/'+file)).toString('base64')
}
const result = await build({ configFile:false, base:'./', build:{ write:false, target:'es2022', modulePreload:false } })
const assets=result.output
const script=assets.find(f=>f.type==='chunk' && f.isEntry)
if (script.imports.length || script.dynamicImports.length) throw Error('Unexpected external JS')
const css=assets.find(f=>f.fileName.endsWith('.css')).source
const icon=(await readFile('public/paw.svg')).toString('base64')
const preload = `
const models=${JSON.stringify(models)};
const originalFetch=globalThis.fetch.bind(globalThis)
globalThis.fetch=(input,options)=>{
  const url=input.url || String(input)
  const name=url.split('/').at(-1).split('.')[0]
  if(Object.hasOwn(models,name) && url.endsWith('.glb')){
    const bytes=Uint8Array.from(atob(models[name]),c=>c.charCodeAt(0))
    return Promise.resolve(new Response(bytes,{headers:{'Content-Type':'model/gltf-binary','Content-Length':String(bytes.length)}}))
  }
  return originalFetch(input,options)
}
`
const html=assets.find(f=>f.fileName==='index.html').source
  .replace(/<link rel="preload"[^>]*>/g,'')
  .replaceAll('./paw.svg','data:image/svg+xml;base64,'+icon)
  .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+css+'</style>')
  .replace(/<script type="module"[^>]*><\/script>/,()=>'<script type="module">'+preload+'\n'+script.code.replaceAll('</script','<\\/script')+'</script>')
if(html.includes('./assets/')) throw Error('Unexpected external asset')
await writeFile(resolve(archive,'Dango.html'),html)
