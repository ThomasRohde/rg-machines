/** Trace no rays. Inventory the actual scene and nine-key exposures for
 * all frames of one or more validated exports at 24 fps and 90 degrees. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmdirSync,statSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,join,resolve} from 'node:path'
import {hash} from '../renderer/platform.ts'
import {compileScene} from '../renderer/scene.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'

const [out,...films]=process.argv.slice(2)
if(!out||!films.length)throw Error('node scripts/inspect-film-reuse.mjs result.json FILM [FILM ...]')
const exe=resolve(import.meta.dirname,'../renderer/native/target/release/examples/scene_reuse.exe')
const settings={width:3840,height:2160,rate:24,shutter:90,exposure:0,samples:1,mode:'cinematic'}
const result={schema:'rg-inventory/1',exe:hash(readFileSync(exe)),settings,items:[]}
for(const film of films){
  if(statSync(film).size>MAX_FILM)throw Error('RG Film is too large')
  const bytes=readFileSync(film)
  const {take,choices,shots,seed}=await readMovie(bytes)
  const frames=Array.from({length:Math.ceil(take.duration*settings.rate/choices.speed)},(_,i)=>i)
  const dir=mkdtempSync(join(tmpdir(),'RG Inventory '))
  const path=join(dir,'job.json'),poses=join(dir,'job.f32')
  try{
    writeFileSync(path,JSON.stringify({...compileScene(take),...choices,...settings,shots,seed,frames,
      contract:'rg-scene/1',device:'OPTIX',materials:dir}),{flag:'wx'})
    writeFileSync(poses,take.samples,{flag:'wx'})
    const counts=JSON.parse(execFileSync(exe,[path],{windowsHide:true,encoding:'utf8'}))
    assert.equal(counts.frames,frames.length)
    result.items.push({film:basename(film),source:hash(bytes),...counts})
    console.log(basename(film),counts.distinctExposures,'unique exposures of',counts.frames,
      '·',counts.uniqueMeshes,'meshes,',counts.uniqueShapes,'shapes of',counts.instances,
      '·',counts.trianglesResident-counts.trianglesGeometric,'potential shared triangles')
  }finally{
    for(const file of [path,poses])if(existsSync(file))unlinkSync(file)
    rmdirSync(dir)
  }
}
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
