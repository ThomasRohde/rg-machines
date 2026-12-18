import type { Take, V3 } from '../model.ts'
import { distance, mix, timeline, type Beat, type Focus } from '../cinema/timeline.ts'
import { sample } from '../cinema/editing.ts'
import { ease } from '../cinema/framing.ts'
import { add, diff, times } from '../props/skin.ts'
import { clamp, filmAt, takeAt } from './time.ts'
import type { Timing, Preferences } from './types.ts'

export interface Moment {
  t:number
  take:number
  beat:Beat
  focus:Focus
  target:V3
  rider:boolean
  coverage:Focus[]
  distance:number
  yaw:number
  tilt:number
}

/** Contact points belong in the picture but do not steer it. Keep the
 * leading subject aligned to the recorded track between chapter samples. */
export function performancePath(take:Take,beats:Beat[]=timeline(take)) {
  const poses=take
  const riders=new Map<string,number>()
  for(const p of take.machine.parts) if(['marble','pingpong','egg','roller'].includes(p.kind)) {
    const index=poses.keys.indexOf(p.id+':0')
    if(index>=0)riders.set(p.id,index)
  }
  const route=beats.map(b=>{
    const leg=b.points.filter(f=>!f.contact)
    const points=leg.length?leg:b.points
    return {beat:b,points,contacts:b.points.filter(f=>f.contact),companions:b.companions??[]}
  })
  return (t:number)=>{
    const leg=route.findLast(r=>r.beat.t<=t)??route[0]
    const focus=sample(leg.points,t)
    const index=riders.get(focus.subject)
    if(index!==undefined && Math.abs(t-focus.t)<.06){
      const offset=clamp(t*poses.fps,0,Math.round(poses.duration*poses.fps))
      const frame=Math.floor(offset),stride=7*poses.keys.length
      const k=frame*stride+index*7
      const p=[0,1,2].map(j=>{
        const v=poses.samples[k+j]
        return v+((poses.samples[k+stride+j]??v)-v)*(offset-frame)
      }) as V3
      if(distance(p,focus.p)<focus.radius*2.7)return {...leg,focus:{...focus,t,p}}
    }
    return {...leg,focus}
  }
}

/** Compact support keeps each smoothing pass linear in the length of the
 * movie. Padding with the end values eases the dolly out of and into rest. */
export function smooth<T>(values:T[],i:number,radius:number,read:(v:T)=>V3,lead=0) {
  const extent=Math.max(1,Math.ceil(radius))
  const start=Math.floor(i+lead)-extent,end=Math.ceil(i+lead)+extent
  let sum:V3=[0,0,0],total=0
  for(let j=start;j<=end;j++){
    const u=(j-i-lead)/radius
    if(Math.abs(u)>=1)continue
    const weight=(1-u*u)**3
    sum=add(sum,read(values[clamp(j,0,values.length-1)]),weight)
    total+=weight
  }
  return total>0?times(sum,1/total):read(values[clamp(Math.round(i),0,values.length-1)])
}

function centre(points:Focus[]):V3{
  const min:V3=[Infinity,Infinity,Infinity],max:V3=[-Infinity,-Infinity,-Infinity]
  for(const {p} of points)for(let k=0;k<3;k++){
    min[k]=Math.min(min[k],p[k])
    max[k]=Math.max(max[k],p[k])
  }
  return mix(min,max,.5)
}

