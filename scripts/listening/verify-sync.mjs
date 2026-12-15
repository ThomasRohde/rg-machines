// Independent of the worker clock, gain envelope and rendered video. Look
// back into the real checked recordings, then inspect the delivered PCM.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { readMovie } from '../../src/documents/movie.ts'
import { openFile } from '../../src/documents/format.ts'
import { acousticDefaults, assertWave, readSource, soundtrack } from '../../renderer/audio.ts'
import { dest } from './harness.mjs'
import { sha } from './meter.mjs'

const read=file=>readFileSync(join(dest,file))
const {clips,workerSha256}=JSON.parse(read('measurements.json'))
const rows=[]
for(const {id,file,recordingSha256,tracks} of clips){
  const bytes=read(file)
  assert.equal(sha(bytes),recordingSha256)
  const film=file.endsWith('.rgfilm')?await readMovie(bytes):null
  const take=film?.take??await openFile(new Blob([bytes]))
  const speed=film?.choices.speed??1
  const frames=Math.ceil(take.duration*48000/speed)
  for(const t of tracks){
    const wav=read(t.file)
    assert.equal(sha(wav),t.sha256)
    assertWave(wav,frames,t.bits)
    if(t.bits===16&&film)assert.ok(wav.equals(film.mix))
  }
  // Restrict transient detection to discrete actions. Flow, rolling, rotor
  // motion and milestones do not imply a new attack at every observation.
  const signals={toy:['engine','cascade'],clock:['index'],music:['drum','harp','box','gong']}
  const impacts=['drops','glass','steel','funnel','spring']
  const actions=take.hits.filter(h=>['bell','chime'].includes(h.type)
    ||(h.type==='signal'&&signals[id]?.includes(h.a))||(h.type==='impact'&&impacts.includes(id)))
  if(!actions.length)continue
  const wav=read('studio/'+id+'.wav')
  const peak=i=>Math.max(Math.abs(wav.readIntLE(44+6*i,3)),Math.abs(wav.readIntLE(47+6*i,3)))
  for(const h of actions){
    const sample=Math.round(h.t*48000/speed)
    const pre=Array.from({length:Math.min(144,sample)},(_,i)=>peak(sample-i-1))
    const post=Array.from({length:Math.min(240,frames-sample)},(_,i)=>peak(sample+i))
    const floor=Math.max(...pre,1),high=Math.max(...post,1)
    // Peak-rise threshold in 5 ms after vs 3 ms before. This estimates
    // audible attack, not the first nonzero sample in an overlapping mix.
    const delta=post.findIndex(v=>v>Math.max(floor*1.25,high*.12))
    rows.push({id,event:h.type,a:h.a,b:h.b,t:h.t,speed,sample,
      riseDb:+(20*Math.log10(high/floor)).toFixed(2),thresholdOffsetSamples:delta<0?null:delta})
  }
}
const clear=rows.filter(x=>x.thresholdOffsetSamples!==null)
const masked=rows.filter(x=>x.thresholdOffsetSamples===null)
const ms=Math.max(...clear.map(x=>x.thresholdOffsetSamples))/48
const count=id=>clear.filter(x=>x.id===id).length
const toy=clear.filter(x=>x.id==='toy')
assert.equal(count('toy'),13,'All seven engine turns and six ladder releases should rise above the bed')
assert.ok(toy.every(x=>x.thresholdOffsetSamples<48),'Midnight attack more than 1 ms late')
assert.equal(count('drops'),4)
assert.equal(count('striker'),3)
assert.equal(count('clock'),4)
assert.equal(count('room'),1)
assert.equal(count('breakfast-bell'),1)
assert.ok(rows.length>=50&&clear.length>=rows.length*.95&&ms<5,'Too many masked or displaced attacks')
// A soft re-strike may be masked by a louder ringing predecessor. Repeat
// without the single excitation, retaining the take, event indices and
// camera. Remove the programme gain difference using the preceding 20 ms.
// This is an analysis control only. Never edit recordings or deliver it.
async function isolate(row){
  const scene=clips.find(c=>c.id===row.id)
  const {movie}=await readSource(read(scene.file),true)
  const hit=movie.take.hits.find(h=>h.t===row.t&&h.a===row.a&&h.b===row.b&&h.type===row.event)
  assert.ok(hit)
  hit.impulse=0
  const settings={...acousticDefaults,ambience:0}
  const signal=new AbortController().signal
  // Use two freshly validated copies to avoid modifying either in place.
  const source=(await readSource(read(scene.file),true)).movie
  const full=(await soundtrack(source,'studio',settings,signal)).wav
  const control=(await soundtrack(movie,'studio',settings,signal)).wav
  const a=i=>full.readIntLE(44+6*i,3), b=i=>control.readIntLE(44+6*i,3)
  const n=row.sample
  let ab=0,bb=0
  for(let i=n-960;i<n;i++){ab+=a(i)*b(i);bb+=b(i)**2}
  const ratio=bb?ab/bb:1
  const delta=i=>Math.abs(a(i)-ratio*b(i))
  const before=Math.max(1,...Array.from({length:960},(_,i)=>delta(n-1-i)))
  const after=Array.from({length:480},(_,i)=>delta(n+i))
  const first=after.findIndex(x=>x>Math.max(32,8*before))
  assert.ok(first>=0&&first<48,'Could not isolate masked attack within 1 ms')
  return {firstDifferenceSamples:first,peakAboveResidualDb:+(20*Math.log10(Math.max(...after)/before)).toFixed(2)}
}
process.env.RG_STUDIO_CACHE=join(dest,'checks','cache')
for(const row of masked)row.control=await isolate(row)
const summary={workerSha256,checkedPairs:clips.length,
  investigatedScenes:new Set(rows.map(r=>r.id)).size,attacks:rows.length,detected:clear.length,
  maxThresholdOffsetMs:+ms.toFixed(4),masked}
mkdirSync(join(dest,'checks'),{recursive:true})
writeFileSync(join(dest,'checks','sync.json'),JSON.stringify({summary,rows},null,2)+'\n')
console.log(JSON.stringify(summary,null,2))
