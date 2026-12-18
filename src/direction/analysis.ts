import type { Hit, Take } from '../model.ts'
import { distance, timeline, type Beat } from '../cinema/timeline.ts'
import { makeTiming, type Ramp } from './time.ts'
import type { Action, Preferences, Style } from './types.ts'

/** Treat contacts as evidence of transfers, not as camera commands. In particular
 * a settling contact with the floor does not become a new protagonist. */
function transfers(take:Take):Action[] {
  const parts=new Map(take.machine.parts.map(p=>[p.id,p]))
  const ids=new Map<string,number[]>()
  for (const [i,key] of take.keys.entries()) {
    const id=key.slice(0,key.lastIndexOf(':'))
    if(!ids.has(id))ids.set(id,[])
    ids.get(id)!.push(i)
  }
  // Estimate incident motion, including a rotation around a fixed pivot.
  function motion(id:string,t:number) {
    const tick=Math.min(Math.round(take.duration*take.fps),Math.round(t*take.fps))
    const previous=Math.max(0,tick-Math.ceil(.045*take.fps))
    let max=0
    const values=take.samples
    for(const idKey of ids.get(id)??[]){
      const a=7*(previous*take.keys.length+idKey),b=7*(tick*take.keys.length+idKey)
      const dot=Math.abs(values[a+3]*values[b+3]+values[a+4]*values[b+4]+values[a+5]*values[b+5]+values[a+6]*values[b+6])
      max=Math.max(max,Math.hypot(values[b]-values[a],values[b+1]-values[a+1],values[b+2]-values[a+2])+
        Math.sqrt(Math.max(0,1-dot*dot))*Math.min(.4,parts.get(id)!.length))
    }
    return max
  }
  const seen=new Map<string,number>(), list:Action[]=[]
  const hits=take.hits.map((h,event)=>({h,event})).sort((a,b)=>a.h.t-b.h.t)
  for(const {h,event} of hits){
    const {t,a,b,type}=h
    if(type==='roll'||!parts.has(a)||t>take.duration)continue
    const impact=type==='impact', musical=type==='bell'||type==='chime'
    if(impact && (a===b||!b||t<.035||!ids.has(a)||!ids.has(b)))continue
    const pair=type+' '+[a,b].sort().join(' ')
    if((seen.get(pair)??-Infinity)+(musical?.18:impact?.69:.64)>t)continue
    seen.set(pair,t)
    let subject=a,receiver=b&&b!==a&&parts.has(b)?b:undefined
    if(impact && receiver && motion(receiver,t)>motion(subject,t)) [subject,receiver]=[receiver,subject]
    const first=parts.get(subject)!,other=parts.get(receiver??'')
    const label=other?first.name+' → '+other.name:first.name
    list.push({t,end:t,label:label.slice(0,80),subject,receiver,event,importance:musical?.99:impact?.63:.51,
      reason:musical?'Let the strike land and the note ring.':impact?'Frame the incoming object together with its receiver.':
        'Reveal the mechanism as it activates.'})
  }
  // A light trigger that passes motion on to several other mechanisms can
  // be more informative than a hard isolated collision.
  const next=new Map<string,Action>()
  for(let i=list.length-1;i>=0;i--){
    const cue=list[i], successor=cue.receiver&&next.get(cue.receiver)
    if(successor&&successor.t-cue.t<1.6){
      cue.importance=Math.min(.98,cue.importance+.2*successor.importance+(successor.t-cue.t<.3?.16:0))
      cue.reason='Show the transfer before '+(parts.get(successor.subject)?.name??'the receiver')+' acts in '+
        (successor.t-cue.t).toFixed(2)+' s.'
    }
    next.set(cue.subject,cue)
    if(i && cue.t-list[i-1].t<.2)cue.importance=Math.min(1,cue.importance+.08)
    const companions=new Set<string>()
    for(let j=Math.max(0,i-8);j<Math.min(list.length,i+9);j++)if(Math.abs(list[j].t-cue.t)<.12){
      const other=list[j]
      for(const id of [other.subject,other.receiver])if(id && id!==cue.subject&&id!==cue.receiver) companions.add(id)
    }
    if(companions.size)cue.companions=[...companions].slice(0,6)
    cue.end=Math.min(take.duration, Math.max(cue.t,Math.min(cue.t+.5,list[i+1]?.t??take.duration)))
  }
  return list.sort((a,b)=>b.importance-a.importance).slice(0,192).sort((a,b)=>a.t-b.t)
}

export function actionsFor(take:Take,beats:Beat[]):Action[] {
  const actions=transfers(take)
  for(const [i,b] of beats.entries()){
    if(!b.points[0]?.subject)continue
    const subject=b.points[0].subject
    const receiver=b.points.find(f=>f.subject!==subject)?.subject??b.destination?.[0]?.subject
    const companions=[...new Set(b.companions?.map(f=>f.subject))].filter(id=>id!==subject)
    const drop=b.kind==='drop', loop=b.kind==='loop'||b.kind==='spiral'
    const finale=i===beats.length-1
    // A chapter begins on the approach. Only the exact physical transfer
    // above carries an event index for snapping the playhead.
    actions.push({t:b.t,end:b.end,subject,receiver,label:b.label,companions:companions.slice(0,6),
      importance:finale?.94:drop||loop?.86:receiver?.72:i?.44:.68,
      reason:drop?'Anticipate the descent and stay through the landing.':
        loop?'Hold the whole curve until the rider clears it.':
        !i?'Establish the setting and show the release.':
        finale?'Hold the outcome, then draw back to show its context.':
        receiver?'Move attention from the approach to the receiving mechanism.':
        distance(b.points[0].p,b.points.at(-1)!.p)>b.points[0].radius*3?'Lead the movement and leave room for its destination.':
        'Hold the composition while the mechanism completes its action.'})
  }
  return actions.sort((a,b)=>a.t-b.t||b.end-a.end).slice(0,512)
}