export function moments(take:Take,beats:Beat[],timing:Timing,p:Preferences) {
  const path=performancePath(take,beats)
  const count=Math.max(2,Math.ceil(timing.duration*30)),dt=timing.duration/count
  const room=take.machine.space==='room'
  const parts=new Map(take.machine.parts.map(part=>[part.id,part]))
  const frames=Array.from({length:count+1},(_,i)=>{
    const t=i===count?timing.duration:i*dt,at=takeAt(timing,t)
    return {t,at,...path(at)}
  })
  const at=(i:number,delta:number)=>frames[clamp(i+Math.round(delta/dt),0,count)]
  const still=beats.length===1&&beats[0].kind==='wide'&&beats[0].points[0].t===beats[0].points.at(-1)!.t
  const closing=beats.at(-1)!
  const curtain=filmAt(timing,closing.arrival??closing.t)
  const anchor=new Map<Beat,{centre:V3;extent:Focus[]}>()
  for(const b of beats){
    if(still||b.kind==='loop'||b.kind==='spiral'){
      const all=b.points.concat(b.companions??[])
      const step=Math.max(1,Math.floor(all.length/64))
      const extent=all.filter((_,index)=>index%step===0||index===all.length-1)
      anchor.set(b,{centre:centre(all),extent})
    }
  }
  const lead=.095+.045*p.energy
  const radius=(.8-.26*p.energy)/dt
  const scale=1.19-.38*p.intimacy
  const result:Moment[]=frames.map(({t,at:time,beat,focus,contacts,companions},i)=>{
    const part=parts.get(focus.subject)
    const rolling=part&&['marble','pingpong','roller','egg'].includes(part.kind)
    const row=part?.kind==='domino',dropping=beat.kind==='drop'
    const behind=at(i,-.31),ahead=at(i,.31)
    const travel=diff(ahead.focus.p,behind.focus.p)
    const speed=Math.hypot(...travel)/.62
    const direction=Math.tanh(travel[0]*9)
    // Let a fast subject move within the frame. Vertical motion needs less
    // lead, especially on the rebound at the bottom of a drop.
    let target=smooth(frames,i,radius,v=>v.focus.p,(row?.182:dropping?.054:lead)/dt)
    let yaw=-(.41+.34*p.energy)*direction
    let tilt=dropping?.413:row?.291:rolling?.625:.354
    const coverage:Focus[]=[focus]
    for(const delta of [-.126,.096,.222])coverage.push(at(i,delta).focus)
    for(const f of contacts)if(Math.abs(f.t-time)<.05)coverage.push(f)
    for(const f of companions)if(Math.abs(f.t-time)<.033)coverage.push(f)
    const lock=anchor.get(beat)
    if(lock){
      target=lock.centre
      coverage.push(...lock.extent)
      yaw=still?-.27:-.17
      tilt=still?.53:beat.kind==='loop'?.24:.56
    }
    if(beat.kind==='curtains'||beat.kind==='sign'||beat.kind==='clapper'){
      yaw=part?Math.atan(Math.tan(part.yaw)):0
      tilt=.122
    }
    if(dropping)yaw*=.28
    if(beat.kind==='relay'){
      const pull=ease((time-beat.t+.35)/1.56)
      yaw*=1+.57*pull
      tilt-=.179*pull
    }
    if(beat.kind==='pendulum'&&rolling){
      // Give the waiting bob some air before it moves.
      const gate=take.hits.find(h=>h.t===beat.arrival)
      if(gate){
        const receiver=parts.get(gate.a===focus.subject?gate.b:gate.a)
        const height=receiver?.height??.1
        const rise:V3=[gate.pos[0],gate.pos[1]+.41*height,gate.pos[2]]
        target=mix(target,rise,.36)
        coverage.push({p:rise,t:time,radius:.52*height,subject:receiver?.id??focus.subject})
      }
    }
    let distance=rolling?Math.max(.155,focus.radius*(room?22:14.8)):Math.max(.18,focus.radius*5.1)
    if(row)distance=Math.max(distance,part.height*4.85,room?.5:.355)
    if(rolling){
      const opening=ease(t/Math.min(2.6,.39*timing.duration))
      const reveal=room&&beat.kind==='wide'?1+.74*opening:1
      distance*=(.57+.43*opening)*reveal
      distance=Math.max(distance,speed*(.69-.19*p.energy))
      // Establish the long axis from just behind the marble.
      const entry=ease(t/1.94)
      yaw=entry*yaw+(1-entry)*(-.96*Math.sign(travel[0]||1))
      tilt=entry*tilt+(1-entry)*.315
    }
    if(beat===closing&&!still&&timing.duration-curtain>.58){
      // Stay with the physical outcome before the final slow withdrawal.
      const pull=ease((t-Math.max(curtain+.14,timing.duration-2.34))/Math.min(2.34,timing.duration-curtain-.14))
      distance*=1+.61*pull
      yaw-=.32*pull
      tilt+=.09*pull
      if(part?.kind==='bell'){
        const strike=take.hits.find(h=>h.t===beat.arrival&&h.type==='bell')
        if(strike)target=mix(target,strike.pos,.31+.19*pull)
      }
    }
    return {t,take:time,beat,focus,target,rider:!!rolling||part?.kind==='duck',coverage,distance:distance*scale,yaw,tilt}
  })
  // Dampen the offset into a waiting mechanism and any hard change of beat.
  const targets=result.map((_,i)=>smooth(result,i,.29/dt,m=>m.target))
  result.forEach((v,i)=>{v.target=targets[i]})
  return result
}
