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

const [input,path,range,stage='both',scope,width,...rest]=process.argv.slice(2)
const footprint=scope==='--footprint'
if(!range||!['both','cpu','gpu'].includes(stage)||rest.length||
   (scope!==undefined&&(!footprint||width===undefined)))
  throw Error('node scripts/match-visibility.mjs FILM FRESH_DIRECTORY FRAMES [cpu|gpu|both] [--footprint WIDTH]')
if(statSync(input).size>MAX_FILM)throw Error('Oversize movie')
const bytes=readFileSync(input)
const movie=await readMovie(bytes)
const {take,shots,choices,seed}=movie
const output=resolve(path)
const options=diagnostic=>parse(['render',input,'--backend','rust','--width',width??'960','--frames',range,
  '--samples',footprint?'4':'1','--shutter','90','--diagnostic',diagnostic,
  ...(footprint?['--experiment','footprint-queue']:[]),'--out',join(output,'gpu-'+diagnostic)])
// A cap of four with no possible adaptive stop makes the variance
// diagnostic exactly 1/4, 2/4, 3/4 or 4/4 at every output pixel.
const keys=footprint?['variance']:['early','visibility','late']
const cfg=options(footprint?'variance':'visibility')
const {frames}=sequence(cfg,movie)
const {settings}=cfg
const manifest={source:hash(bytes),rate:settings.rate,shutter:settings.shutter,frames,keys,
  ...footprint?{schema:'rg-footprint/1',width:settings.width,height:settings.height}:{}}
const mask=(i)=>join(output,'cpu-variance',String(i).padStart(6,'0')+'.png')

if(stage!=='gpu'){
  mkdirSync(output,{recursive:false})
  const cpu=resolve(import.meta.dirname,'../renderer/native/target/release/examples/geometry.exe')
  const job=join(output,'job.json')
  writeFileSync(join(output,'control.json'),JSON.stringify(manifest,null,2))
  writeFileSync(job,JSON.stringify({...compileScene(take),...choices,...settings,shots,seed,frames,
    contract:'rg-scene/1',device:'OPTIX',materials:output}))
  writeFileSync(join(output,'job.f32'),take.samples)
  for(const name of keys) {
    execFileSync(cpu,[job,join(output,'cpu-'+name),footprint?'--footprint':'--'+name,...frames.map(String)],{windowsHide:true})
    console.log('Rasterized',footprint?'five-ray footprints':name,frames.length,'frames')
  }
  if(footprint){
    const inputs={schema:'rg-footprint-masks/1',source:manifest.source,
      binary:hash(readFileSync(cpu)),scene:hash(readFileSync(job)),poses:hash(readFileSync(join(output,'job.f32'))),
      masks:frames.map(index=>({index,sha256:hash(readFileSync(mask(index)))}))}
    writeFileSync(join(output,'masks.json'),JSON.stringify(inputs,null,2),{flag:'wx'})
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
  execFileSync('python',['-m',footprint?'scripts.render_analysis.coverage':'scripts.render_analysis.visibility',output],{windowsHide:true,stdio:'inherit'})
}
