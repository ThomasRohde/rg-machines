/** A separate CPU rasterizer and the real SRT motion hierarchy must agree
 * at three absolute times inside a shutter. The CPU stage needs no GPU. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,statSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parse,sequence} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {hash} from '../renderer/platform.ts'
import {compileScene} from '../renderer/scene.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'

const [input,path,range,stage='both']=process.argv.slice(2)
if(!range||!['both','cpu','gpu'].includes(stage))
  throw Error('node scripts/match-visibility.mjs FILM FRESH_DIRECTORY FRAMES [cpu|gpu|both]')
if(statSync(input).size>MAX_FILM)throw Error('Oversize movie')
const bytes=readFileSync(input)
const movie=await readMovie(bytes)
const {take,shots,choices,seed}=movie
const output=resolve(path)
const options=diagnostic=>parse(['render',input,'--backend','rust','--width','960','--frames',range,
  '--samples','1','--shutter','90','--diagnostic',diagnostic,'--out',join(output,'gpu-'+diagnostic)])
const {frames}=sequence(options('visibility'),movie)
const settings=options('visibility').settings
const keys=['early','visibility','late']
const manifest={source:hash(bytes),rate:settings.rate,shutter:settings.shutter,frames,keys}

if(stage!=='gpu'){
  mkdirSync(output,{recursive:false})
  const cpu=resolve(import.meta.dirname,'../renderer/native/target/release/examples/geometry.exe')
  const job=join(output,'job.json')
  writeFileSync(join(output,'control.json'),JSON.stringify(manifest,null,2))
  writeFileSync(job,JSON.stringify({...compileScene(take),...choices,...settings,shots,seed,frames,
    contract:'rg-scene/1',device:'OPTIX',materials:output}))
  writeFileSync(join(output,'job.f32'),take.samples)
  for(const name of keys) {
    execFileSync(cpu,[job,join(output,'cpu-'+name),'--'+name,...frames.map(String)],{windowsHide:true})
    console.log('Rasterized',name,frames.length,'frames')
  }
}
if(stage!=='cpu'){
  assert.deepEqual(JSON.parse(readFileSync(join(output,'control.json'),'utf8')),manifest)
  const controller=new AbortController()
  process.on('SIGINT',()=>controller.abort(Error('Cancelled visibility test')))
  process.on('SIGTERM',()=>controller.abort(Error('Cancelled visibility test')))
  for(const name of keys){
    verifyUncontended()
    const args=options(name)
    // Only the GPU half of a known diagnostic can resume. Normal job identity
    // and both frame hashes must still pass before the comparison is scored.
    args.resume=stage==='gpu'&&existsSync(join(args.out,'job.json'))
    const result=await execute(args,controller.signal)
    assert.equal(result.verified,frames.length)
  }
  execFileSync('python',['-m','scripts.render_analysis.visibility',output],{windowsHide:true,stdio:'inherit'})
}
