import type { Hit, Part } from '../model'
import { diagnostics } from '../diagnostics'
import { music, noteHz } from '../props/music'
import { barFrequency } from '../physics/chime'
import { indexOf, position, type Recording } from './report'
import { rounded } from './motion'

export function actor(hit:Hit,parts:Map<string,Part>) {
  if(hit.type==='signal')return hit.a
  if(hit.type==='bell'||hit.type==='chime')return parts.get(hit.a)?.kind===hit.type?hit.a:hit.b
}

export function pitch(hit:Hit,p?:Part) {
  if(!p)return
  if(hit.type==='chime')return barFrequency(p)
  if(hit.type!=='signal')return
  if(hit.note!==undefined)return noteHz(p,hit.note)
  if(p.kind!=='musicbox'&&p.kind!=='kalimba'&&p.tune?.pitch)return p.tune.pitch
}

export function timeline({take,takeId}:Recording) {
  const {events,action}=diagnostics(take)
  const parts=new Map(take.machine.parts.map(p=>[p.id,p]))
  function describe(h:Hit,i:number) {
    const actorId=actor(h,parts)
    const hz=pitch(h,actorId?parts.get(actorId):undefined)
    return {eventId:takeId+':'+i,type:h.type,timeSeconds:h.t,action:action(h),actorId,a:h.a,b:h.b,
      positionMm:position(h.pos),...(h.type==='signal'?{triggerId:h.b||null,magnitude:h.impulse,result:h.result}:
        {impulseNs:h.impulse}),...(hz!==undefined&&{noteIndex:h.note,nominalHz:rounded(hz)})}
  }
  function locate(eventId:string) {
    const i=indexOf(eventId,takeId,events.length)
    if(i===-1)throw new Error('Use an eventId from rg_query_events for this take.')
    return i
  }
  return {events,describe,locate,parts}
}

export function query(r:Recording,a:{
  partIds?:string[];participant?:'either'|'actor'|'both';type?:Hit['type']|'outcome'|'music'
  fromSeconds?:number;toSeconds?:number;offset?:number;limit?:number;eventId?:string;minImpulseNs?:number
}) {
  const {events,describe,locate,parts}=timeline(r)
  const {partIds,participant='either',type,fromSeconds=0,toSeconds=r.take.duration+.001,offset=0,limit=16}=a
  if(a.eventId&&Object.keys(a).some(k=>k!=='takeId'&&k!=='eventId'))throw new Error('Use eventId without other filters.')
  if(fromSeconds>toSeconds||toSeconds>r.take.duration+.001)throw new Error('Filter within 0 to '+r.take.duration+' s.')
  if(participant==='both'&&partIds?.length!==2)throw new Error('Use both with two different partIds.')
  const matches:number[]=[]
  if(a.eventId)matches.push(locate(a.eventId))
  else events.forEach((h,i)=>{
    if(h.t<fromSeconds||h.t>toSeconds)return
    if(a.minImpulseNs!==undefined&&(h.type==='signal'||h.impulse<a.minImpulseNs))return
    const id=actor(h,parts)
    if(type==='outcome'&&!id)return
    if(type==='music'&&(!id||!(h.type==='bell'||h.type==='chime'||Object.hasOwn(music,parts.get(id)!.kind))))return
    if(type&&type!=='outcome'&&type!=='music'&&h.type!==type)return
    if(partIds){
      if(participant==='both'&&(h.a===h.b||!partIds.includes(h.a)||!partIds.includes(h.b)))return
      if(participant==='actor'?(!id||!partIds.includes(id)):!partIds.includes(h.a)&&!partIds.includes(h.b))return
    }
    matches.push(i)
  })
  return {takeId:r.takeId,source:r.source,total:matches.length,nextOffset:offset+limit<matches.length?offset+limit:null,
    events:matches.slice(offset,offset+limit).map(i=>describe(events[i],i)),
    basis:'Recorded events, excluding rolling audio. Signals have actor and optional trigger. Contact pairs are unordered. Position and impulse can be solver estimates. Signal magnitude is mechanism-specific. Pitch is calculated from tuning.'}
}

/** Follow shared participants in recording order. An undirected contact is not proof of cause. */
export function trace(r:Recording,direction:'forward'|'backward',eventId?:string,partId?:string,limit=12) {
  const {events,describe,locate,parts}=timeline(r)
  const step=direction==='forward'?1:-1
  if(!!eventId===!!partId)throw new Error('Choose exactly one partId or eventId to trace.')
  const touches=(h:Hit)=>h.a===partId||h.b===partId
  const outcome=(h:Hit)=>actor(h,parts)===partId
  let index=eventId?locate(eventId):step>0?events.findIndex(touches):events.findLastIndex(outcome)
  if(index<0&&step<0)index=events.findLastIndex(touches)
  if(index<0)return {takeId:r.takeId,steps:[],limitation:'No event for this part. Inspect rg_get_trajectory or rg_diagnose_machine.'}
  const frontier=new Map<string,number>(),seen=new Set<string>()
  const steps=[]
  let truncated=false
  for(let i=index;i>=0&&i<events.length;i+=step){
    const h=events[i],signal=h.type==='signal'
    const ids=[h.a,h.b].filter(Boolean)
    const via=ids.find(id=>frontier.has(id))
    if(i!==index&&!via)continue
    // Keep the first occurrence of each distinct interaction to avoid prolonged chatter.
    const key=[h.type,h.a,h.b,h.note,h.result].join('/')
    if(seen.has(key))continue
    if(steps.length>=limit){truncated=true;break}
    seen.add(key)
    const parent=via?frontier.get(via):undefined
    const explicit=signal&&h.b&&via===(step<0?h.a:h.b)
    steps.push({...describe(h,i),via,linkedEventId:parent===undefined?null:r.takeId+':'+parent,
      link:parent===undefined?'start':explicit?'recorded trigger':'shared participant'})
    for(const id of ids){
      if(i!==index&&signal&&step>0&&id===h.b&&via===h.a)continue
      if(i!==index&&signal&&step<0&&id===h.a&&via===h.b)continue
      frontier.set(id,i)
    }
  }
  return {takeId:r.takeId,direction,steps,truncated,
    basis:'Event times and participants are recorded. The walk infers possible links by shared IDs, skipping repeated pairs. It cannot establish causation or continuity through unrecorded interactions.'}
}
