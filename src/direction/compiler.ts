import type { Take, V3 } from '../model.ts'
import { poseAt, viewAt, type FilmPlan, type FilmShot } from '../cinema/filmPlan.ts'
import { add, diff } from '../props/skin.ts'
import { distance, mix } from '../cinema/timeline.ts'
import { behaviours, styles, type Automatic, type CameraPose, type Continuation, type Direction, type Ease,
  type Key, type Preferences, type Setup, type Style } from './types.ts'
import { checkTiming, clamp, ensure } from './time.ts'

export function fromAutomatic(id:string,name:string,style:Style,preferences:Preferences,auto:Automatic):Direction {
  const {timing,actions,findings}=auto
  return {version:1,id,name,style,preferences,timing,actions,findings,
    setups:auto.shots.map(base=>({t:base.t,end:base.end,label:base.label,locked:false,manual:false,keys:[],base}))}
}

const finite=(n:unknown,min:number,max:number)=>typeof n==='number' && n>=min && n<=max
const vec=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(n=>finite(n,-1000,1000))
const text=(s:unknown,n=80)=>typeof s==='string' && s.trim().length>0 && s.length<=n && !/[\x00-\x1f]/.test(s)
const fields=['eye','target','fov','focus'] as const
const validLens=(n:unknown)=>finite(n,2,120)
function validateKey(k:Key,length:number) {
  ensure(k && finite(k.at,0,length+1e-8) && fields.some(field=>k[field]!==undefined) &&
    (k.eye===undefined||vec(k.eye)) && (k.target===undefined||vec(k.target)) &&
    (k.fov===undefined||validLens(k.fov)) && (k.focus===undefined||finite(k.focus,.0001,2000)) &&
    (k.ease===undefined||['linear','smooth','in','out'].includes(k.ease)), 'Invalid camera key. Check time, coordinates, lens and focus.')
}

export function validateDirection(d:Direction,take:Take) {
  ensure(d && d.version===1 && text(d.id,100) && text(d.name) && styles.includes(d.style) &&
    d.preferences && [d.preferences.pace,d.preferences.energy,d.preferences.intimacy,d.preferences.slow,
      d.preferences.cuts].every(n=>finite(n,0,1)),'Invalid direction name, style or preferences.')
  ensure(Array.isArray(d.setups)&&d.setups.length>=1&&d.setups.length<=256,'Use between one and 256 shots.')
  checkTiming(d.timing,take.duration,new Set(d.setups.map(s=>s.t)))
  const parts=new Set(take.machine.parts.map(p=>p.id))
  let t=0,count=0,keys=0
  for(const s of d.setups) {
    ensure(s && text(s.label) && s.t===t && s.end>s.t && s.end<=d.timing.duration &&
      typeof s.locked==='boolean' && typeof s.manual==='boolean' &&
      (!s.behaviour||behaviours.includes(s.behaviour)) &&
      [s.subject,s.receiver].every(id=>id===undefined||parts.has(id)), 'Invalid shot or subject. Shots must be contiguous.')
    const base=s.base
    ensure(base && base.t===s.t && base.end===s.end && validLens(base.fov) && Array.isArray(base.frames) &&
      base.frames.length && (count+=base.frames.length)<=16384, 'Invalid camera track. Use at most 16,384 samples.')
    for(const f of base.frames) ensure(f && vec(f.eye)&&vec(f.target)&&finite(f.focus,.0001,2000)&&
      (f.fov===undefined||validLens(f.fov))&&distance(f.eye,f.target)>=.0001,'Invalid camera, focus or lens.')
    ensure(Array.isArray(s.keys) && (keys+=s.keys.length)<=4096, 'Too many camera keys.')
    let last=-1
    for(const k of s.keys) {
      validateKey(k,s.end-s.t)
      ensure(k.at>last,'Camera keys must be ordered and distinct.')
      last=k.at
    }
    if(s.continuation!==undefined) {
      ensure(s.continuation && typeof s.continuation==='object' &&
        Object.keys(s.continuation).every(k=>fields.some(f=>f===k)),'Invalid trim channels.')
      for(const field of fields){
        const edge=s.continuation[field]
        if(edge===undefined)continue
        ensure(edge && finite(edge.lead,0,1e6)&&finite(edge.tail,0,1e6),'Invalid curve length.')
        for(const [key,length] of [[edge.before,edge.lead],[edge.after,edge.tail]] as const) {
          if(key===undefined)continue
          validateKey(key,length)
          const o=key.origin
          ensure(key[field]!==undefined && o && vec(o.eye)&&vec(o.target)&&validLens(o.fov)&&finite(o.focus,.0001,2000),
            'Invalid camera curve boundary.')
        }
      }
    }
    t=s.end
  }
  ensure(t===d.timing.duration, 'Shots must cover the entire film.')
  ensure(Array.isArray(d.actions)&&d.actions.length<=10000&&d.actions.every(a=>a&&text(a.label,200)&&
    finite(a.t,0,take.duration)&&finite(a.end,a.t,take.duration+1e-6)&&text(a.subject,160)&&
    (a.event===undefined||Number.isInteger(a.event)&&!!take.hits[a.event])&&
    (a.receiver===undefined||text(a.receiver,160))&&Number.isFinite(a.importance)&&text(a.reason,800)&&
    (a.companions===undefined||Array.isArray(a.companions)&&a.companions.every(c=>text(c,160)))), 'Invalid action list.')
  ensure(Array.isArray(d.findings)&&d.findings.length<=10000&&d.findings.every(f=>f&&text(f.kind)&&text(f.message,1000)&&
    ['info','warning'].includes(f.severity)&&Number.isFinite(f.t)&&Number.isFinite(f.end)),'Invalid review notes.')
}

