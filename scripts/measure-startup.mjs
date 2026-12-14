/** Fresh shader-cache pairs. Leaf workers inherit private paths. Never erase
 * the user's caches and never use repeat data for re-encoding or resume. */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,readdirSync,statSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'
import {benchmark,plan,verifyUncontended} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {capture,ffmpeg,hash} from '../renderer/platform.ts'
import {estimate,spaceCheck,writeJson} from '../renderer/job.ts'

import {awaitIdle} from './renderer-idle.ts'

const [input,path,action,idle,...other]=process.argv.slice(2)
if(!input||!path||other.length||action&&action!=='--run'||idle&&idle!=='--idle')
  throw Error('node scripts/measure-startup.mjs "Breakfast Bell.rgfilm" FRESH_DIRECTORY [--run [--idle]]')
const destination=resolve(path)
if(existsSync(destination))throw Error('Choose a new startup experiment directory.')
const root=dirname(destination)
const source='591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19'
const stat=statSync(input)
if(!stat.isFile()||stat.size>MAX_FILM)throw Error('Movie too large')
const bytes=readFileSync(input)
if(hash(bytes)!==source)throw Error('Unexpected input')
await readMovie(bytes)
const engines=['rust','blender','rust-production']
const tests=[]
for(const state of ['empty','populated']){
  for(const engine of state==='empty'?engines:[...engines].reverse()){
    const out=join(destination,state+'-'+engine)
    const args=[input,'--expect-sha256',source,'--backends',engine,'--device','optix',
        '--preset','cinema-hd','--frames','14,56','--out',out]
    tests.push({state,engine,out,args})
  }
}
const reserve=tests.reduce((sum,t)=>sum+estimate(plan(t.args).jobs[0].args,2,120,false),0)+3*1024**3
spaceCheck(root,reserve)
console.log('Process pairs, each renders F14 and F56 with a fresh worker and job')
for(const t of tests)console.log(t.state,t.engine,t.out)
if(!action)process.exit(0)

function inventory(dir){
  let bytes=0,files=0
  for(const e of readdirSync(dir,{withFileTypes:true})){
    if(e.isSymbolicLink())throw Error('Unexpected link in experiment cache')
    const p=join(dir,e.name)
    if(e.isDirectory()){
      const inner=inventory(p)
      bytes+=inner.bytes
      files+=inner.files
    }else if(e.isFile()){
      bytes+=statSync(p).size
      files++
    }
  }
  return {bytes,files}
}
const read=p=>JSON.parse(readFileSync(p,'utf8'))
function fingerprints(job,frame){
  const n=String(frame).padStart(6,'0')
  const receipt=read(join(job,'receipts',n+'.json'))
  const check=(name,ext)=>assert.equal(hash(readFileSync(join(job,name,n+'.'+ext))),receipt[ext].sha256)
  check('frames','png')
  check('linear','exr')
  const pixels=capture(ffmpeg,['-hide_banner','-v','error','-i',join(job,'linear',n+'.exr'),
    '-pix_fmt','gbrpf32le','-f','rawvideo','-'],32*1024**2)
  assert.equal(pixels.length,1920*1080*12)
  return {frame,png:receipt.png.sha256,linear:hash(pixels)}
}
const controller=new AbortController()
const cancel=()=>controller.abort(Error('Cancelled shader-cache study'))
process.on('SIGINT',cancel)
process.on('SIGTERM',cancel)
verifyUncontended()
mkdirSync(destination)
const doc={schema:'rg-startup/1',source,completed:false,reserve,rows:[]}
const result=join(destination,'startup.json')
writeJson(result,doc)
// Scope these changes to this standalone Node process and its own children.
process.env.CUDA_CACHE_DISABLE='0'
delete process.env.OPTIX_CACHE_MAXSIZE
for(const {engine,state,out,args} of tests){
  const optix=join(destination,engine,'optix')
  const cuda=join(destination,engine,'cuda')
  const measure=()=>({optix:inventory(optix),cuda:inventory(cuda)})
  if(state==='empty'){
    mkdirSync(join(destination,engine))
    mkdirSync(optix)
    mkdirSync(cuda)
  }
  process.env.OPTIX_CACHE_PATH=optix
  process.env.CUDA_CACHE_PATH=cuda
  const before=measure()
  if(state==='empty')assert.equal(before.optix.files+before.cuda.files,0)
  await benchmark(args,controller.signal,execute,idle?signal=>awaitIdle(root,signal):undefined)
  const after=measure()
  const b=read(join(out,'results.json'))
  const [r]=b.runs, s=r.summary
  assert(b.complete&&s.verified===2&&s.stats.completed===2)
  const images=b.frames.map(i=>fingerprints(join(out,r.dir),i))
  const row={engine,state,before,after,images,commit:b.hardware.git,job:s.id,settings:s.settings,
    clock:r.startUtc,probe:s.probeSeconds,workerReady:s.stats.readySeconds,first:s.firstFrameSeconds,
    second:r.times[1].seconds,delivery:r.deliverySeconds,telemetry:s.stats.telemetry}
  if(state==='populated'){
    const a=doc.rows.find(v=>v.engine===engine)
    assert.equal(a.job,row.job)
    assert.deepEqual(a.after,before)
    row.sameDisplay=a.images.every((v,i)=>images[i].png===v.png)
    row.sameLinear=a.images.every((v,i)=>images[i].linear===v.linear)
    row.cacheObserved=before.optix.bytes>0
  }
  doc.rows.push(row)
  writeJson(result,doc)
  console.log(state,engine,'OptiX cache',before.optix.bytes,'to',after.optix.bytes,
      'bytes. First verified pair',s.firstFrameSeconds.toFixed(3),'s')
}
doc.completed=true
writeJson(result,doc)
console.log('Startup study',result)
