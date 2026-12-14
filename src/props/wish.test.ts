import { describe, it, expect } from 'vitest'
import type { Part, Take, V3 } from '../model'
import { designFile, machineFrom, openFile } from '../documents/format'
import { Editor } from '../documents/editor'
import { rotate } from '../documents/placement'
import { machine, part } from '../collection/tools'
import { makeAWish } from '../collection/wish'
import { simulate } from '../physics/simulate'
import { span } from './anchors'
import { tension } from './world'

const signal=(t:Take,id:string)=>t.hits.find(h=>h.type==='signal' && h.a===id)
const pos=(t:Take,id:string,at:number)=>Array.from(t.samples.slice(
  (Math.round(at*t.fps)*t.keys.length+t.keys.indexOf(id+':0'))*7,
  (Math.round(at*t.fps)*t.keys.length+t.keys.indexOf(id+':0'))*7+3))
const run=(parts:Part[])=>simulate(machine('Bench',parts,2))

describe('Make a Wish',()=>{
  it('the cup tensions the band, compressing the pump and turning the wheel into the party drum',async()=>{
    const {parts}=makeAWish()
    const t=await run(parts)
    expect(signal(t,'cup')!.t).toBeGreaterThan(.8)
    expect(signal(t,'candle')!.t).toBeGreaterThanOrEqual(signal(t,'pump')!.t)
    expect(signal(t,'party')!.t).toBeGreaterThan(signal(t,'wheel')!.t)
    expect(signal(t,'party')!.b).toBe('wheel')
    expect(pos(t,'pump',.97)[1]).toBeLessThan(pos(t,'pump',0)[1]-.005)
    // Measure the full recovery after compression, while the cup swings back.
    expect(pos(t,'pump',1.20)[1]).toBeGreaterThan(pos(t,'pump',1.00)[1]+.02)
    const turned=await run(rotate(parts,[0,0,0],.47))
    expect(signal(turned,'candle')).toBeDefined()
    expect(signal(turned,'party')).toBeDefined()
    const missed=await run(parts.map(p=>p.kind==='candle'?{...p,pos:[.217,0,.165]}:p))
    expect(signal(missed,'candle')).toBeUndefined()
    expect(signal(missed,'party')).toBeDefined()
    const slack=await run(parts.map(p=>p.kind==='band'?{...p,length:.26}:p))
    expect(signal(slack,'cup')).toBeDefined()
    for(const id of ['pump','candle','wheel','party']) expect(signal(slack,id)).toBeUndefined()
    const still=await run(parts.filter(p=>p.id!=='marble'))
    expect(still.hits.filter(h=>h.type==='signal')).toHaveLength(0)
    expect(tension(-.01,2,20,1)).toBe(0)
    expect(tension(.01,-1,20,.02)).toBeCloseTo(.18)
  })
  it('eyelets follow local poses, remap with an assembly and disconnect safely',async()=>{
    const doc=makeAWish()
    const e=new Editor(doc), tie=doc.parts.find(p=>p.id==='tie')!
    const get=()=>e.doc.parts.find(p=>p.id==='tie')!
    const [a,b]=span(tie,doc.parts)
    e.select('cup')
    e.shift([.01,0,0])
    expect(span(get(),e.doc.parts)[0][0]).toBeCloseTo(a[0]+.01)
    expect(span(get(),e.doc.parts)[1]).toEqual(b)
    e.remove()
    expect(get().ends![0]).toBeNull()
    e.undo();e.undo()
    e.ids=['cup','pump','tie']
    e.group(false)
    e.duplicate()
    const copy=e.selected.find(p=>p.kind==='band')!
    expect(copy.ends!.map(end=>end!.part)).toEqual(e.ids.slice(0,2))
    expect(await openFile(designFile(e.doc))).toEqual(machineFrom(e.doc))
    expect(()=>machineFrom({...doc,parts:doc.parts.filter(p=>p.id!=='pump')})).toThrow(/attachment/)
    expect(()=>machineFrom({...doc,parts:[{...tie,tune:{stiffness:-1,damping:.1}}]})).toThrow(/Stiffness/)
  })
  it('an aimed puff unrolls the blower and a crosswind misses it',async()=>{
    for(const z of [-.03,.19]){
      const t=await run([...makeAWish().parts,part('blower','horn',[.17,0,z],{height:.062})])
      expect(!!signal(t,'horn')).toBe(z<0)
    }
  })
  it('impact trips a spring flag and moves a sliding bolt, resting props stay put',async()=>{
    const f=part('flag','flag',[0,0,0])
    const bolt=part('bolt','bolt',[.23,0,0])
    const hit=part('marble','hit',[.017,.19,0],{length:.021,mass:.009})
    const striker=part('pendulum','striker',[.137,0,0],{height:.163,angle:-.85,mass:.08})
    const t=await run([f,bolt,hit,striker])
    expect(signal(t,'flag')).toBeDefined()
    // The marble rests on the raised flag and compresses its spring by mg/k.
    expect(pos(t,'flag',1)[1]).toBeCloseTo(f.height*1.06-hit.mass*9.81/f.tune!.spring,2)
    expect(pos(t,'flag',1)[1]).toBeGreaterThan(pos(t,'flag',0)[1]+.03)
    expect(signal(t,'bolt')).toBeDefined()
    expect(Math.abs(pos(t,'bolt',1)[0]-.23)).toBeLessThan(.02)
    expect((await run([f,bolt])).hits.filter(h=>h.type==='signal')).toEqual([])
  })
  it('the two raised flanges of the spool carry an axle down a ramp',async()=>{
    const spool=part('spool','spool',[-.14,.12,0],{width:.036})
    const track=part('ramp','track',[0,0,0],{profile:'straight',bend:0,height:.11,width:.08})
    const t=await run([spool,track])
    expect(pos(t,'spool',1)[0]).toBeGreaterThan(.1)
    expect(t.hits.some(h=>h.type==='roll')).toBe(true)
    const settled=await run([{...spool,pos:[0,0,0] as V3}])
    expect(Math.abs(pos(settled,'spool',1)[0])).toBeLessThan(.001)
  })
})
