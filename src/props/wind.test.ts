import {describe,expect,it} from 'vitest'
import type {Part,Take} from '../model'
import {part,machine} from '../collection/tools'
import {makeAWish} from '../collection/wish'
import {gust} from '../collection/wind'
import {simulate} from '../physics/simulate'
import {machineFrom,movers} from '../documents/format'
import {placementProblem} from '../documents/placement'
import {cues,synthesize} from '../cinema/voices'
import {balloonVolume,bladeCount,shellInertia} from './wind-layout'

const sample=(t:Take,id:string,f:number,n=0,j=0)=>t.samples[(f*t.keys.length+t.keys.indexOf(id+':'+j))*7+n]
const end=(t:Take,id:string,n=0)=>sample(t,id,Math.round(t.fps*t.duration),n)
const fired=(t:Take,key:string)=>t.hits.find(h=>h.a===key&&h.type==='signal')
const caught=(t:Take)=>t.hits.some(h=>h.type==='chime'&&[h.a,h.b].includes('chute'))
const origin:[number,number,number]=[0,0,0]
// The unmodified 768-tick wind machine is a read-only control. Run
// every mutation on a fresh machine, independent of test order.
let control:Promise<Take>|undefined
const run=(edit?:(ps:Part[])=>void)=>{
  if(!edit)return control??=simulate(machineFrom(gust()))
  const doc=gust()
  edit(doc.parts)
  return simulate(machineFrom(doc))
}
const breeze=async (target:Part,energy=70,h=.17)=>{
  const fan=part('fan','wind',[-.27,0,0],{height:h,tune:{energy}})
  const doc=machineFrom(machine('Wind tunnel',[fan,target],2))
  expect(placementProblem(doc.parts)).toBeUndefined()
  return simulate(doc)
}
describe('Air and aerodynamics',()=>{
  it('keeps new parts independent, including their energy and connection state',()=>{
    const a=gust(),b=gust()
    a.parts[0].tune!.energy=0
    expect(b.parts[0].tune!.energy).toBeGreaterThan(0)
    expect(gust().parts[0].tune!.energy).toBe(b.parts[0].tune!.energy)
    const cord=part('cord','a',origin)
    cord.ends![1]={part:'fan',body:'base',local:origin}
    expect(part('cord','b',origin).ends).toEqual([null,null])
    expect(movers(a)).toBe(1+bladeCount+3+1+1)
    expect(()=>machineFrom({...a,parts:[{...a.parts[0],tune:{speed:620,energy:-1}}]})).toThrow(/Battery/)
  })
  it('spends stored energy on acceleration and loses speed on a nearly empty cell',async()=>{
    const a=await run(),b=await run(ps=>{ps[0].tune!.energy=.24})
    const rotation=(t:Take,f:number)=>2*Math.atan2(sample(t,'fan',f,3),sample(t,'fan',f,6))
    const speed=(t:Take,f=182)=>{
      const s=rotation(t,f)-rotation(t,f-1)
      return 60*Math.abs(Math.atan2(Math.sin(s),Math.cos(s)))
    }
    expect(fired(b,'fan')).toBeTruthy()
    expect(speed(a)).toBeGreaterThan(40)
    expect(speed(b)).toBeLessThan(speed(a)*.1)
    expect(speed(b)).toBeLessThan(speed(b,15)*.25)
    expect(caught(a)).toBe(true)
    expect(caught(b)).toBe(false)
    expect(fired(await run(ps=>{ps[0].tune!.speed=0}),'fan')).toBeUndefined()
  },15000)
  it('uses the moving vanes to steer a jet to the cart or only to the reed',async()=>{
    const aim=await run(),flat=await run(ps=>{ps[1].tune!.opening=90}),shut=await run(ps=>{ps[1].tune!.opening=0})
    for(let i=0;i<bladeCount;i++){
      expect(sample(aim,'screen',60,4,i)).toBeCloseTo(Math.sin(31*Math.PI/180),2)
      expect(sample(shut,'screen',60,4,i)).toBeCloseTo(0,5)
    }
    expect(fired(flat,'reed')).toBeDefined()
    expect(fired(flat,'pull')).toBeUndefined()
    expect(fired(shut,'reed')).toBeUndefined()
    expect(caught(flat)).toBe(false)
    const chain=['screen','reed','sail','pull','catch','chute'].map(s=>fired(aim,s)!.t)
    expect(chain).toEqual([...chain].sort((a,b)=>a-b))
    expect(aim.hits.find(h=>h.type==='chime')!.t).toBeGreaterThan(chain.at(-1)!)
  },15000)
  it('shields a wick from both a continuous draft and a bellows puff',async()=>{
    const candle=part('candle','p',origin,{height:.126})
    expect(fired(await breeze(candle,70,.124),'p')).toBeDefined()
    expect(fired(await breeze(candle,0,.124),'p')).toBeUndefined()
    const wish=makeAWish()
    const a=await simulate(wish)
    expect(fired(a,'candle')).toBeTruthy()
    wish.parts.push(part('shutter','blind',[.151,0,-.03],{height:.15,length:.132,tune:{opening:0}}))
    expect(placementProblem(wish.parts)).toBeUndefined()
    const b=await simulate(wish)
    expect(fired(b,'pump')).toBeDefined()
    expect(fired(b,'party')).toBeDefined()
    expect(fired(b,'candle')).toBeUndefined()
  })
  it('rolls on two real axles, waits on a still board and loses drive when furled',async()=>{
    for(const yaw of [0,.78,-.48,1.57]){
      const cart=part('sailcart','p',origin,{yaw})
      const t=await simulate(machine('Level board',[cart],4))
      expect(Math.hypot(end(t,'p',0),end(t,'p',2))).toBeLessThan(.0005)
    }
    const a=await run(),b=await run(ps=>{ps[3].tune!.area=0})
    expect(end(a,'sail')).toBeGreaterThan(.1)
    expect(Math.abs(sample(a,'sail',30,5,1))).toBeGreaterThan(.4)
    expect(end(b,'sail')).toBeCloseTo(-.051,3)
    expect(caught(b)).toBe(false)
  },15000)
  it('lifts the tapered windsock only with air against its mouth',async()=>{
    const sock=part('windsock','p',origin)
    const a=await breeze(sock),b=await breeze(sock,0)
    expect(fired(a,'p')).toBeDefined()
    expect(end(a,'p',5)).toBeGreaterThan(-.5)
    expect(end(b,'p',5)).toBeLessThan(-.69)
  })
  it('turns the weather vane into the breeze',async()=>{
    const vane=part('vane','p',origin,{yaw:.8})
    expect(Math.abs(end(await breeze(vane),'p',4))).toBeLessThan(.18)
    expect(end(await breeze(vane,0),'p',4)).toBeCloseTo(Math.sin(.4),3)
  })
  it('lets a long reed sing lower and falls silent below its breath threshold',async()=>{
    const pipe=(length:number,threshold=2.2)=>breeze(part('whistle','p',origin,{length,tune:{threshold}}))
    const note=(t:Take)=>cues(t).find(c=>c.signal==='whistle')
    const a=note(await pipe(.074)),b=note(await pipe(.104))
    expect(a!.pitch).toBeGreaterThan(b!.pitch)
    expect(synthesize(a!,24000).some(x=>Math.abs(x)>.01)).toBe(true)
    expect(note(await pipe(.104,12))).toBeUndefined()
  })
  it('accounts for the gas mass as well as the volume it displaces',async()=>{
    const rise=(density:number)=>{
      const p=part('balloon','p',origin,{tune:{density}})
      expect(balloonVolume(p)).toBeCloseTo(.001663,5)
      return simulate(machine('Float',[p],1))
    }
    expect(end(await rise(.18),'p',1)).toBeGreaterThan(.46)
    expect(end(await rise(1.2),'p',1)).toBeLessThan(.09)
  })
  it('gives a thin-walled ball the expected moment of inertia and lets air roll it away',async()=>{
    const p=part('pingpong','p',origin,{length:.047})
    expect(shellInertia(p)[0]).toBeCloseTo(2*p.mass*(p.length*.5)**2/3,12)
    const t=await breeze(p,70,.124)
    expect(end(t,'p')).toBeGreaterThan(.24)
    expect(end(await breeze(p,0,.124),'p')).toBeCloseTo(0,4)
    expect(end(await breeze(part('marble','p',origin,{length:.047}),70,.124),'p')).toBeCloseTo(0,4)
  })
  it('slows a fall, loses drag when vented, and can hang at rest from a closed bolt',async()=>{
    const drop=(vent:number)=>simulate(machine('Fall',[part('parachute','p',[0,.57,0],{tune:{vent}})],2))
    expect(sample(await drop(5),'p',20,1)).toBeGreaterThan(sample(await drop(90),'p',20,1)+.14)
    const stay=await run(ps=>{ps.splice(6,1)})
    expect(end(stay,'chute',1)).toBeCloseTo(sample(stay,'chute',0,1),2)
    expect(caught(stay)).toBe(false)
    expect(end(await run(),'chute',1)).toBeCloseTo(.028,2)
  },15000)
  it('trades height for glide distance with an authored initial throw',async()=>{
    const fly=(start:number,trim=9)=>simulate(machine('Glide',[part('glider','p',[0,.57,0],{tune:{start,trim}})],1,'room'))
    const a=await fly(2.54),b=await fly(0),c=await fly(2.54,-8)
    expect(sample(a,'p',20)).toBeGreaterThan(.7)
    expect(sample(a,'p',20,1)).toBeGreaterThan(sample(c,'p',20,1)+.09)
    expect(end(b,'p')).toBeLessThan(.15)
    expect(fired(b,'p')).toBeUndefined()
  })
})
