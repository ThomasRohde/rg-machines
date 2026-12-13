import {describe,expect,it} from 'vitest'
import type {Part,Take} from '../model'
import {part,machine} from '../collection/tools'
import {clockmaker} from '../collection/clock'
import {simulate} from '../physics/simulate'
import {machineFrom} from '../documents/format'
import {Editor} from '../documents/editor'
import {placementProblem,connection} from '../documents/placement'
import {quarter,shaft,slider,tau} from './gearing'
import {clock} from './clock'
import {orbit} from './clock-layout'
import {cues} from '../cinema/voices'

const sample=(t:Take,key:string,n:number,f:number)=>t.samples[(f*t.keys.length+t.keys.indexOf(key))*7+n]
function travel(t:Take,key:string,n=5){
  const turn=[0]
  for(let f=1;f<=Math.round(t.duration*t.fps);f++){
    const a=2*Math.atan2(sample(t,key,n,f),sample(t,key,6,f))
    const last=turn[f-1]
    turn.push(last+Math.atan2(Math.sin(a-last),Math.cos(a-last)))
  }
  return turn
}
function linear(t:Take,axis=0){
  return Array.from({length:t.duration*t.fps+1},(_,i)=>sample(t,'p:1',axis,i)-sample(t,'p:1',axis,0))
}
const signals=(t:Take,id='p')=>t.hits.filter(h=>h.a===id&&h.type==='signal')
const rig=(kind:keyof typeof clock,wind=4,tune:Record<string,number>={})=>{
  const motor=part('clockmotor','power',[-.27,0,-.165],{tune:{wind}})
  return machine('Bench test',[motor,part(kind,'p',[0,0,0],{ends:[shaft(motor),null],tune})],3)
}
async function run(kind:keyof typeof clock,wind=4,tune:Record<string,number>={}){
  const doc=machineFrom(rig(kind,wind,tune))
  expect(placementProblem(doc.parts)).toBeUndefined()
  return simulate(doc)
}
const last=(a:number[])=>a.at(-1)!
describe('Clock trains',()=>{
  it('reverses and gears down, and feels the load of the follower',async()=>{
    const a=await run('spur')
    const disconnected=await run('spur',4,{engaged:0})
    expect(last(travel(a,'p:1'))/last(travel(a,'p:0'))).toBeCloseTo(-16/24,2)
    expect(last(travel(disconnected,'p:1'))).toBeCloseTo(0,3)
    expect(last(travel(disconnected,'power:0'))).toBeGreaterThan(last(travel(a,'power:0')))
    expect(()=>machineFrom(rig('spur',4,{output:17.5}))).toThrow(/whole/)
  })
  it('turns the corner from Z to Y, with a different tooth count and direction',async()=>{
    const t=await run('bevel',-4,{input:22,output:14})
    expect(last(travel(t,'p:0'))).toBeLessThan(-5)
    expect(last(travel(t,'p:1',4))/last(travel(t,'p:0'))).toBeCloseTo(-22/14,2)
    expect(last(travel(await run('bevel',4,{engaged:0}),'p:1',4))).toBeCloseTo(0,4)
  })
  it('runs a rack to either end and stalls the input at the physical stop',async()=>{
    for(const direction of [-1,1]){
      const t=await run('rack',4*direction)
      expect(last(linear(t))).toBeCloseTo(.062*direction,3)
      expect(Math.abs(last(travel(t,'power:0')))).toBeLessThan(2.5)
    }
    expect(last(linear(await run('rack',0)))).toBeCloseTo(0,4)
  })
  it('raises the physical follower and lets it fall back onto the disc',async()=>{
    const t=await run('cam',5)
    const y=linear(t,1)
    expect(Math.max(...y)).toBeCloseTo(.033,2)
    expect(Math.min(...y.slice(y.indexOf(Math.max(...y))))).toBeLessThan(.008)
    expect(signals(t)).toHaveLength(1)
    expect(signals(await run('cam',0))).toHaveLength(0)
  })
  it('catches the reverse drive on the pawl, unless lifted',async()=>{
    const forward=await run('ratchet')
    expect(signals(forward).length).toBeGreaterThan(12)
    expect(cues(forward).filter(c=>c.signal==='ratchet').length).toBeGreaterThan(6)
    expect(Math.abs(last(travel(await run('ratchet',-4),'p:0')))).toBeLessThan(.05)
    expect(last(travel(await run('ratchet',-4,{engaged:0}),'p:0'))).toBeLessThan(-8)
  })
  it('dwells between slots, engages without a velocity jump and steps back in reverse',()=>{
    for(const n of [4,5,6]){
      const start=Math.PI-Math.acos(Math.sin(Math.PI/n))
      const q=(a:number)=>quarter(a,n)
      expect(q(start-.001).ratio).toBe(0)
      expect(q(start+.00001).ratio).toBeCloseTo(0,4)
      expect(q(Math.PI).position).toBeCloseTo(-Math.PI/n,6)
      expect(q(-tau).position).toBeCloseTo(tau/n,6)
      expect(q(tau+.12).position).toBeCloseTo(-tau/n,6)
      expect(q(tau+.12).ratio).toBe(0)
    }
  })
  it('matches the pocket to a marble and rejects an oversize one',()=>{
    const drive=part('geneva','drive',[0,0,0],{yaw:.72})
    const marble=part('marble','ball',[1,0,0],{length:.071})
    expect(connection(marble,drive)?.problem).toContain('mm')
    const ball=connection(marble,drive,true)!.part
    expect(ball.length).toBeCloseTo(orbit(drive).diameter,6)
    expect(placementProblem([drive,ball])).toBeUndefined()
    expect(placementProblem([drive,{...ball,pos:[0,drive.height,0]}])).toBeTruthy()
  })
  it('meters four balls at growing intervals, losing deliveries when wound less or put out of mesh',async()=>{
    const sampleRun=async(wind:number,engaged:number)=>{
      const m=clockmaker()
      m.parts.find(p=>p.kind==='clockmotor')!.tune!.wind=wind
      m.parts.find(p=>p.kind==='spur')!.tune!.engaged=engaged
      const t=await simulate(machineFrom(m))
      const times=t.keys.filter(k=>k.startsWith('ball')).map(k=>{
        const f=Array.from({length:t.duration*t.fps+1},(_,i)=>sample(t,k,1,i)).findIndex(y=>y<.133)
        if(f>=0)expect(sample(t,k,1,t.fps*t.duration)).toBeCloseTo(.021,2)
        return f/t.fps
      }).filter(t=>t>=0)
      return {t,times}
    }
    const {t,times}=await sampleRun(6,1)
    expect(signals(t,'index')).toHaveLength(4)
    expect(times).toHaveLength(4)
    expect(times[1]-times[0]).toBeGreaterThan(.42)
    for(const i of [2,3])expect(times[i]-times[i-1]).toBeGreaterThan(times[i-1]-times[i-2])
    expect((await sampleRun(2,1)).times).toHaveLength(1)
    expect((await sampleRun(6,0)).times).toHaveLength(0)
  },45000)
  it('coasts in the starting direction only when given energy',async()=>{
    for(const spin of [-75,0,120]){
      const t=await simulate(machine('Coast',[part('flywheel','rim',[0,0,0],{tune:{spin}})],2))
      const turns=travel(t,'rim:0')
      if(spin){
        expect(Math.sign(last(turns))).toBe(Math.sign(spin))
        expect(Math.abs(last(turns))).toBeGreaterThan(tau)
        expect(Math.abs(last(turns)-turns.at(-2)!)).toBeLessThan(Math.abs(turns[1]))
      }else expect(Math.abs(last(turns))).toBeLessThan(.0001)
    }
  })
  it('keeps the pin and slider one rod apart over a whole revolution',async()=>{
    const t=await run('crank')
    const angles=travel(t,'p:0'),x=linear(t)
    const p=t.machine.parts[1]
    expect(Math.max(...x)).toBeCloseTo(p.length,3)
    const errors=angles.map((a,i)=>Math.abs(x[i]-slider(a,p.length*.5,p.length*p.tune!.rod).position))
    expect(Math.max(...errors)).toBeLessThan(.004)
    expect(Math.max(...linear(await run('crank',0)))).toBeCloseTo(0,5)
  })
  it('ticks on alternating pallets and shortens the beat with a shorter pendulum',async()=>{
    const a=await run('escapement'),b=await run('escapement',4,{swing:114})
    expect(signals(a).length).toBeGreaterThanOrEqual(5)
    expect(signals(b).length).toBeGreaterThan(signals(a).length)
    const ticks=cues(a).filter(c=>c.signal==='escapement')
    expect(ticks[1].pitch).toBeGreaterThan(ticks[0].pitch)
    expect(signals(await run('escapement',-4))).toHaveLength(0)
  })
  it('slows as the spring relaxes, reverses and never starts without a wind',async()=>{
    for(const wind of [-2,0,2]){
      const t=await simulate(machine('Wind',[part('clockmotor','power',[0,0,0],{tune:{wind}})],6))
      const angle=travel(t,'power:0')
      if(!wind)expect(last(angle)).toBeCloseTo(0,5)
      else{
        expect(last(angle)/tau/wind).toBeGreaterThan(.78)
        expect(last(angle)/tau/wind).toBeLessThanOrEqual(1.01)
        expect(Math.abs(last(angle)-angle.at(-61)!)).toBeLessThan(Math.abs(angle[60]))
      }
    }
  })
  it('rewires copies as a unit and rejects loops, stale parts and arbitrary shaft positions',()=>{
    const editor=new Editor(machineFrom(rig('spur')))
    editor.select('p')
    editor.duplicate()
    expect(editor.primary!.ends![0]).toBeNull()
    editor.undo()
    editor.select('power')
    editor.select('p',true)
    editor.group()
    editor.duplicate()
    const pair=editor.selected.find(p=>p.kind==='spur')!
    const drive=editor.selected.find(p=>p.kind==='clockmotor')!
    expect(pair.ends![0]!.part).toBe(drive.id)
    editor.turn(.24)
    expect(machineFrom(editor.doc).parts).toHaveLength(4)
    editor.select('power',false,true)
    editor.remove()
    expect(editor.doc.parts.find(p=>p.id==='p')!.ends![0]).toBeNull()
    editor.undo()
    expect(editor.doc.parts.find(p=>p.id==='p')!.ends![0]!.part).toBe('power')
    const check=(f:(a:Part,b:Part)=>void)=>{
      const m=rig('spur')
      f(m.parts[0],m.parts[1])
      return ()=>machineFrom(m)
    }
    expect(check((_,b)=>{b.ends![0]=shaft(b)})).toThrow(/own input/)
    expect(check((_,b)=>{b.ends![0]!.part='gone'})).toThrow(/output axle/)
    expect(check((_,b)=>{b.ends![0]!.local[2]=.04})).toThrow(/output axle/)
    const m=clockmaker()
    m.parts[1].ends![0]=shaft(m.parts[4])
    expect(()=>machineFrom(m)).toThrow(/own input/)
  })
})
