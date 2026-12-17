import { expect, it } from 'vitest'
import type { Machine, Take } from '../model'
import { machine, part } from '../collection/tools'
import { midnight } from '../collection/toy'
import { simulate } from '../physics/simulate'
import { checkedTake, machineFrom, openFile, takeFile } from '../documents/format'
import { bounds, connection, openMounts, placementProblem } from '../documents/placement'
import { ballPoint, engineSeat, flange, rail, railJoin, steps } from './toy-layout'
import { localPoint } from './rig'
import { catalog } from '../catalog/inventory'
import { Catalog } from '../catalog/catalog'
import { cues } from '../cinema/voices'

const observed=(t:Take,id:string)=>t.hits.filter(h=>h.type==='signal' && h.a===id)
const read=(t:Take,id:string,i:number,n:number)=>t.samples[(i*t.keys.length+t.keys.indexOf(id))*7+n]
const angle=(t:Take,id:string,i:number)=>2*Math.atan2(read(t,id,i,5),read(t,id,i,6))
const up=(t:Take,id:string,i:number)=>1-2*(read(t,id,i,3)**2+read(t,id,i,5)**2)
const series=(k:number,f:(n:number)=>number)=>Array.from({length:k},(_,i)=>f(i))
async function run(doc:Machine){
  expect(placementProblem(doc.parts)).toBeUndefined()
  const t=await simulate(machineFrom(doc))
  expect(checkedTake(t,t.samples).hits).toEqual(t.hits)
  return t
}

it('a round belly sits on the floor at every initial tilt and orientation',()=>{
  for(const lean of [-32,-18,0,18,32])for(const yaw of [0,.376,1.32,Math.PI]){
    const bird=part('penguin','bird',[0,0,0],{yaw,tune:{lean}})
    expect(bounds([bird]).min.y).toBeCloseTo(0,7)
    expect(placementProblem([bird],undefined,'room')).toBeUndefined()
    expect(placementProblem([{...bird,pos:[0,-.001,0]}],undefined,'room')).toMatch(/floor/)
  }
})

it('snaps rail ends and tangents with yaw and reports contact only inside the running surface',()=>{
  let p=part('railway','first',[.17,.08,.23],{yaw:.61,tune:{curve:-38}})
  for(const [i,curve] of [0,32,-27,53].entries()){
    const q=part('railway','next'+i,[0,0,0],{tune:{curve}})
    const next=connection(q,p)!.part
    expect(next).toEqual(railJoin(q,p))
    const start=rail(next,-next.length*.5),end=rail(p,p.length*.5)
    expect(start.a+next.yaw).toBeCloseTo(end.a+p.yaw)
    const from=localPoint(p,end.pos),to=localPoint(next,start.pos)
    from.forEach((v,i)=>expect(v).toBeCloseTo(to[i],10))
    expect(placementProblem([p,next])).toBeUndefined()
    const engine=part('locomotive','engine',[0,0,0])
    expect(connection(engine,next)!.part).toEqual(engineSeat(engine,next))
    expect(flange(p,from[0],from[1]+.018,from[2])!.offset).toBeCloseTo(0)
    expect(flange(p,from[0],from[1]+.042,from[2])).toBeUndefined()
    p=next
  }
  expect(placementProblem([part('railway','r',[0,0,0],{length:.125,tune:{curve:90}})])).toMatch(/curve/)
})

it('retains the chosen turn and independent governor settings after a preset changes',()=>{
  const pick=catalog.choose('railway','left')
  const track=catalog.sample(pick)
  expect(catalog.placedChoice(catalog.choose('railway'),track)).toEqual(pick)
  const saved=machine('Curve',[track])
  const f=catalog.get('railway')!
  const changed=new Catalog([{...f,variants:f.variants.map(v=>v.id==='left'?{...v,values:{tune:{curve:47}}}:v)}])
  expect(changed.sample(pick).tune!.curve).toBe(47)
  expect(machineFrom(saved).parts[0].tune!.curve).toBe(32)
  const fast=catalog.sample(catalog.choose('locomotive','express'))
  expect(fast.tune!.drive).toBeGreaterThan(0)
  fast.tune!.speed=0
  expect(catalog.sample(catalog.choose('locomotive','express')).tune!.speed).toBe(244)
  expect(()=>new Catalog([{...f,variants:[{id:f.default,label:'Bad',values:{tune:{missing:3}}}]}])).toThrow()
})

it('drives an S bend, tows a duck, knocks a penguin and pulls a ribbon from the opening lid',async()=>{
  const doc=midnight()
  expect(openMounts(doc)).toEqual([])
  const t=await run(doc)
  const first=(id:string)=>observed(t,id)[0].t
  const sequence=['engine','lead','duck','bird','jack','pull','cascade'].map(first)
  for(let i=1;i<sequence.length;i++)expect(sequence[i]).toBeGreaterThan(sequence[i-1])
  expect(observed(t,'cascade')).toHaveLength(steps)
  expect(read(t,'engine:0',151,2)).toBeLessThan(-.055)
  expect(read(t,'jack:2',210,1)).toBeGreaterThan(.088)
  expect(angle(t,'jack:3',210)).toBeGreaterThan(.39)
  expect(cues(t).filter(c=>c.signal==='ladder')).toHaveLength(steps)
  const replay=await openFile(await takeFile(t)) as Take
  expect(replay.hits).toEqual(t.hits)
  expect(replay.samples).toEqual(t.samples)
},12500)

