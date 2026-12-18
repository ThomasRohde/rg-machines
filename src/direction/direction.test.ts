import { readFileSync } from 'node:fs'
import { describe,expect,it } from 'vitest'
import { filmPlan, poseAt } from '../cinema/filmPlan'
import { directedScore, sampleVoice } from '../cinema/score'
import { playbackCues } from '../cinema/sound'
import { openFile } from '../documents/format'
import { makeFilm, readMovie } from '../documents/movie'
import { unzip, zip, utf8, sha256 } from '../documents/archive'
import { fromAutomatic, compile } from './compiler'
import { defaults, type Direction } from './types'
import { changeSpeed } from './retime'
import { editDirection, alternatives, regenerate } from './edit'
import { checkTiming, filmAt, makeTiming, occurrences, speedAt, takeAt } from './time'
import { projectFile, readProject } from './project'
import { analyzeTake } from './analysis'
import { timelineCues } from '../ui/studio/cues'

async function recording() {
  const take=await openFile(new Blob([readFileSync('review/table.rgtake')]))
  if(!('samples' in take))throw Error('Missing recording')
  const plan=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
  const d=fromAutomatic('table','The handoff','Cinematic',defaults,{
    timing:makeTiming(take.duration),shots:plan.shots,actions:analyzeTake(take),findings:[],
  })
  return {take,d}
}
const bytes=async(blob:Blob)=>new Uint8Array(await blob.arrayBuffer())
describe('Recording and film time',()=>{
  it('eases rates inside the intended window and inverts every sample including exact endpoints',()=>{
    const timing=makeTiming(5,[{from:1,to:3,speed:.25,ramp:.25}])
    expect(speedAt(timing,.9)).toBe(1)
    expect(speedAt(timing,filmAt(timing,2))).toBeCloseTo(.25)
    expect(speedAt(timing,filmAt(timing,4))).toBeCloseTo(1)
    for(let i=0;i<=1200;i++)expect(takeAt(timing,filmAt(timing,i/240))).toBeCloseTo(i/240,11)
    expect(()=>checkTiming({...timing,duration:3},5)).toThrow()
    expect(()=>makeTiming(5,[{from:-1,to:1,speed:0,ramp:.1}])).toThrow()
  })
  it('freezes contact once, repeats it on a replay, and never modifies a physical sample',async()=>{
    const {take,d}=await recording(),before=structuredClone(take)
    const bell=take.hits.find(h=>h.type==='bell')!.t
    const m=editDirection(d,take,[{op:'hold',at:bell,seconds:1},
      {op:'replay',range:{start:2,end:3.5},behaviour:'Orbit'}])
    expect(occurrences(m.timing,bell)).toEqual([bell,bell+1.5])
    expect(takeAt(m.timing,bell+.8)).toBeCloseTo(bell)
    expect(m.timing.duration).toBeCloseTo(7.5)
    expect(take).toEqual(before)
    const cues=directedScore(playbackCues(take),m.timing)
    expect(cues.filter(c=>c.kind==='bell').map(c=>c.start)).toEqual([bell,bell+1.5])
    const plan=compile(m,take)
    const read=await readMovie(await bytes(await makeFilm(take,{...plan,muted:true})))
    expect(read.timing).toEqual(m.timing)
    expect(read.take.hits).toEqual(take.hits)
    expect(read.take.samples).toEqual(take.samples)
  })
  it('gives the incoming picture a cut-boundary hit unless the outgoing image held it first',async()=>{
    const {take,d}=await recording()
    const hit=take.hits.find(h=>h.type==='bell')!.t
    const bells=playbackCues(take).filter(c=>c.kind==='bell')
    const range={start:hit-1,end:hit}
    for(const seconds of [0,.5]){
      const hold=seconds?editDirection(d,take,[{op:'hold',at:hit,seconds}]):d
      const {timing}=editDirection(hold,take,[{op:'replay',range:{...range,end:hit+seconds},behaviour:'Orbit'}])
      const expected=seconds?[hit,hit+1+seconds]:[hit+1]
      expect(occurrences(timing,hit)).toEqual(expected)
      expect(directedScore(bells,timing).map(c=>c.start)).toEqual(expected)
      expect(timelineCues(take,timing).filter(c=>c.label.endsWith(' · bell')).map(c=>c.t)).toEqual(expected)
    }
  })
  it('schedules the same attack with a natural or physically slowed bell',async()=>{
    const {take}=await recording()
    const timing=makeTiming(5,[{from:1,to:4,speed:.5,ramp:.15}])
    const cues=playbackCues(take)
    const render=(sound:'Natural'|'Physical')=>directedScore(cues,{...timing,sound}).find(c=>c.kind==='bell')!
    const a=render('Natural'),b=render('Physical')
    expect(a.start).toBe(b.start)
    expect(b.duration).toBeGreaterThan(a.duration+1)
    const left=sampleVoice(a,48000),right=sampleVoice(b,48000)
    for(let i=100;i<12000;i+=331)expect(left[i]).toBeCloseTo(right[2*i],5)
  })
})

