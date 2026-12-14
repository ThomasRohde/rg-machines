/** Validate completed benchmark batches without rerendering. Use the same
 * exported bytes, frame set and motion settings for every member of a group. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join,resolve,dirname} from 'node:path'
import {createReadStream,readFileSync,statSync,mkdirSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'
import {frameCount} from '../src/cinema/filmPlan.ts'
import {frameName} from '../renderer/arguments.ts'
import {hash} from '../renderer/platform.ts'
import {writeJson} from '../renderer/job.ts'

const [input,report,...groups]=process.argv.slice(2)
if(!groups.length)throw Error('node scripts/audit-render-study.mjs FILM REVIEW.json BATCH [...]')
assert(statSync(input).size<=MAX_FILM)
const data=readFileSync(input)
const movie=await readMovie(data)
const digest=hash(data)
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const check=(script,...args)=>JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,script),
  resolve(input),...args],{windowsHide:true,encoding:'utf8',maxBuffer:8*2**20}))
async function fileHash(file){
  const h=createHash('sha256')
  for await (const chunk of createReadStream(file)) h.update(chunk)
  return h.digest('hex')
}
const records=[],directories=[],previous=new Map()
let common
for(const batch of groups) {
  const overview=read(join(batch,'results.json'))
  assert(overview.schema==='rg-benchmark/1'&&overview.complete&&overview.source===digest)
  assert.equal(overview.plan.length,overview.runs.length)
  for(const [k,run] of overview.runs.entries()){
    const {dir,engine,summary,spec,round}=run
    assert.match(dir,/^(blender|rust|rust-production)-[0-9]{2}$/)
    assert.equal(dir,engine+'-'+String(round).padStart(2,'0'))
    assert.deepEqual(overview.plan[k],{engine,round,dir,settings:spec.settings})
    const root=resolve(batch,dir)
    assert(!directories.includes(root)&&!existsSync(join(root,'.rg-render.lock')))
    directories.push(root)
    const actual=read(join(root,'job.json'))
    assert.equal(hash(JSON.stringify(actual.spec)),actual.id)
    assert.deepEqual(actual.spec,spec)
    assert.equal(actual.id,summary.id)
    assert.deepEqual(read(join(root,'summary.json')),summary)
    assert.equal(spec.input,digest)
    assert.equal(spec.contract,'rg-scene/1')
    assert.equal(spec.backend,engine==='blender'?'blender':'rust')
    const info=spec.backend==='rust'?spec.native:spec.blender
    assert(info && typeof info.name==='string' && info.name===summary.device)
    assert.equal(info.device,'OPTIX')
    const {width,height,rate,exposure,shutter,mode,diagnostic}=spec.settings
    if(spec.backend==='rust'){
      assert.equal(mode,engine==='rust-production'?'production':'cinematic')
      assert.equal(diagnostic,'beauty')
      assert.equal(summary.stats.readyEvent.build,info.shader)
    }
    const n=frameCount(movie.take.duration,rate,movie.choices.speed)
    const {stats}=summary, frames=overview.frames
    assert.equal(summary.total,n)
    assert.equal(summary.complete,n===frames.length)
    assert.equal(stats.completed,frames.length)
    assert.equal(summary.verified,frames.length)
    assert.deepEqual(stats.order.toSorted((a,b)=>a-b),frames)
    assert.deepEqual(stats.order,run.times.map(t=>t.index))
    const shared={input:spec.input,assets:spec.assets,width,height,rate,exposure,shutter,
      frames,order:stats.order,device:info.name}
    common??=shared
    assert.deepEqual(shared,common)
    const files=[]
    if(summary.complete) {
      // Existing checker rehashes every source pair, checks all presentation
      // timestamps, soundtrack sync and both codecs against source images.
      const delivery=check('verify-render.mjs',root)
      assert.equal(delivery.verifiedPairs,n)
      for(const film of delivery.films){
        assert(['master.mov','film.mp4'].includes(film.name))
        files.push({...film,sha256:await fileHash(join(root,film.name))})
      }
    }
    const pairs=[]
    for(const frame of frames){
      const stem=frameName(frame)
      const r=read(join(root,'receipts',stem+'.json'))
      assert.equal(r.id,actual.id)
      assert.equal(r.index,frame)
      assert.equal(r.seconds,run.times.find(t=>t.index===frame).seconds)
      if(!summary.complete) for(const [folder,ext] of [['frames','png'],['linear','exr']]){
        const source=join(root,folder,stem+'.'+ext)
        assert(statSync(source).size===r[ext].bytes&&r[ext].bytes<=256*2**20)
        assert.equal(await fileHash(source),r[ext].sha256)
      }
      pairs.push({index:frame,exr:r.exr.sha256,png:r.png.sha256})
    }
    const first=previous.get(actual.id)
    const changes=ext=>pairs.filter((p,i)=>p[ext]!==first[i][ext]).map(p=>p.index)
    const differingFromFirst=first?{png:changes('png'),exr:changes('exr')}:null
    if(!first)previous.set(actual.id,pairs)
    records.push({batch,engine,round,id:actual.id,files,verified:pairs.length,differingFromFirst,pairs})
    console.log(dir,pairs.length,'pairs verified,',files.length,'film files',differingFromFirst??'')
  }
}
const projections=check('check-projections.mjs',...directories)
assert.equal(projections.frames,common.frames.length*records.length)
console.log(projections)
mkdirSync(dirname(resolve(report)),{recursive:true})
writeJson(report,{schema:'rg-study-review/1',...common,projections,records})
