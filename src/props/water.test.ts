import { expect, it } from 'vitest'
import type { Machine, Take } from '../model'
import { part, machine } from '../collection/tools'
import { cascade } from '../collection/water'
import { simulate } from '../physics/simulate'
import { checkedTake, machineFrom, openFile, takeFile } from '../documents/format'
import { connection, openMounts, placementProblem } from '../documents/placement'
import { cues, synthesize } from '../cinema/voices'
import { capacity, inlet, initial, ml, outlet, port, suction, tankFloor } from './water-layout'
import { reading } from './water-recording'

const signal=(take:Take,id:string)=>take.hits.find(h=>h.a===id && h.type==='signal')?.t
const end=(t:Take)=>t.hits.find(h=>h.type==='chime' && [h.a,h.b].includes('runner'))?.t
async function pour(m:Machine){
  expect(placementProblem(m.parts)).toBeUndefined()
  const t=await simulate(machineFrom(m)),trace=t.water!
  const {held,absorbed,flying,drained,spilled}=trace
  expect(held+absorbed+flying+drained+spilled).toBeCloseTo(trace.initial,12)
  expect(trace.initial).toBeCloseTo(m.parts.reduce((sum,p)=>sum+initial(p),0),12)
  expect(checkedTake(t,t.samples).water).toEqual(trace)
  return t
}

it('meters the drop, runs the wheel and releases a real marble from the lifted arm',async()=>{
  const doc=cascade()
  expect(openMounts(doc)).toEqual([])
  const t=await pour(doc)
  const times=['head','tap','mill','run','float'].map(id=>signal(t,id)!)
  for(let i=1;i<times.length;i++)expect(times[i]).toBeGreaterThan(times[i-1])
  expect(end(t)).toBeCloseTo(2.067,2)
  expect(reading(t,'head',0)).toBeCloseTo(.66)
  expect(reading(t,'head',t.duration)).toBe(0)
  expect(reading(t,'basin',t.duration)).toBeGreaterThan(.9)
  expect(t.water!.spilled).toBe(0)
  expect(t.water!.held/ml).toBeCloseTo(1416,0)
  const tap=doc.parts.find(p=>p.kind==='stopcock')!
  tap.tune!.open=25
  const late=await pour(doc)
  expect(end(late)).toBeGreaterThan(end(t)!+.8)
  tap.tune!.open=0
  const closed=await pour(doc)
  expect(signal(closed,'mill')).toBeUndefined()
  expect(signal(closed,'float')).toBeUndefined()
  expect(closed.water!.spilled/ml).toBeGreaterThan(1200)
  expect(end(closed)).toBeUndefined()
},20000)

it('a missed gutter, a missing float and a dry header each interrupt the handoff',async()=>{
  for(const id of ['run','float','head']){
    const doc=cascade(),p=doc.parts.find(p=>p.id===id)!
    if(id==='run')p.pos[2]+=.137
    else if(id==='head')p.tune!.fill=0
    else doc.parts=doc.parts.filter(q=>q.id!=='float')
    const t=await pour(doc)
    expect(end(t)).toBeUndefined()
    if(id==='run')expect(t.water!.spilled/ml).toBeGreaterThan(1300)
    if(id==='head')expect(signal(t,'tap')).toBeUndefined()
  }
},18000)

it('a falling stream applies signed angular momentum to the paddles',async()=>{
  const wheel=part('waterwheel','mill',[0,0,0])
  for(const side of [-1,0,1]){
    const p=part('tank','h',[0,.335,0],{tune:{fill:30,rate:564}})
    p.pos[0]=.054*side-port(p)[0]
    const t=await pour(machine('Overshot wheel',[wheel,p],1))
    const z=t.samples[7*19+5]
    if(side===0)expect(Math.abs(z)).toBeLessThan(.001)
    else expect(z*side).toBeLessThan(-.025)
  }
})

it('only a connected, charged pump can lift water through the whole screw',async()=>{
  for(const id of ['screw','siphon'] as const){
    const p=part(id,'pump',[0,0,0])
    const screw=id==='screw'
    p.pos=[-suction(p)[0],screw?.039:.054,0]
    const tank=part('tank','in',[screw?.043:.064,0,0],{yaw:Math.PI,height:screw?.117:.136,width:.11,tune:{rate:0,fill:85}})
    const grate=part('drain','sink',[p.pos[0]+port(p)[0]+.03,0,0],{length:.085})
    const doc=machine('Draw from the tank',[p,tank,grate],4.5)
    expect(inlet(doc.parts,p)).toBe(tank)
    const t=await pour(doc)
    expect(t.water!.drained/ml).toBeGreaterThan(61)
    if(screw)expect(signal(t,p.id)).toBeGreaterThan(3*60/p.tune!.speed)
    else expect(signal(t,p.id)).toBeLessThan(.01)
    p.tune![screw?'turns':'prime']=0
    const off=await pour(doc)
    expect(signal(off,p.id)).toBeUndefined()
    expect(off.water!.drained).toBe(0)
    if(!screw){
      p.tune!.prime=1
      tank.tune!.fill=18
      expect((await pour(doc)).water!.drained).toBe(0)
    }
  }
},14000)

