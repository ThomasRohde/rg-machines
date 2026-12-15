import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { dest, root, harness } from './harness.mjs'
import { scenes, source, midnightHash } from './scenes.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const toyPath=process.env.RG_MIDNIGHT??join(homedir(),'Downloads','Midnight in the Toy Shop.rgtake')
const local=join(dest,'recordings','toy.rgtake')
const index=join(dest,'recordings.json')
const ids=process.argv.slice(2).filter(s=>s!=='--workshop-toy')
for(const id of ids) if(!scenes.some(s=>s.id===id)) throw Error('Unknown recording '+id)
const previous=ids.length?JSON.parse(readFileSync(index,'utf8')):null
const files={...source}
if((!ids.length||ids.includes('toy'))&&!process.argv.includes('--workshop-toy')) {
  if(existsSync(toyPath)) files.toy=toyPath
  else if(existsSync(local)) files.toy=local
  else throw Error('Set RG_MIDNIGHT to the reference take or pass --workshop-toy to record a fresh run of the same design.')
}
const list=[]
for(const dir of ['recordings','original']) mkdirSync(join(dest,dir),{recursive:true})
await harness('workshop.ts','capture',async (page,version)=>{
  if(previous&&previous.browser!==version) throw Error('The browser version changed. Regenerate the complete set.')
  for (const scene of scenes) {
    const id=scene.id
    if(ids.length&&!ids.includes(id)) {
      const row=previous.scenes.find(s=>s.id===id)
      if(!row) throw Error('Missing fixture '+id+'. Regenerate the complete set.')
      list.push(row)
      continue
    }
    const name=files[id]
    const path=name&&(id==='toy'?name:join(root,name))
    const input=path&&readFileSync(path)
    if(id==='toy'&&input&&sha(input)!==midnightHash) throw Error('Unexpected Midnight recording. Check RG_MIDNIGHT.')
    const movie=name?.endsWith('.rgfilm')??false
    const {source,wav,meta}=await page.evaluate(opts=>window.capture(opts),{id,movie,input:input?.toString('base64')})
    const original=Buffer.from(wav,'base64')
    const recording=source?Buffer.from(source,'base64'):input
    const file='recordings/'+id+(movie?'.rgfilm':'.rgtake')
    if(path!==join(dest,file)) writeFileSync(join(dest,file),recording)
    writeFileSync(join(dest,'original',id+'.wav'),original)
    const provenance=movie?'Embedded':source?'Workshop run':'Workshop replay'
    list.push({id,file,provenance,recordingSha256:sha(recording),originalSha256:sha(original),...meta})
    const {duration,signals,events}=meta
    console.log(id,duration+'s',events,signals.join(','))
  }
  writeFileSync(index,JSON.stringify({browser:version,scenes:list},null,2)+'\n')
})