export function curve(t:number,ease:Ease='smooth') {
  const u=clamp(t,0,1)
  return ease==='linear'?u:ease==='in'?u*u:ease==='out'?u*(2-u):u*u*(3-2*u)
}
export function shotFrom(t:number,end:number,label:string,sample:(time:number)=>CameraPose):FilmShot {
  const n=Math.max(1,Math.ceil((end-t)*60))
  const frames=Array.from({length:n+1},(_,i)=>sample(i===n?end:t+(end-t)*i/n))
  return {t,end,label,frames,fov:frames[0].fov}
}

function cameraTracks(s:Setup) {
  return fields.map(field=>{
    const edge=s.continuation?.[field],duration=s.end-s.t
    const keys=s.keys.filter(k=>k[field]!==undefined).map(k=>({...k,origin:poseAt(s.base,s.t+k.at)}))
    if(edge?.before)keys.unshift({...edge.before,at:-edge.before.at})
    if(edge?.after)keys.push({...edge.after,at:duration+edge.after.at})
    return {field,keys,start:-(edge?.lead??0),end:duration+(edge?.tail??0)}
  })
}

/** Retain interpolation across a trim without baking a manual override into
 * the dolly. The incoming shot owns a key exactly on the cut. */
export function trimSetup(s:Setup,t:number,end:number):Setup {
  if(s.t===t && s.end===end)return s
  const base=shotFrom(t,end,s.label,u=>poseAt(s.base,u))
  const from=t-s.t,to=end-s.t
  const before=(at:number)=>at<from-1e-8
  const after=(at:number)=>end<s.end && at>=to-1e-8
  const keys=s.keys.filter(k=>!before(k.at)&&!after(k.at)).map(k=>({...k,at:clamp(k.at-from,0,end-t)}))
  const continuation:Continuation={}
  for(const track of cameraTracks(s)){
    if(!track.keys.length)continue
    const a=track.keys.findLast(k=>before(k.at))
    const b=track.keys.find(k=>after(k.at)||k.at>to ||
      (end===s.end && k.at===to && !!s.continuation?.[track.field]?.after))
    continuation[track.field]={
      lead:Math.max(0,from-track.start),tail:Math.max(0,track.end-to),
      ...(a&&{before:{...a,at:from-a.at}}),
      ...(b&&{after:{...b,at:Math.max(0,b.at-to)}})
    }
  }
  return {...s,base,t,end,keys,continuation:Object.keys(continuation).length?continuation:undefined}
}

/** Tracks are independent. Outside the user's keys, ease the correction
 * into the underlying dolly. Near an edge there isn't time to return to
 * automatic framing. Extend the explicit value right up to the cut. */
export function resolveSetup(s:Setup):FilmShot {
  if(!s.keys.length&&!s.continuation)return s.base
  const tracks=cameraTracks(s)
  return shotFrom(s.t,s.end,s.label,t=>{
    const pose=poseAt(s.base,t),u=t-s.t
    for(const {field,keys,start:head,end:tail} of tracks) {
      if(!keys.length)continue
      const a=keys.findLast(k=>k.at<=u),b=keys.find(k=>k.at>u)
      const left=a?.[field]??pose[field],right=b?.[field]??pose[field]
      const start=a?.at??head,end=b?.at??tail
      const f=end<=start?0:curve((u-start)/(end-start),b?.ease??a?.ease)
      if(!a||!b) {
        const handle=(a??b)!,amount=a?1-f:f
        if(end-start<.2) {
          if(field==='eye'||field==='target')pose[field]=handle[field]!
          else pose[field]=handle[field]!
          continue
        }
        if(field==='eye'||field==='target')pose[field]=add(pose[field],diff(handle[field]!,handle.origin[field]),amount)
        else pose[field]=clamp(pose[field]+(handle[field]!-handle.origin[field])*amount,
          field==='fov'?2:.0001,field==='fov'?120:2000)
      }
      else if(field==='eye'||field==='target') pose[field]=mix(left as V3,right as V3,f)
      else pose[field]=(left as number)*(1-f)+(right as number)*f
    }
    if(!tracks[3].keys.length && (tracks[0].keys.length||tracks[1].keys.length))
      pose.focus=distance(pose.eye,pose.target)
    return pose
  })
}

/** Validate the interpolated axis as well as both endpoints. */
export function compile(d:Direction,take:Take):FilmPlan & {timing:Direction['timing']} {
  validateDirection(d,take)
  const shots=d.setups.map(resolveSetup)
  for(const {frames} of shots){
    let prev:V3|undefined
    for(const f of frames){
      const axis=f.eye.map((v,i)=>v-f.target[i]) as V3
      const a:V3=prev??axis,delta=axis.map((v,i)=>v-a[i])
      const u=clamp(-a.reduce((n,x,i)=>n+x*delta[i],0)/(Math.hypot(...delta)**2||1),0,1)
      ensure(Math.hypot(...mix(a,axis,u))>=.0001,'Camera crosses its target. Move the camera or aim point.')
      prev=axis
    }
  }
  return {camera:'Director',speed:1,scenery:true,muted:false,timing:d.timing,shots,view:t=>viewAt(shots,t)}
}