it('a finite motor, real rails and a taut cord separately govern the ending',async()=>{
  for(const mode of ['unwound','short','gap','slack']){
    const doc=midnight()
    const engine=doc.parts.find(p=>p.kind==='locomotive')!
    if(mode==='short')engine.tune!.wind=3
    if(mode==='unwound')engine.tune!.wind=0
    if(mode==='gap')doc.parts=doc.parts.filter(p=>p.id!=='turn')
    if(mode==='slack')doc.parts.find(p=>p.id==='pull')!.length=.377
    const t=await run(doc)
    expect(observed(t,'jack')).toHaveLength(mode==='slack'?1:0)
    expect(observed(t,'cascade')).toHaveLength(0)
    if(mode==='unwound'){
      expect(observed(t,'engine')).toHaveLength(0)
      expect(observed(t,'bird')).toHaveLength(0)
      expect(observed(t,'duck')).toHaveLength(0)
    }
    if(mode==='short'){
      expect(read(t,'engine:0',236,0)-engine.pos[0]).toBeCloseTo(.334,1)
      expect(read(t,'engine:0',236,0)).toBeCloseTo(read(t,'engine:0',207,0),2)
    }
  }
},28000)

it('the eccentric rear axle changes the pitch of a towed duck',async()=>{
  for(const offset of [3.3,0]){
    const doc=midnight()
    const duck=doc.parts.find(p=>p.kind==='duck')!
    duck.tune!.offset=offset
    doc.parts=doc.parts.filter(p=>!['bird','jack','pull','cascade'].includes(p.id))
    doc.duration=1.3
    const t=await run(doc)
    expect(read(t,'duck:0',57,0)-duck.pos[0]).toBeGreaterThan(.21)
    expect(!!observed(t,'duck').length).toBe(!!offset)
    const pitch=series(37,i=>angle(t,'duck:0',i+6))
    const range=Math.max(...pitch)-Math.min(...pitch)
    if(offset)expect(range).toBeGreaterThan(.074)
    else expect(range).toBeLessThan(.035)
  }
},12000)

it('a fast top outlasts an unwound one and a weighted penguin rights itself',async()=>{
  for(const high of [true,false]){
    const top=part('top','top',[0,0,0])
    const penguin=part('penguin','bird',[.271,0,0])
    if(!high){
      top.tune!.speed=0
      penguin.tune!.ballast=0
    }
    const t=await run(machine('Balance',[top,penguin],1.51))
    expect(!!observed(t,'top').length).toBe(high)
    const a=up(t,'top:0',34),b=up(t,'bird:0',77)
    if(high){
      expect(a).toBeGreaterThan(.91)
      expect(b).toBeGreaterThan(.921)
    }else{
      expect(a).toBeLessThan(.66)
      expect(b).toBeLessThan(.31)
    }
  }
})

it('rocks under gravity, unwinds and winds the yo-yo back against gravity',async()=>{
  for(const long of [true,false]){
    const horse=part('horse','rocker',[-.237,0,0],{tune:{lean:long?13:0}})
    const reel=part('yoyo','yo',[.163,0,0],{tune:{drop:long?222:52}})
    const t=await run(machine('Toys',[horse,reel],2))
    expect(!!observed(t,'rocker').length).toBe(long)
    if(long)expect(angle(t,'rocker:0',11)).toBeLessThan(-.116)
    const y=series(113,i=>read(t,'yo:0',i,1))
    const depth=y[0]-Math.min(...y)
    expect(depth).toBeCloseTo(reel.tune!.drop*.001,2)
    expect(observed(t,'yo')[0].t).toBeCloseTo(long?.804:.392,2)
    expect(Math.max(...y.slice(y.indexOf(Math.min(...y))))).toBeGreaterThan(Math.min(...y)+depth*.36)
  }
  expect(placementProblem([part('yoyo','yo',[0,0,0],{tune:{drop:533}})])).toMatch(/hook/)
})

it('a real row of suspended balls passes the swing to the far end, and stays still without draw',async()=>{
  for(const draw of [37,0]){
    const p=part('cradle','row',[0,0,0],{tune:{draw}})
    const t=await run(machine('End to end',[p],1.5))
    expect(t.keys.length).toBe(5)
    expect(!!observed(t,'row').length).toBe(!!draw)
    expect(ballPoint(p,0)[0] < -.061).toBe(!!draw)
    const peak=Math.max(...series(43,i=>angle(t,'row:4',i)))
    expect(peak).toBeCloseTo(draw*Math.PI/180,1)
  }
})

it('overlong ribbons allow only the first tile to fall',async()=>{
  for(const slack of [2,27]){
    const p=part('ladder','tiles',[0,0,0],{tune:{slack}})
    const t=await run(machine('Cascade',[p],1.5))
    expect(observed(t,p.id)).toHaveLength(slack===2?steps:1)
  }
})

it('records the struck surface even if a rebounding yo-yo has already left the bell',async()=>{
  const reel=part('yoyo','yo',[.048,.027,-.056])
  const bell=part('bell','chime',[.051,.027,-.047],{length:.061})
  const table=part('support','table',[0,0,0],{length:1.174,width:.347,height:.027})
  const take=await run(machine('Returning yo-yo',[reel,table,bell],2))
  const strike=take.hits.find(h=>h.type==='bell')
  expect(strike?.t).toBeCloseTo(.775,2)
  expect(strike!.pos[1]).toBeCloseTo(bell.pos[1]+bell.length*.72,3)
  const copy=await openFile(await takeFile(take))
  expect('hits' in copy && copy.hits).toEqual(take.hits)
})
