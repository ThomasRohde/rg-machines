import type { Machine, Part, Take, V3 } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { geometryFields, property } from '../documents/fields'
import { diagnostics } from '../diagnostics'
import { partLimit } from './inputs'

const pageSize = 25
export const position = (v:V3) => v.map(n=>+(n*1000).toFixed(5))
export function partDetails(p:Part) {
  const mechanism = mechanisms[p.kind]
  const geometry = geometryFields(p).map(key=>{
    const {label,unit,factor} = property(p,key)
    return {key,label,unit,value:+(p[key]*factor).toFixed(5)}
  })
  return {
    positionMm:position(p.pos), yawDegrees:+(p.yaw*180/Math.PI).toFixed(5), geometry,
    ...(p.group && {group:p.group}),...(p.message && {message:p.message}),
    material:p.material, friction:p.friction, bounce:p.bounce,
    ...(mechanism.motion!=='fixed' && {massGrams:+(p.mass*1000).toFixed(5)}),
    ...(p.kind==='ramp' && {profile:p.profile??'curve'}),
    ...(p.ends && {ends:p.ends.map(e=>e && {partId:e.part,body:e.body,localMm:position(e.local)})}),
    ...(p.tune && {settings:Object.entries(mechanism.parameters??{}).map(([key,param])=>
      ({key,label:param.label,value:p.tune![key],unit:param.unit}))}),
  }
}

// Cursors and event IDs are meaningful only within their originating snapshot.
export function indexOf(token:string, owner:string, length:number) {
  const index = Number(token.slice(owner.length+1))
  return Number.isInteger(index) && index>=0 && index<length && token===owner+':'+index ? index : -1
}
export function page<T>(items:readonly T[], owner:string, token?:string) {
  const start = token===undefined ? 0 : indexOf(token,owner,items.length)
  if (start<0 || start%pageSize!==0) return
  const end = start+pageSize
  return {start,items:items.slice(start,end),nextCursor:end<items.length ? owner+':'+end : null}
}

export const invalidCursor = {error:'INVALID_CURSOR',message:'Request the first page again without a cursor.'}
export const staleTake = {error:'STALE_TAKE',message:'Refresh take IDs with rg_inspect_machine.'}
export const unknownPart = {error:'UNKNOWN_PART',message:'Get current part IDs with rg_inspect_machine.'}
export function missing(machine:Machine, requested?:string[]) {
  return requested?.some(id=>!machine.parts.some(p=>p.id===id))
}

export type Recording = {
  takeId:string
  take:Pick<Take,'machine'|'duration'|'hits'>
  source:'simulation'|'imported'
}

function targets(machine:Machine) {
  return machine.parts.filter(p=>mechanisms[p.kind].signal || mechanisms[p.kind].voice).map(p=>p.id)
}

export function readTake({takeId,take,source}:Recording,requested?:string[],cursor?:string,earlierTake=false) {
  if (missing(take.machine,requested)) return unknownPart
  const {events,action,outcomes} = diagnostics(take)
  const list = page(events,takeId,cursor)
  if (!list) return invalidCursor
  const ids = requested ?? targets(take.machine)
  return {
    takeId,source,earlierTake,durationSeconds:take.duration,eventCount:events.length,
    outcomesTruncated:ids.length>partLimit,
    outcomes:outcomes(ids.slice(0,partLimit)).map(({eventIndex,...outcome})=>({
      ...outcome,eventId:eventIndex===null ? null : takeId+':'+eventIndex,
    })),
    events:list.items.map((h,i)=>({
      eventId:takeId+':'+(list.start+i), timeSeconds:h.t, type:h.type, action:action(h),
      a:h.a, b:h.b, ...(h.type!=='signal' && {impulseNs:h.impulse}),
    })),
    nextCursor:list.nextCursor,
  }
}

export function compare(before:Recording,after:Recording,requested?:string[]) {
  const ids=requested ?? [...new Set([...targets(after.take.machine),...targets(before.take.machine)])]
  const parts=ids.slice(0,partLimit)
  if (parts.some(id=>missing(before.take.machine,[id]) && missing(after.take.machine,[id]))) return unknownPart
  function results({take}:Recording) {
    return diagnostics(take).outcomes(parts).map(({eventIndex,partId,...result})=>
      missing(take.machine,[partId]) ? null : result)
  }
  const a=results(before), b=results(after)
  const summary=({takeId,take,source}:Recording)=>({takeId,source,durationSeconds:take.duration})
  return {
    before:summary(before),after:summary(after),outcomesTruncated:ids.length>partLimit,
    outcomes:parts.map((partId,i)=>{
      const start=a[i]?.timeSeconds,end=b[i]?.timeSeconds
      return {partId,before:a[i],after:b[i],deltaSeconds:start!=null && end!=null ? end-start : null}
    }),
  }
}
