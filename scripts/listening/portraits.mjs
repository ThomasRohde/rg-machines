import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { harness, dest } from './harness.mjs'
import { scenes } from './scenes.mjs'

const recordings=JSON.parse(readFileSync(join(dest,'recordings.json'))).scenes
const ids=process.argv.slice(2)
mkdirSync(join(dest,'portraits'),{recursive:true})
await harness('portrait.ts','portrait',async page=>{
  for(const recording of recordings.toSorted((a,b)=>a.space.localeCompare(b.space))) {
    const {id,file}=recording
    if(ids.length&&!ids.includes(id)) continue
    const {frame,view}=scenes.find(s=>s.id===id)
    const input=readFileSync(join(dest,file)).toString('base64')
    const data=await page.evaluate(opts=>window.portrait(opts),{input,frame,view,movie:file.endsWith('.rgfilm')})
    const bytes=Buffer.from(data,'base64')
    if(bytes.length<2400) throw Error('Empty image for '+id)
    writeFileSync(join(dest,'portraits',id+'.webp'),bytes)
    console.log(id,frame+' s',bytes.length)
  }
})
