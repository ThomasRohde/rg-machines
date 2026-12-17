// End-to-end hardware check for every example in the workshop menu.
// Keep each recording fixed across the workers, including the audio mix.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {isDeepStrictEqual} from 'node:util'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {frameCount} from '../src/cinema/filmPlan.ts'
import {machineFrom} from '../src/documents/format.ts'
import {readMovie} from '../src/documents/movie.ts'
import {workshop} from './catalog-browser.mjs'

const [root,step='record',...only]=process.argv.slice(2)
if(!root||!['record','workers','check'].includes(step)||(only.length&&step!=='workers'))
  throw Error('node scripts/check-catalog-examples.mjs DIRECTORY [record | workers [SLUG ...] | check]')
const manifest=join(root,'menu.json')
const file=slug=>join(root,slug+'.rgfilm')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const workers=['rust','blender']
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit',windowsHide:true})
const report=(...args)=>JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8',windowsHide:true}))

async function read(bytes,design){
  const film=await readMovie(bytes)
  const {take,choices,mix}=film
  assert.deepEqual(take.machine,design)
  assert.equal(take.duration,design.duration)
  assert.equal(take.fps,240)
  assert.deepEqual(choices,{camera:'Director',speed:1,scenery:true,muted:false})
  assert.equal(mix.length,44+Math.ceil(48000*take.duration)*4)
  // Simulation wall time is diagnostic metadata outside the recording.
  delete take.computeMs
  return film
}

async function menu(){
  if(step==='record'){
    assert(!existsSync(root),'Choose a fresh recording directory')
    mkdirSync(root,{recursive:true})
  }
  return workshop('tests/catalog-export.ts',async page=>{
    await page.waitForFunction(()=>typeof window.record==='function')
    const list=await page.evaluate(()=>window.examples)
    assert(list.length&&new Set(list.map(s=>s.slug)).size===list.length)
    const result=[]
    for(const {slug,machine} of list){
      assert.match(slug,/^[a-z0-9-]+$/)
      const design=machineFrom(JSON.parse(JSON.stringify(machine)))
      const path=file(slug)
      async function record(){
        const [,download]=await Promise.all([
          page.evaluate(slug=>window.record({slug,film:true}),slug),
          page.waitForEvent('download',{timeout:240000}),
        ])
        return readFileSync(await download.path())
      }
      const bytes=step==='record'?await record():readFileSync(path)
      const film=await read(bytes,design)
      if(step==='record'){
        assert(isDeepStrictEqual(await read(await record(),design),film),slug+' repeat export')
        const mix=await page.evaluate(data=>window.remix(data),bytes.toString('base64'))
        assert.equal(mix,hash(film.mix),slug+' audio from saved poses')
        writeFileSync(path,bytes,{flag:'wx'})
      }
      const {take,shots}=film
      console.log(slug,design.name,take.hits.length,'events',shots.length,'shots')
      result.push({slug,sha256:hash(bytes),name:design.name,duration:design.duration,
        parts:design.parts.length,tracks:take.keys.length,events:take.hits.length,shots:shots.length})
    }
    return result
  })
}

if(step==='record'){
  writeFileSync(manifest,JSON.stringify(await menu(),null,2))
}else{
  const list=JSON.parse(readFileSync(manifest,'utf8'))
  if(step==='check')assert.deepEqual(list,await menu())
  for(const key of only)assert(list.some(({slug})=>slug===key),'Missing example '+key)
  const results=[]
  for(const {slug,sha256,duration} of list){
    if(only.length&&!only.includes(slug))continue
    assert.match(slug,/^[a-z0-9-]+$/)
    const input=file(slug),dir=b=>join(root,slug+'-'+b)
    assert.equal(hash(readFileSync(input)),sha256)
    if(step==='workers'){
      for(const b of workers)run('renderer/cli.ts','render',input,'--backend',b,'--preset','cinema-hd',
        '--device','optix','--width','1280','--fps','30','--samples','24','--shutter','64',
        '--mp4-only','--resume','--out',dir(b))
    }else{
      const poses=report('scripts/check-projections.mjs',input,...workers.map(dir))
      const frames=frameCount(duration,30,1)
      assert.equal(poses.frames,2*frames)
      const screenings=workers.map(b=>{
        const {backend,settings,complete}=JSON.parse(readFileSync(join(dir(b),'summary.json'),'utf8'))
        assert.deepEqual([backend,settings.width,settings.rate,settings.samples,settings.preview,
          settings.shutter,complete],[b,1280,30,24,false,64,true])
        const proof=report('scripts/verify-render.mjs',input,dir(b))
        assert.deepEqual([proof.verifiedPairs,proof.track,proof.first],[frames,'original',0])
        return proof
      })
      console.log(slug,frames,'frames per worker',poses.worstPixels,'px')
      results.push({slug,poses,screenings})
    }
  }
  if(step==='check')writeFileSync(join(root,'comparison.json'),JSON.stringify(results,null,2))
}
