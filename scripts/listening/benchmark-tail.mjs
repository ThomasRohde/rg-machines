// Diagnostic for unexpectedly slow room and master processing after a stop.
// The fixture builder holds actual workshop poses. It never simulates motion.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkedTake, takeFile } from '../../src/documents/format.ts'
import { acousticDefaults, assertWave, cacheEntry, readSource, studioWorker } from '../../renderer/audio.ts'
import { hash, root, run } from '../../renderer/platform.ts'

const perf=join(root,'output','studio','performance')
const source=join(root,'output','studio','lab','recordings','drops.rgtake')
const {movie:{take:base}}=await readSource(readFileSync(source),true)
const report={workerSha256:hash(readFileSync(studioWorker)),cases:[]}
mkdirSync(perf,{recursive:true})
const work=mkdtempSync(join(perf,'probe-'))
process.env.RG_STUDIO_CACHE=join(work,'cache')
const stage=name=>join(work,name)
const duration=20

async function probe(strikes,room) {
  const stride=base.keys.length*7
  const original=strikes?base.samples:base.samples.subarray(0,stride)
  const samples=new Float32Array((base.fps*duration+1)*stride)
  samples.set(original)
  for(let i=original.length;i<samples.length;i+=stride) samples.set(original.subarray(-stride),i)
  const take=checkedTake({...base,duration,machine:{...base.machine,duration},hits:strikes?base.hits:[]},samples)
  const {movie}=await readSource(new Uint8Array(await (await takeFile(take)).arrayBuffer()),true)
  const {score}=cacheEntry(movie,'studio',{...acousticDefaults,room})
  writeFileSync(stage('score.json'),score)
  writeFileSync(stage('poses.f32'),samples)
  const stats={strikes,room,duration}
  const phases=['init','impact','rolling','mechanism','special','diffuse','master']
  const boundaries=[.06,.19,.37,.48,.69,.84,1]
  let previous=performance.now()
  await run(studioWorker,[work],new AbortController().signal,line=>{
    if(!line.startsWith('PROGRESS ')) return
    const now=performance.now()
    assert.equal(+line.split(' ')[1],boundaries.shift(),'Worker progress stages changed')
    stats[phases.shift()]=+(now-previous).toFixed(2)
    previous=now
  })
  assert.equal(phases.length,0)
  const wav=readFileSync(stage('track.wav'))
  assertWave(wav,duration*48000,24)
  stats.sha256=hash(wav)
  unlinkSync(stage('track.wav'))
  report.cases.push(stats)
  console.log(strikes?'drops':'idle','room',room,'diffuse',stats.diffuse,'ms, master',stats.master,'ms')
}

try {
  assert.equal(base.hits.length,4)
  for(const room of [65,0]) for(const strikes of [false,true]) await probe(strikes,room)
  assert.equal(report.cases[0].sha256,report.cases[2].sha256,'Idle room added energy')
  assert.equal(hash(readFileSync(studioWorker)),report.workerSha256,'Worker changed during probe')
  writeFileSync(stage('results.json'),JSON.stringify(report,null,2)+'\n')
  renameSync(stage('results.json'),join(perf,'tail.json'))
} finally {
  for(const name of ['score.json','poses.f32','track.wav','results.json']) {
    if(existsSync(stage(name))) unlinkSync(stage(name))
  }
  rmdirSync(work)
}