describe('Versioned direction editing',()=>{
  it('keeps hand corrections on the underlying dolly, animates focus separately and survives reopening',async()=>{
    const {take,d}=await recording()
    const shot=d.setups[0].base
    const at=.63,key=poseAt(shot,at)
    const keyed=editDirection(d,take,[{op:'key',at,key},{op:'key',at,key:{focus:.35,fov:32}}])
    const p=compile(keyed,take)
    expect(keyed.setups[0].keys.length).toBe(1)
    for(const n of [.15,.3,.43,.75,.9]){
      const f=poseAt(p.shots[0],n),g=poseAt(shot,n)
      expect(Math.hypot(...f.eye.map((x,i)=>x-g.eye[i]))).toBeLessThan(.002)
    }
    const selected={...keyed,id:'keyed'}
    const file=await projectFile(take,{directions:[d,selected],active:selected.id})
    const reopened=await readProject(file)
    expect(reopened.project.directions).toEqual([d,selected])
    const q=compile(reopened.project.directions[1],reopened.take)
    expect(q.shots).toEqual(p.shots)
    const local=await bytes(await makeFilm(take,{...p,muted:true}))
    const movie=await readMovie(local)
    expect(poseAt(movie.shots[0],at).focus).toBeCloseTo(.35,3)
    expect(poseAt(movie.shots[0],at).fov).toBeCloseTo(32,2)
    const corrupt=await bytes(file)
    corrupt[corrupt.length-1]^=1
    await expect(readProject(new Blob([corrupt]))).rejects.toThrow('recording')
    const archive=unzip(local)
    const manifest=JSON.parse(new TextDecoder().decode(archive.get('manifest.json')))
    const json=JSON.parse(new TextDecoder().decode(archive.get('shots.json')))
    json.timing.spans[0].from=4
    const invalid=utf8.encode(JSON.stringify(json))
    manifest.sha256['shots.json']=await sha256(invalid)
    archive.set('manifest.json',utf8.encode(JSON.stringify(manifest)))
    archive.set('shots.json',invalid)
    await expect(readMovie(await bytes(zip(archive)))).rejects.toThrow()
  })
  it('carries outgoing and incoming framing to the cut without flashing the underlying dolly',async()=>{
    const {take,d}=await recording()
    const cut=.8
    const edited=editDirection(d,take,[
      {op:'split',at:cut},
      {op:'key',at:0,key:{eye:[.6,.7,.5],fov:36}},
      {op:'key',at:cut-.03,key:{eye:[.39,.565,.51],target:[-.238,.248,-.085],focus:.921,fov:35}},
      {op:'key',at:cut+.02,key:{eye:[-.375,.405,.365],target:[-.185,.241,0],focus:.415,fov:29}},
    ])
    const [a,b]=compile(edited,take).shots
    expect(poseAt(a,cut-.001)).toMatchObject({eye:[.39,.565,.51],focus:.921,fov:35})
    expect(poseAt(b,cut)).toMatchObject({eye:[-.375,.405,.365],focus:.415,fov:29})
  })
  it('locks through an eased move without a camera jump and keeps the original unkeyed path recoverable',async()=>{
    const {take,d}=await recording()
    const base=editDirection(d,take,[{op:'behaviour',range:{start:0,end:5},behaviour:'Hold'}])
    const raw=poseAt(base.setups[0].base,2)
    const keyed=editDirection(base,take,[{op:'key',at:2,key:{fov:75,eye:[.44,.55,.72],focus:.5}},
      {op:'key',at:2.5,key:{fov:25,eye:[.5,.4,.7],focus:.8}}])
    const range={start:2.17,end:4}
    const locked=editDirection(keyed,take,[{op:'lock',range,locked:true}])
    const [left,centre,right]=compile(locked,take).shots
    const original=compile(keyed,take).shots[0]
    for(const [a,b,t] of [[left,centre,2.17],[centre,right,4]] as const) {
      const actual=poseAt(a,t)
      expect(actual.fov).toBeCloseTo(poseAt(b,t).fov,9)
      expect(actual.focus).toBeCloseTo(poseAt(b,t).focus,9)
      expect(actual.eye).toEqual(poseAt(b,t).eye)
      expect(actual.fov).toBeCloseTo(poseAt(original,t).fov,1)
    }
    const saved=await readProject(await projectFile(take,{active:locked.id,directions:[locked]}))
    expect(compile(saved.project.directions[0],saved.take).shots).toEqual([left,centre,right])
    const remove=editDirection(base,take,[{op:'key',at:2,key:{fov:75}},
      {op:'lock',range:{start:3,end:4},locked:true},{op:'removeKey',at:2}])
    expect(poseAt(compile(remove,take).shots[0],2).fov).toBeCloseTo(raw.fov,8)
    expect(remove.setups[0].keys).toEqual([])
    expect(compile(editDirection(locked,take,[{op:'removeKey',at:2}]),take).shots[1]).toEqual(centre)
  })
  it('assigns a key on a split once and preserves the editable handles through moving and joining',async()=>{
    const {take,d}=await recording()
    const base=editDirection(d,take,[{op:'behaviour',range:{start:0,end:5},behaviour:'Hold'}])
    const split=editDirection(base,take,[{op:'key',at:1,key:{focus:.45}},{op:'key',at:2,key:{fov:75}},
      {op:'key',at:3,key:{fov:25}},{op:'split',at:2}])
    expect(split.setups.map(s=>s.keys.map(k=>k.at+s.t))).toEqual([[1],[2,3]])
    const [before,after]=compile(split,take).shots
    expect(poseAt(before,2).fov).toBeCloseTo(75)
    expect(poseAt(after,2).fov).toBeCloseTo(75)
    const locked=editDirection(split,take,[{op:'lock',range:{start:1.75,end:2},locked:true}])
    expect(poseAt(compile(locked,take).shots[1],2).fov).toBeCloseTo(75)
    const moved=editDirection(split,take,[{op:'move',at:2,to:2.25}])
    expect(moved.setups.map(s=>s.keys.map(k=>k.at+s.t))).toEqual([[1,2],[3]])
    const joined=editDirection(moved,take,[{op:'merge',at:2.25}])
    expect(joined.setups[0].keys).toEqual([{at:1,focus:.45},{at:2,fov:75},{at:3,fov:25}])
    const cleaned=editDirection(joined,take,[1,2,3].map(at=>({op:'removeKey',at})))
    expect(poseAt(compile(cleaned,take).shots[0],2)).toEqual(poseAt(base.setups[0].base,2))
  })
  it('keeps unlocked work separate and aborts a failed transaction without mutations',async()=>{
    const {take,d}=await recording()
    const range={start:1,end:1.75}
    const locked=editDirection(d,take,[{op:'lock',range,locked:true}])
    const before=structuredClone(locked)
    expect(()=>editDirection(locked,take,[{op:'rename',name:'Wrong'},{op:'hold',at:1.25,seconds:1}])).toThrow()
    expect(locked).toEqual(before)
    const updated=regenerate(locked,take,{start:0,end:4},d)
    expect(updated.setups.filter(s=>s.locked)).toEqual(locked.setups.filter(s=>s.locked))
    expect(()=>alternatives(locked,take,range)).toThrow()
    const options=alternatives(locked,take,{start:2,end:3})
    expect(new Set(options.map(a=>a.setups.find(s=>s.t===2)?.behaviour)).size).toBe(3)
    const cuts=editDirection(d,take,[{op:'split',at:1},{op:'move',at:1,to:1.1},{op:'merge',at:1.1}])
    expect(cuts.setups).toHaveLength(d.setups.length)
  })
  it('marks regenerated cuts explicitly after retiming and does not smear a cut across a single shot',async()=>{
    const {take,d}=await recording()
    const base=editDirection(d,take,[{op:'behaviour',range:{start:0,end:5},behaviour:'Hold'}])
    base.setups[0].manual=false
    const retimed=changeSpeed(base,{start:0,end:5},.6,.15)
    const result=regenerate(retimed,take,{start:0,end:retimed.timing.duration},d)
    expect(d.setups.length).toBeGreaterThan(1)
    expect(result.setups.map(s=>s.t)).toEqual(d.setups.map(s=>filmAt(retimed.timing,s.t)))
    for(const [i,s] of result.setups.entries()){
      if(i)expect(poseAt(s.base,s.t).eye).toEqual(poseAt(d.setups[i].base,d.setups[i].t).eye)
    }
  })
  it('keeps absolute edited speed even across another ramp and rejects invalid imports', async()=>{
    const {take,d}=await recording()
    const a=changeSpeed(d,{start:1,end:3},.5,.1)
    const b=changeSpeed(a,{start:2,end:4},.25,.1)
    expect(speedAt(b.timing,3)).toBeCloseTo(.25)
    expect(takeAt(b.timing,b.timing.duration)).toBe(take.duration)
    expect(()=>compile({...d,version:2} as unknown as Direction,take)).toThrow()
    const mutated=structuredClone(d)
    mutated.setups[0].keys=[{at:0,fov:NaN}]
    expect(()=>compile(mutated,take)).toThrow()
  })
})
