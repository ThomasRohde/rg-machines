// Run from the repository root with its pinned Node. Reported times
// cover process lifetimes, excluding this fixture setup and our audit reads.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { cpus, release, totalmem } from 'node:os'
import { join } from 'node:path'
import { filmPlan } from '../../src/cinema/filmPlan.ts'
import { checkedTake } from '../../src/documents/format.ts'
import { makeFilm, readMovie } from '../../src/documents/movie.ts'
import { acousticDefaults, cacheEntry, engineVersion, readSource, studioWorker } from '../../renderer/audio.ts'
import { hash, root } from '../../renderer/platform.ts'

assert.equal(process.platform,'win32','This benchmark reads Windows process counters.')
const lab=join(root,'output','studio','lab')
const perf=join(root,'output','studio','performance')
mkdirSync(perf,{recursive:true})
const workerHash=()=>hash(readFileSync(studioWorker))
const report={
  started:new Date().toISOString(),repeats:3,
  host:{os:'Windows '+release(),arch:process.arch,cpu:cpus()[0].model,logicalProcessors:cpus().length,
    ramGiB:+(totalmem()/2**30).toFixed(2),node:process.version},
  engineVersion,workerSha256:workerHash(),settings:acousticDefaults,cases:[],
}
const recordings=JSON.parse(readFileSync(join(lab,'recordings.json'))).scenes
const work=mkdtempSync(join(perf,'run-'))
process.env.RG_STUDIO_CACHE=join(work,'cache')
const staged=new Set()
function stage(name,data) {
  const path=join(work,name)
  if(staged.delete(path)) unlinkSync(path)
  writeFileSync(path,data,{flag:'wx'})
  staged.add(path)
  return path
}

// Maximum output duration is different from maximum activity. Retain the
// source hits and motion, then repeat its final pose. No additional events.
async function heldRoom(input) {
  const {take,choices}=await readMovie(input)
  assert.equal(take.duration,27)
  assert.equal(take.fps,240)
  assert.ok(!take.water&&!take.circuit)
  const duration=60,stride=7*take.keys.length
  const samples=new Float32Array((duration*take.fps+1)*stride)
  samples.set(take.samples)
  const finalPose=take.samples.subarray(-stride)
  for(let i=take.samples.length;i<samples.length;i+=stride) samples.set(finalPose,i)
  const extended=checkedTake({...take,duration,machine:{...take.machine,duration}},samples)
  const edit=filmPlan(extended,{...choices,speed:.25,muted:true})
  const bytes=new Uint8Array(await (await makeFilm(extended,edit)).arrayBuffer())
  const reopened=await readMovie(bytes)
  assert.deepEqual(reopened.take.samples,samples)
  assert.deepEqual(reopened.take.hits,take.hits)
  assert.equal(reopened.take.duration/reopened.choices.speed,240)
  return bytes
}

async function measure(id) {
  const stress=id==='held-room'
  const source=recordings.find(r=>r.id===(stress?'room':id))
  let path=join(lab,source.file), input=readFileSync(path)
  assert.equal(hash(input),source.recordingSha256,source.file+' was changed')
  if(stress) {
    input=await heldRoom(input)
    path=stage('held-room.rgfilm',input)
  }
  const {movie}=await readSource(input,true)
  const {take,choices}=movie
  const {score,key,samples}=cacheEntry(movie,'studio',acousticDefaults)
  stage('score.json',score)
  stage('poses.f32',take.samples)
  const task={work,node:process.execPath,worker:studioWorker,source:path,
    cacheKey:key,frames:samples,repeats:report.repeats}
  const text=execFileSync(process.env.RG_PYTHON||'python',[join(import.meta.dirname,'benchmark.py')],{
    cwd:root,windowsHide:true,encoding:'utf8',input:JSON.stringify(task),
  })
  const {python,psutil,...result}=JSON.parse(text)
  Object.assign(report.host,{python,psutil})
  assert.equal(workerHash(),report.workerSha256,'Worker changed during the benchmark.')
  const name=take.machine.name+(stress?' (synthetic hold at 27 s)':'')
  const row={id,name,source:source.file,synthetic:stress,inputSha256:hash(input),
    duration:take.duration,speed:choices.speed,outputSeconds:take.duration/choices.speed,
    frames:samples,poseHz:take.fps,parts:take.machine.parts.length,keys:take.keys.length,
    hits:take.hits.length,cacheKey:key,...result}
  console.log(id,row.outputSeconds+'s','worker',row.worker.wallMs+'ms',
    'CLI cold',row.cold.wallMs+'ms','warm',row.warm.wallMs+'ms','worker peak',row.worker.peakMiB+'MiB')
  report.cases.push(row)
}

try {
  for(const id of ['drops','toy','cascade','curtain','room','held-room']) await measure(id)
  report.cacheBytes=report.cases.reduce((n,r)=>n+r.cacheBytes,0)
  const tmp=stage('results.json',JSON.stringify(report,null,2)+'\n')
  renameSync(tmp,join(perf,'bench.json'))
  staged.delete(tmp)
  console.log(join(perf,'bench.json'))
} finally {
  for(const path of staged) unlinkSync(path)
  rmdirSync(work)
}