it('a sponge must saturate before the first drop can reach the drain',async()=>{
  const pad=part('sponge','pad',[0,.055,0])
  const h=part('tank','h',[0,.32,0],{tune:{fill:25,rate:508}})
  h.pos[0]=-port(h)[0]
  const sink=part('drain','sink',[port(pad)[0],0,0])
  const doc=machine('Catch the overflow',[h,pad,sink],4.5)
  const t=await pour(doc)
  expect(t.keys).toEqual([])
  expect(t.water!.absorbed).toBeCloseTo(capacity(pad),10)
  expect(t.water!.drained/ml).toBeGreaterThan(240)
  expect(signal(t,sink.id)).toBeGreaterThan(signal(t,pad.id)!)
  const reopen=await openFile(await takeFile(t)) as Take
  expect(reopen.water).toEqual(t.water)
  sink.tune!.rate=0
  const blocked=await pour(doc)
  expect(blocked.water!.drained).toBe(0)
  expect(blocked.water!.spilled).toBeGreaterThan(0)
  h.tune!.fill=7
  const small=await pour(doc)
  expect(small.water!.absorbed).toBeCloseTo(initial(h),10)
  expect(signal(small,pad.id)).toBeUndefined()
})

it('tilts the watering can on its physical axle to reach the rose',async()=>{
  const p=part('wateringcan','can',[0,0,0])
  for(const angle of [0,61]){
    p.tune!.lean=angle
    const t=await pour(machine('Pour',[p],4.5))
    const z=t.samples[120*7+5]
    if(angle){
      expect(z).toBeLessThan(-.4)
      expect(signal(t,p.id)).toBeGreaterThan(.01)
      expect(t.water!.spilled).toBeCloseTo(initial(p),10)
    }else{
      expect(Math.abs(z)).toBeLessThan(.02)
      expect(t.water!.spilled).toBe(0)
    }
  }
})

it('checks intake clearance, catches a sideways spill and supports a dry floating cork',async()=>{
  const tank=part('tank','h',[0,.429,0],{yaw:.72})
  for(const id of ['siphon','screw','cork','waterwheel','stopcock','drain','gutter','sponge'] as const){
    const p=part(id,'p',[0,0,0])
    const fit=connection(p,tank)!
    const parts=[tank,fit.part]
    expect(fit.problem,id).toBeUndefined()
    expect(placementProblem(parts),id).toBeUndefined()
    if(id==='siphon'||id==='screw')expect(inlet(parts,fit.part)).toBe(tank)
    else if(id==='cork')expect(fit.part.pos[1]).toBeCloseTo(tank.pos[1]+tankFloor(tank),3)
    else expect(outlet(parts,tank).to).toBe(fit.part)
  }
  expect(connection(part('cork','c',[0,0,0],{length:.154}),tank)!.problem).toMatch(/smaller/)
  const wheel=part('waterwheel','wheel',[0,0,0],{height:.077})
  expect(placementProblem([wheel])).toMatch(/Raise/)
  const s=part('siphon','hose',[0,0,0],{tune:{prime:.2}})
  expect(()=>machineFrom(machine('Valve',[s]))).toThrow(/Primed/)
})

it('seeks the same volume and flow noise without physics, rejects implausible water data',async()=>{
  const t=await pour(cascade())
  const replay=await openFile(await takeFile(t)) as Take
  for(const at of [1.731,.177,4.613,0,1.731])
    for(const k of [0,1,2])expect(reading(replay,'run',at,k)).toBe(reading(t,'run',at,k))
  const series=(t:Take)=>cues(t).filter(c=>c.signal==='gutter')
  expect(series(t).length).toBeGreaterThan(3)
  expect(synthesize(series(replay)[1],24000)).toEqual(synthesize(series(t)[1],24000))
  for(const issue of [{spilled:1},{levels:[]},{initial:Infinity},{initial:-5}]){
    expect(()=>checkedTake({...t,water:{...t.water,...issue}},t.samples)).toThrow(/water/)
  }
  t.water!.levels[1].rows[2]=-1
  expect(()=>checkedTake(t,t.samples)).toThrow(/water/)
  expect(()=>checkedTake({...t,water:undefined},t.samples)).toThrow(/water/)
})
