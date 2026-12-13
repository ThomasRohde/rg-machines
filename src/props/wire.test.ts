import {describe,expect,it} from 'vitest'
import type {Part,Take} from '../model'
import {part,machine} from '../collection/tools'
import {highWire} from '../collection/wire'
import {simulate} from '../physics/simulate'
import {machineFrom} from '../documents/format'
import {Editor} from '../documents/editor'
import {placementProblem,openMounts} from '../documents/placement'
import {eyelets,span} from './anchors'
import {cable} from './cables'
import {wheel,springTop,ringHeight} from './wire-layout'
import {auditionCue,synthesize} from '../cinema/voices'

const position=(t:Take,id:string,time:number,i=1)=>t.samples[(Math.round(time*t.fps)*t.keys.length+t.keys.indexOf(id+':0'))*7+i]
const signal=(t:Take,id:string)=>t.hits.find(h=>h.type==='signal' && h.a===id)
const top=(p:Part)=>eyelets(p).find(e=>e.label==='Top')!.eye
async function trial(...parts:Part[]){
  expect(placementProblem(parts)).toBeUndefined()
  return simulate(machineFrom(machine('Load test',parts,2)))
}
const rig=(kind:'cord'|'pulley'|'tackle'|'drum',slack=0)=>{
  const p=part(kind,'p',[0,0,0])
  const drum=kind==='drum',cord=kind==='cord',tackle=kind==='tackle'
  if(!cord)p.height=.55
  const a=part('weight','a',[cord?0:-wheel(p),.214,0],{mass:drum?.041:.10})
  const b=cord?part('support','b',[0,.47,0],{length:.08,width:.1,height:.02}):
    part('weight','b',[wheel(p)*(tackle?2:1),.214,0],{mass:tackle?.15:.06})
  p.ends=[top(a),drum?null:eyelets(b).find(e=>e.label.endsWith(cord?'Bottom':'Top'))!.eye]
  const parts=[p,a,...drum?[]:[b]]
  p.length=cable(p,...span(p,parts)).length+slack
  return parts
}
describe('Rigging',()=>{
  it('lets a hanging weight fall freely before catching the cord, and does not pull a slack line',async()=>{
    const tight=await trial(...rig('cord',.039)),loose=await trial(...rig('cord',.7))
    expect(signal(tight,'p')!.t).toBeGreaterThan(.08)
    expect(position(tight,'a',.05)).toBe(position(loose,'a',.05))
    expect(position(tight,'a',.8)).toBeCloseTo(.193,2)
    expect(position(loose,'a',.8)).toBeLessThan(.02)
    expect(signal(loose,'p')).toBeUndefined()
  })
  it.each(['pulley','tackle'] as const)('a %s trades travel for load and cannot haul when slack',async kind=>{
    const n=kind==='pulley'?1:2
    const parts=rig(kind)
    const tight=await trial(...parts),loose=await trial(...rig(kind,.7))
    const fall=position(tight,'a',0)-position(tight,'a',.34)
    const rise=position(tight,'b',.34)-position(tight,'b',0)
    expect(rise).toBeGreaterThan(.031)
    expect(Math.abs(fall-n*rise)).toBeLessThan(.006)
    expect(position(loose,'b',.34)).toBeLessThan(.02)
    if(kind==='tackle'){
      expect(parts[2].mass).toBeGreaterThan(parts[1].mass)
      const single=rig('pulley')
      single[2].mass=parts[2].mass
      expect(position(await trial(...single),'b',.34)).toBeLessThan(.15)
    }
  })
  it('winds in a hanging mass until the torque balances and can be unwound under load',async()=>{
    const wound=rig('drum'),t=await trial(...wound)
    expect(position(t,'a',.4)).toBeGreaterThan(.3)
    expect(position(t,'a',1.8)).toBeCloseTo(position(t,'a',1.6),2)
    wound[0].tune!.wind=0
    expect(position(await trial(...wound),'a',.4)).toBeLessThan(.2)
  })
  it('copies a pulley and both eyelets as a group, detaches a missing load and validates the reference',()=>{
    const e=new Editor(machine('Set',rig('pulley')))
    e.ids=e.doc.parts.map(p=>p.id)
    e.group()
    e.duplicate()
    const [copy,a,b]=e.selected
    expect(copy.ends!.map(q=>q?.part)).toEqual([a.id,b.id])
    e.select(a.id,false,true)
    e.remove()
    expect(e.doc.parts.find(p=>p.id===copy.id)!.ends![0]).toBeNull()
    e.undo()
    expect(e.doc.parts.find(p=>p.id===copy.id)!.ends![0]?.part).toBe(a.id)
    expect(()=>machineFrom(machine('Bad',[copy,b]))).toThrow(/attachment/)
  })
})
describe('Jump and return',()=>{
  it('a falling load drops into the basket and lifts the gate. Lighter loads arrive later or fail',async()=>{
    const high=highWire()
    expect(openMounts(high)).toEqual([])
    const run=async(mass:number)=>simulate({...high,parts:high.parts.map(p=>p.id==='load'?{...p,mass}:p)})
    const t=await simulate(high)
    expect(t.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes('basket')&&[h.a,h.b].includes('load'))).toBe(true)
    expect(position(t,'gate',.4)).toBeGreaterThan(.38)
    expect(signal(t,'bounce')!.t).toBeLessThan(signal(t,'twang')!.t)
    const heavy=await run(.192),light=await run(.078)
    expect(position(heavy,'gate',.33)-position(light,'gate',.33)).toBeGreaterThan(.042)
    const weak=await run(.01)
    expect(signal(weak,'twang')).toBeUndefined()
    const noMat=await simulate({...high,parts:high.parts.filter(p=>p.id!=='bounce')})
    expect(signal(noMat,'twang')).toBeUndefined()
  },15000)
  it('a compressed spring can lift a mass, a relaxed one settles under the load',async()=>{
    for(const preload of [0,19]){
      const p=part('spring','spring',[0,0,0],{tune:{preload}})
      const t=await trial(p,part('weight','w',[0,springTop(p)+p.height*.049,0],{mass:.034}))
      expect(Boolean(signal(t,'spring'))).toBe(preload>0)
      expect(position(t,'w',.1)>position(t,'w',0)+.02).toBe(preload>0)
    }
  })
  it('a clear tape retracts, a blocked tab stops at the obstruction',async()=>{
    const p=part('measure','tape',[0,0,0])
    const free=await trial(p),blocked=await trial(p,part('support','stop',[.133,0,0],{length:.04,height:.03,width:.064}))
    expect(signal(free,'tape')).toBeDefined()
    expect(signal(blocked,'tape')).toBeUndefined()
    expect(position(blocked,'tape',1,0)).toBeGreaterThan(.15)
  })
  it('a 100 g load settles near 0.981 N on the scale. The empty hook is tared',async()=>{
    const p=part('springscale','balance',[0,.274,0])
    const weight=part('weight','a',[0,.168,0],{mass:.1})
    const link=part('cord','c',[0,.21,0],{ends:[eyelets(p)[0].eye,top(weight)]})
    const parts=[p,weight,link]
    link.length=cable(link,...span(link,parts)).length
    const t=await trial(...parts)
    const deflection=p.pos[1]+ringHeight(p)-position(t,'balance',1.8)
    expect(Math.abs(deflection*p.tune!.rate-.981)).toBeLessThan(.045)
    expect(signal(await trial(p),'balance')).toBeUndefined()
  })
  it('an off-centre tap twangs and decays. A miss is silent, and a stiffer spring sounds higher',async()=>{
    const p=part('doorstop','peg',[0,0,0])
    const drop=(x:number)=>trial(p,part('marble','ball',[x,.174,0]))
    const t=await drop(.011)
    expect(signal(t,'peg')).toBeDefined()
    expect(Math.abs(position(t,'peg',1.35,5))).toBeLessThan(Math.abs(position(t,'peg',.15,5))*.1)
    expect(signal(await drop(.08),'peg')).toBeUndefined()
    const cue=auditionCue(p)!
    expect(synthesize(cue,24000).some(x=>Math.abs(x)>.01)).toBe(true)
    expect(auditionCue({...p,tune:{spring:1.55}})!.pitch).toBeGreaterThan(cue.pitch)
  })
})
