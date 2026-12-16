import {describe,expect,it} from 'vitest'
import type {Part,Take} from '../model'
import {part,machine,platform} from '../collection/tools'
import {breakfastIsServed} from '../collection/breakfast'
import {simulate} from '../physics/simulate'
import {machineFrom} from '../documents/format'
import {connection,placementProblem} from '../documents/placement'
import {auditionCue,cues,synthesize} from '../cinema/voices'
import {eggPoints,grip,handle,ovoid} from './breakfast-layout'

const signal=(t:Take,id:string)=>t.hits.find(h=>h.type==='signal' && h.a===id)
const pos=(t:Take,id:string,i=1,time=t.duration)=>
  t.samples[(Math.round(time*t.fps)*t.keys.length+t.keys.indexOf(id+':0'))*7+i]
async function trial(...parts:Part[]){
  expect(placementProblem(parts)).toBeUndefined()
  return simulate(machineFrom(machine('Kitchen test',parts,2)))
}
const board=()=>part('ramp','ramp',[-.16,0,0],{length:.4,height:.056,width:.4,bend:0,profile:'straight'})

describe('Kitchen contacts and stored energy',()=>{
  it('revolves a tapered hull, with a different end profile and rolling path for a round-ended egg',async()=>{
    const p=part('egg','egg',[-.3,.121,0],{yaw:Math.PI*.5})
    const plain={...p,tune:{taper:0}}
    const curve=ovoid(p)
    expect(curve[5][0]).toBeGreaterThan(curve[19][0])
    expect(ovoid(plain)[5][0]).toBeCloseTo(ovoid(plain)[19][0],10)
    expect(eggPoints(p).length).toBe(41*48*3)
    const a=await trial(board(),p),b=await trial(board(),plain)
    expect(signal(a,'egg')).toBeDefined()
    expect(Math.abs(pos(a,'egg',2)-pos(b,'egg',2))).toBeGreaterThan(.01)
    expect(signal(await trial({...p,pos:[0,0,0]}),'egg')).toBeUndefined()
    expect(()=>machineFrom(machine('Bad shell',[{...p,tune:{taper:30}}]))).toThrow(/Taper/)
  })
  it('rests on the two narrower handles of the rolling pin, drops between wide rails and rolls downhill',async()=>{
    const pin=part('rollingpin','pin',[0,.12,0])
    const rails=(z:number)=>[-1,1].map((s,i)=>platform('rail'+i,[0,0,s*z],.2,.12+pin.length*.286,.027))
    expect(pos(await trial(pin,...rails(.16)),'pin')).toBeCloseTo(.151,2)
    expect(pos(await trial(pin,...rails(.3)),'pin')).toBeCloseTo(.031,2)
    expect(pos(await trial(board(),{...pin,width:.187,pos:[-.3,.121,0]}),'pin',0)).toBeGreaterThan(.1)
  })
  it('retains a cube in the ladle and lets an off-centre drop fall past the rim',async()=>{
    const bowl=part('ladle','spoon',[0,0,0])
    const cube=part('ice','ice',[0,.293,0])
    const on=await trial(bowl,cube)
    expect(pos(on,'ice')).toBeGreaterThan(.19)
    expect(cues(on).some(c=>c.vessel==='ladle')).toBe(true)
    const off=await trial(bowl,{...cube,pos:[0,.293,.11]})
    expect(pos(off,'ice')).toBeLessThan(.02)
    expect(cues(off).some(c=>c.vessel==='ladle')).toBe(false)
    expect(placementProblem([{...bowl,height:.184}])).toMatch(/hook/)
  })
  it('wobbles when resting on the rim, but the same lid lies still when flat',async()=>{
    const lid=part('lid','lid',[0,0,0])
    expect(signal(await trial(lid),'lid')).toBeDefined()
    expect(signal(await trial({...lid,angle:0}),'lid')).toBeUndefined()
    const m=breakfastIsServed()
    expect(signal(await simulate({...m,parts:m.parts.filter(p=>p.id!=='lid')}),'mug')).toBeUndefined()
  },20000)
  it('only lifts the loaded carrier far enough when there is enough spring energy',async()=>{
    const m=breakfastIsServed()
    const full=await simulate(m)
    const weak=breakfastIsServed()
    weak.parts[0].tune!.rate=20
    const reset=await simulate(weak)
    expect(signal(reset,'toaster')).toBeDefined()
    expect(signal(reset,'mug')).toBeUndefined()
    const sequence=['toaster','ladle','lid','egg','mug'].map(id=>signal(full,id)!.t)
    expect(sequence).toEqual([...sequence].sort((a,b)=>a-b))
    expect(signal(full,'mug')!.b).toBe('egg')
    expect(Math.hypot(pos(full,'egg',0)-pos(full,'mug',0),pos(full,'egg',2)-pos(full,'mug',2))).toBeLessThan(.05)
    expect(pos(full,'egg')).toBeLessThan(.05)
    expect(cues(full).some(c=>c.vessel==='mug')).toBe(true)
    const cold=part('toaster','oven',[0,0,0],{tune:{preload:0}})
    expect(signal(await trial(cold),'oven')).toBeUndefined()
  },20000)
  it('seats toast inside the real rotated slot and transmits the push through successive contacts',async()=>{
    const oven=part('toaster','oven',[0,0,0],{yaw:1.55})
    const slice=part('toast','bread',[0,0,0])
    const fit=connection(slice,oven)!
    expect(fit.part.yaw).toBe(oven.yaw)
    expect(placementProblem([oven,fit.part])).toBeUndefined()
    expect(connection({...slice,length:.034},oven)!.problem).toMatch(/thinner/)
    expect(placementProblem([oven,{...fit.part,pos:[0,0,0]}])).toMatch(/overlap/)
    const m=breakfastIsServed(),t=await simulate(m)
    const pairs=t.hits.filter(h=>h.type==='impact').map(h=>[h.a,h.b].sort().join('-'))
    for(const pair of ['bread-toaster','bread-ladle','ladle-lid','egg-lid','egg-mug'])expect(pairs).toContain(pair)
    const missing=await simulate({...m,parts:m.parts.filter(p=>p.id!=='bread')})
    expect(signal(missing,'ladle')).toBeUndefined()
    expect(signal(missing,'mug')).toBeUndefined()
  },20000)
  it('sweeps the post with actual rotating wire hoops only after winding the whisk',async()=>{
    const whisk=part('whisk','p',[0,0,0])
    const rod=part('weight','w',[.0286,0,-.0165],{mass:.012,length:.015,height:.158})
    const turn=await trial(rod,whisk)
    expect(signal(turn,'p')).toBeDefined()
    expect(pos(turn,'w')).toBeLessThan(.023)
    expect(pos(await trial(rod,{...whisk,tune:{power:0}}),'w')).toBeGreaterThan(.07)
    expect(placementProblem([{...whisk,height:.13}])).toMatch(/whisk/)
  })
  it('carries loose food around the salad spinner with a finite pull',async()=>{
    const p=part('spinner','p',[0,0,0])
    const cube=part('ice','ice',[.048,.068,.04])
    const t=await trial(cube,p)
    expect(signal(t,'p')).toBeDefined()
    expect(pos(t,'ice',2)).toBeLessThan(0)
    const off=await trial(cube,{...p,tune:{turns:0}})
    expect(signal(off,'p')).toBeUndefined()
    expect(pos(off,'ice',2)).toBeGreaterThan(.03)
    const rested=await simulate(machine('Coast',[p],8))
    expect(pos(rested,'p',4,7)).toBeCloseTo(pos(rested,'p',4,8),2)
  },20000)
  it('lets ice slide down a gentle board that holds a high-friction cube',async()=>{
    const a=part('ice','ice',[-.3,.121,0])
    const low=await trial(board(),a)
    expect(pos(low,'ice',0)).toBeGreaterThan(.12)
    expect(signal(low,'ice')).toBeDefined()
    const high=await trial(board(),{...a,friction:1})
    expect(pos(high,'ice',0)).toBeLessThan(-.25)
    expect(signal(high,'ice')).toBeUndefined()
  })
  it('seats both roots of the mug handle in the outer glaze without breaching the inner wall',()=>{
    for(const length of [.054,.108,.13,.27])for(const height of [.046,.061,.092,.23]){
      const mug=part('mug','mug',[0,0,0],{length,height})
      const path=handle(mug),r=grip(mug)
      expect(path.every(([x])=>x-r>length*.444)).toBe(true)
      for(const [x,y] of [path[0],path[14]]){
        expect(x-r*1.14).toBeGreaterThan(length*.444)
        expect(x-r*1.14).toBeLessThan(length*.5)
        expect(Math.min(y,height-y)).toBeGreaterThan(r*1.14)
      }
    }
  })
  it('registers a catch inside the rotated mug only and gives the three vessels distinct impact resonances',async()=>{
    const p=part('mug','mug',[0,0,0],{yaw:1.2})
    const ball=connection(part('marble','ball',[0,0,0],{length:.027,mass:.018}),p)!.part
    const inside=await trial(ball,p)
    expect(signal(inside,'mug')!.b).toBe('ball')
    expect(pos(inside,'ball')).toBeLessThan(.04)
    const outside=await trial({...ball,pos:[.13,.14,0]},p)
    expect(signal(outside,'mug')).toBeUndefined()
    expect(cues(outside).some(c=>c.vessel==='mug')).toBe(false)
    const sounds=(['lid','mug','ladle'] as const).map(kind=>{
      const cue=auditionCue(part(kind,'vessel',[0,0,0]))!
      return Buffer.from(synthesize(cue,24000).buffer).toString('base64')
    })
    expect(new Set(sounds).size).toBe(3)
  })
})
