// Validate the recordings through workshop APIs and test their *observed*
// actions. The mere presence of a buzzer, musical instrument or waterwheel
// in a design would tell us nothing about the sounds the fixture exercises.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openFile } from '../../src/documents/format.ts'
import { readMovie } from '../../src/documents/movie.ts'
import { checkMix } from '../../src/documents/wav.ts'
import { dest } from './harness.mjs'
import { midnightHash, scenes } from './scenes.mjs'

const read=file=>readFileSync(join(dest,file))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const recordings=JSON.parse(read('recordings.json')).scenes
assert.deepEqual(recordings.map(s=>s.id),scenes.map(s=>s.id))
const parts=JSON.parse(readFileSync(new URL('./parts.json',import.meta.url)))
assert.deepEqual(Object.keys(parts),recordings.map(r=>r.id))
const takes=new Map()
for(const meta of recordings) {
  const {file,id,duration,speed}=meta
  const bytes=read(file)
  const original=read('original/'+id+'.wav')
  assert.equal(sha(bytes),meta.recordingSha256,id)
  assert.equal(sha(original),meta.originalSha256,id)
  const film=file.endsWith('.rgfilm')?await readMovie(bytes):null
  const take=film?.take??await openFile(new Blob([bytes]))
  if(film) assert.ok(original.equals(film.mix),id+' embedded mix')
  assert.equal(duration,take.duration,id)
  assert.equal(speed,film?.choices.speed??1,id)
  assert.ok(take.hits.length>0,id+' missing actions')
  checkMix(original,duration,speed)
  assert.ok(original.subarray(44).some(b=>b!==0),id+' silent Original')
  assert.ok(read('portraits/'+id+'.webp').length>2400,id+' missing artwork')
  assert.deepEqual([...new Set(take.machine.parts.map(p=>p.kind))].sort(),[...parts[id]].sort(),id+' acoustic coverage')
  takes.set(id,take)
}

const toy=recordings.find(r=>r.id==='toy')
if(toy.provenance==='Workshop replay') assert.equal(toy.recordingSha256,midnightHash)
assert.deepEqual([toy.parts,toy.keys,toy.events.signal,toy.events.impact,toy.duration],[11,17,18,20,4.6])
const hits=(id,type)=>takes.get(id).hits.filter(h=>h.type===type)
const pair=(h,a,b)=>h.a===a&&h.b===b||h.a===b&&h.b===a
for(const pad of [0,1,2]) assert.ok(hits('drops','impact').some(h=>pair(h,'pad'+pad,'ball'+pad)))
for(const id of ['glass','steel']) {
  const roll=hits(id,'roll').filter(h=>pair(h,'ball','track'))
  assert.ok(roll.length>40&&Math.max(...roll.map(h=>h.impulse))>roll[0].impulse*3,id+' acceleration')
  assert.ok(hits(id,'impact').find(h=>pair(h,'ball','stop')).t>4,id+' stop')
}
const funnel=hits('funnel','impact')
const laps=hits('funnel','roll').filter(h=>pair(h,'ball','cone'))
assert.ok(laps.length>40&&laps.at(-1).t-laps[0].t>3)
assert.ok(funnel.find(h=>pair(h,'ball','')).t>laps.at(-1).t)
const arc=laps.slice(1).reduce((sum,{pos:[x,,z]},i)=>{
  const [a,,b]=laps[i].pos
  return sum+Math.atan2(a*z-b*x,a*x+b*z)
},0)
assert.ok(Math.abs(Math.abs(arc)/(2*Math.PI)-4)<.05,'Expected four funnel orbits')
assert.ok(hits('domino','impact').length<40&&takes.get('domino').hits.at(-1).t<1.6)
assert.ok(hits('cascade','impact').length>240)
for(const row of ['row0','row1','row2','row3']) assert.ok(hits('cascade','impact').some(h=>pair(h,row,row)))
assert.ok(hits('roller','chime').length&&hits('striker','bell').length>=2)
assert.ok(takes.get('room').duration>20&&recordings.find(r=>r.id==='room').shots>1)
for(const [id,kinds] of Object.entries({
  toy:['locomotive','jackbox','ladder'],wire:['pulley','trampoline','doorstop'],
  curtain:['trapdoor','musicbox','curtains','whistle'],spring:['spring'],
  power:['reed','motor','buzzer'],pencil:['clothespin','pencilcase'],
  music:['snare','tambourine','singingbowl','kalimba','musicbox','gong'],
  clock:['spur','bevel','geneva'],wind:['fan','shutter','whistle'],
  water:['tank','stopcock','waterwheel','cork'],turns:['loop','spiral','switchtrack'],
  wish:['cup','bellows','confetti'],breakfast:['toaster','egg','mug'],
})) {
  const events=new Set(hits(id,'signal').map(h=>takes.get(id).machine.parts.find(p=>p.id===h.a).kind))
  for(const kind of kinds) assert.ok(events.has(kind),id+' did not activate '+kind)
}
assert.equal(new Set(hits('music','signal').filter(h=>h.a==='harp').map(h=>h.note)).size,5)
assert.ok(takes.get('water').water.levels.some(s=>s.rows.some((v,i)=>i%3===1&&v>0)))
assert.ok(takes.get('power').circuit.some(s=>s.rows.some((v,i)=>i%4===1&&v!==0)))
console.log(takes.size,'recordings validated, including',toy.provenance==='Workshop replay'?'the reference Midnight take':'a fresh Midnight run')