export function analyzeTake(take:Take) { return actionsFor(take,timeline(take)) }

interface Accent extends Ramp { priority:number }

/** Find the fast part of a descent instead of stretching its long approach.
 * Treat a wave of dominoes as one exchange, including the last quick linkage. */
function accents(take:Take,beats:Beat[],actions:Action[],one:boolean) {
  const windows:Accent[]=[]
  function add(from:number,to:number,speed:number,ramp:number,priority:number) {
    from=Math.max(0,from)
    to=Math.min(take.duration,to)
    if(to-from>.032)windows.push({from,to,speed,ramp,priority})
  }
  for(const [i,b] of beats.entries()) {
    if(b.kind==='drop'){
      const path=b.points.filter(f=>!f.contact)
      const fast=path.filter((p,j)=>j&&(path[j-1].p[1]-p.p[1])>.48*(p.t-path[j-1].t))
      if(fast.length)add(fast[0].t-.36,fast.at(-1)!.t+.27,one?.32:.44,.21,.9)
    }
    if(b.kind==='loop'||b.kind==='spiral'){
      const t=b.arrival??b.thumbnail
      add(t-.41,t+.4,.51,.19,.81)
    }
    if(b.kind==='domino'){
      const from=b.arrival??b.t
      const end=beats.slice(i+1).find(p=>p.kind!=='domino')?.arrival??b.end
      add(from-.26,Math.min(from+1.6,end+.21),.405,.175,.94)
    }
    if(one && i>0){
      const last=beats[i-1].points.at(-1)!, first=b.points[0]
      // Leave space for a travelling camera to hand over between distant
      // stations that are not physically joined by the moving subject.
      const gap=distance(last.p,first.p)/Math.max(.05,last.radius+first.radius)
      if(gap>1.8)add(b.t-.41,b.t+.31,Math.max(.42,.85/gap+.2),.2,.72)
    }
  }
  // A distant mechanism may still be rattling while the story has moved
  // elsewhere. Retiming that noise would interrupt the active subject.
  const leads=beats.map(b=>new Set(b.points.concat(b.companions??[]).map(f=>f.subject)))
  const selected=actions.filter(a=>a.event!==undefined&&a.t===take.hits[a.event].t&&
    beats.some((b,i)=>b.t<=a.t+.21&&b.end>=a.t-.22&&
      (leads[i].has(a.subject)||a.receiver&&leads[i].has(a.receiver))))
  const hit=(a:Action):Hit=>take.hits[a.event!]
  const kinds=new Map(take.machine.parts.map(p=>[p.id,p.kind]))
  for(const [i,a] of selected.entries()){
    const current=hit(a)
    const prev=selected[i-1]
    if(current.type==='bell'||current.type==='chime'){
      // Get back to natural speed on the resonance, after the contact.
      const from=prev && a.t-prev.t<.36?prev.t:a.t-.11
      add(from-.22,a.t+.148,.205,.135,1)
    }else if(current.type==='impact'){
      if(kinds.get(a.receiver??'')==='domino')continue
      if(a.importance>.78)add(a.t-.173,a.t+.187,.31,.11,.86)
      else if(kinds.get(a.receiver??'')==='pendulum'||a.importance>.6)
        add(a.t-.22,a.t+.25,.505,.15,.68)
    }else if(current.type==='signal' && (a.importance>.72 || a.companions?.length)){
      add(a.t-.19,a.t+.22,.59,.126,.52)
    }
  }
  return windows.sort((a,b)=>b.priority-a.priority).slice(0,96)
}

export function pacing(take:Take,beats:Beat[],actions:Action[],style:Style,p:Preferences) {
  if(style==='Documentary'||p.slow===0)return makeTiming(take.duration)
  const one=style==='One Take', show=style==='Spectacular'
  const candidates=accents(take,beats,actions,one)
  // Prefer one readable flourish to time-dilating a whole mechanical score.
  const budget=Math.min(11, (take.duration*(show?.53:one?.30:.26)+.76)*p.slow/.65*(1.3-.6*p.pace))
  const strength=p.slow/.65*(1.22-.44*p.pace)*(show?1.32:1)
  const chosen:Ramp[]=[]
  let timing=makeTiming(take.duration)
  for(const candidate of candidates) {
    const speed=Math.max(.15,1/(1+(1/candidate.speed-1)*strength))
    const ramp={...candidate,speed}
    const next=makeTiming(take.duration,chosen.concat(ramp))
    if(next.duration-take.duration>budget+.001) {
      // At most one partial accent. Omit a nearly imperceptible squeeze.
      const fraction=(budget+take.duration-timing.duration)/(next.duration-timing.duration)
      if(fraction>.16){
        ramp.speed=1/(1+(1/speed-1)*fraction)
        timing=makeTiming(take.duration,chosen.concat(ramp))
      }
      break
    }
    chosen.push(ramp)
    timing=next
    if(chosen.length>=24)break
  }
  return timing
}
