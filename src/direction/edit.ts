import { poseAt, type FilmShot } from '../cinema/filmPlan.ts'
import { distance, mix } from '../cinema/timeline.ts'
import { playbackPoses } from '../documents/recording.ts'
import type { Take, V3 } from '../model.ts'
import { add, diff } from '../props/skin.ts'
import { compile, curve, resolveSetup, shotFrom, trimSetup } from './compiler.ts'
import { changeSpeed, freeze, slices } from './retime.ts'
import { clamp, ensure, filmAt, occurrences, takeAt } from './time.ts'
import type { Behaviour, CameraPose, Direction, Edit, Range, Setup, Span } from './types.ts'

const eps=1e-7
const owns=(s:Setup,r:Range)=>s.t<r.end && s.end>r.start
const setup=(base:FilmShot):Setup=>({base,t:base.t,end:base.end,label:base.label,locked:false,manual:true,keys:[]})
export function shotAt(d:Direction,t:number) {
  return d.setups.findLast(s=>s.t<=t)??d.setups[0]
}
function available(d:Direction,range:Range,allowLocked=false) {
  ensure(range && range.start>=0 && range.end<=d.timing.duration && range.end-range.start>eps,'Select a passage within this film.')
  ensure(allowLocked || !d.setups.some(s=>s.locked&&owns(s,range)), 'Unlock this passage before editing it.')
}
function separate(setups:Setup[],at:number) {
  return setups.flatMap(s=>s.t<at && at<s.end?[trimSetup(s,s.t,at),trimSetup(s,at,s.end)]:[s])
}
function partition(d:Direction,range:Range) {
  return separate(separate(d.setups,range.start),range.end)
}
function blend(a:CameraPose,b:CameraPose,k:number):CameraPose {
  return {eye:mix(a.eye,b.eye,k),target:mix(a.target,b.target,k),
    fov:a.fov+(b.fov-a.fov)*k,focus:a.focus+(b.focus-a.focus)*k}
}

function subjectPath(take:Take,id?:string) {
  const part=take.machine.parts.find(p=>p.id===id)
  const index=take.keys.findIndex(k=>k.startsWith(id+':'))
  if(!part)return
  if(index<0)return ()=>part.pos
  return (time:number):V3=>{
    const f=clamp(time*take.fps,0,Math.round(take.duration*take.fps))
    const offset=Math.floor(f),stride=take.keys.length*7,i=offset*stride+index*7
    return [0,1,2].map(j=>{
      const a=take.samples[i+j],b=take.samples[i+j+stride]??a
      return a+(b-a)*(f-offset)
    }) as V3
  }
}

/** Build an editable shot from physical positions, with camera travel on
 * the independent film clock. Use the existing composition as the scale reference. */
function directRange(d:Direction,take:Take,range:Range,behaviour:Behaviour,subject?:string,receiver?:string) {
  available(d,range)
  const {start,end}=range,length=end-start
  const poses=playbackPoses(take)
  const focus=subjectPath(poses,subject),dest=subjectPath(poses,receiver)
  const shots=d.setups.map(resolveSetup)
  // A new uninterrupted shot may cover several previous setups. Blend the
  // fallback aim across each old cut so it cannot produce a one-frame whip.
  const inside=shots.filter(s=>s.t<end&&s.end>start)
  const sample=(t:number)=>{
    const i=Math.max(0,inside.findLastIndex(s=>s.t<=t))
    const s=inside[i],before=inside[i-1],after=inside[i+1]
    const edge=(a:FilmShot,b:FilmShot)=>{
      const width=Math.min(.35,(a.end-a.t)/2,(b.end-b.t)/2)
      if(Math.abs(t-b.t)>width)return
      return blend(poseAt(a,t),poseAt(b,t),curve((t-b.t+width)/(2*width)))
    }
    return (before&&edge(before,s))??(after&&edge(s,after))??poseAt(s,t)
  }
  const initial=sample(start),last=sample(end-eps)
  const midpoint=sample(start+length*.5)
  const front=diff(midpoint.eye,midpoint.target)
  const radius=Math.max(.02,Math.hypot(...front))
  const original=Math.atan2(front[0],front[2]),pitch=Math.asin(clamp(front[1]/radius,-1,1))
  const targetAt=(t:number)=>focus?.(takeAt(d.timing,t))??sample(t).target
  const home=targetAt(start),away=dest?.(takeAt(d.timing,end))??targetAt(end-eps)
  const label=behaviour+(subject?' · '+(take.machine.parts.find(p=>p.id===subject)?.kind??'subject'):'')
  const base=shotFrom(start,end,label,t=>{
    const u=(t-start)/length,z=curve(u)
    const source=takeAt(d.timing,t),pos=targetAt(Math.min(t,end-eps))
    const next=dest?.(source)??away
    let yaw=original,tilt=pitch,r=radius,target=pos
    switch(behaviour){
      case 'Hold':return initial
      case 'Follow': target=mix(pos,targetAt(Math.min(end-eps,t+.14)),.32);break
      case 'Lead': {
        const path=diff(away,home)
        yaw=Math.hypot(path[0],path[2])>.002?Math.atan2(path[0],path[2])+.5:yaw+.64
        target=mix(pos,targetAt(Math.min(t+.24,end-eps)),.27)
        tilt=Math.max(.28,pitch*.68);break
      }
      case 'Await':target=away;r=Math.max(last.focus,distance(home,away)*.84);yaw+=.28;break
      case 'Reveal': target=mix(pos,next,curve((u-.12)/.74)*.72);r*=1+.55*z;tilt+=.22*z;break
      case 'Handoff':{
        const a=curve((u-.2)/.62)
        target=mix(pos,next,a)
        r+=distance(pos,next)*2.1*Math.sin(a*Math.PI)
        yaw+=.23*a;break
      }
      case 'Orbit':yaw+=1.36*(z-.5);tilt+=.12*Math.sin(z*Math.PI);break
      case 'Pullback': r*=.86+1.05*z;tilt+=.23*z;target=mix(pos,next,z*.28);break
    }
    tilt=clamp(tilt,.07,1.52)
    const eye=add(target,[Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt)],r)
    return {eye,target,fov:midpoint.fov,focus:distance(eye,target)}
  })
  const shot={...setup(base),subject,receiver,behaviour}
  const rest=partition(d,range).filter(s=>!owns(s,range))
  return {...d,setups:[...rest,shot].sort((a,b)=>a.t-b.t)}
}
function replay(d:Direction,take:Take,range:Range,behaviour:Behaviour) {
  available(d,range)
  const {start,end}=range,length=end-start
  const parts=separate(d.setups,end)
  const original=directRange(d,take,range,behaviour).setups.find(s=>s.t===start)!
  const shift=(t:number)=>t+length
  const setups=[...parts.filter(s=>s.end<=end),
    {...original,t:end,end:shift(end),base:{...original.base,t:end,end:shift(end)}},
    ...parts.filter(s=>s.t>=end).map(s=>({...s,t:shift(s.t),end:shift(s.end),base:{...s.base,t:shift(s.t),end:shift(s.end)}}))]
  const move=(s:Span)=>({...s,start:shift(s.start),end:shift(s.end)})
  const copy=slices(d.timing,start,end).map(move)
  copy[0].start=end
  const spans=[...slices(d.timing,0,end),...copy,...slices(d.timing,end,d.timing.duration).map(move)]
  return {...d,setups,timing:{...d.timing,spans,duration:shift(d.timing.duration)}}
}

function editOne(d:Direction,take:Take,e:Edit):Direction {
  if('at' in e)ensure(Number.isFinite(e.at)&&e.at>=0&&e.at<=d.timing.duration,'Time outside this film.')
  if('range' in e)available(d,e.range,e.op==='lock')
  switch(e.op) {
    case 'rename':return {...d,name:e.name.trim()}
    case 'sound':return {...d,timing:{...d.timing,sound:e.sound}}
    case 'lock':return {...d,setups:partition(d,e.range).map(s=>owns(s,e.range)?{...s,locked:e.locked}:s)}
    case 'speed':return changeSpeed(d,e.range,e.speed,e.ramp)
    case 'hold':{
      ensure(!shotAt(d,e.at).locked,'Unlock this shot before adding a hold.')
      return freeze(d,e.at,e.seconds)
    }
    case 'replay':return replay(d,take,e.range,e.behaviour)
    case 'behaviour':return directRange(d,take,e.range,e.behaviour,e.subject,e.receiver)
    case 'key':case 'removeKey':{
      const s=shotAt(d,e.at)
      ensure(!s.locked,'Unlock this shot before changing keys.')
      const at=e.at-s.t,existing=s.keys.find(k=>Math.abs(k.at-at)<eps)
      const keys=s.keys.filter(k=>k!==existing)
      if(e.op==='key')keys.push({...existing,...e.key,at})
      else ensure(existing,'Move the playhead to a camera key.')
      keys.sort((a,b)=>a.at-b.at)
      return {...d,setups:d.setups.map(a=>a===s?{...s,keys,manual:true}:a)}
    }
    case 'split':{
      const s=shotAt(d,e.at)
      ensure(!s.locked && e.at>s.t+eps && e.at<s.end-eps,'Split inside an unlocked shot.')
      return {...d,setups:separate(d.setups,e.at).map(a=>a.t===e.at||a.end===e.at?{...a,manual:true}:a)}
    }
    case 'merge':case 'move':{
      const i=d.setups.findIndex(s=>Math.abs(s.t-e.at)<eps)
      const a=d.setups[i-1],b=d.setups[i]
      ensure(a&&b&&!a.locked&&!b.locked,'Choose a cut between two unlocked shots.')
      ensure(Math.abs(takeAt(d.timing,b.t)-takeAt(d.timing,b.t-1e-9))<1e-7,'Keep the cut at the start of a replay.')
      const setups=d.setups.slice()
      // Keep time and ownership of editable handles even when the new edge
      // crosses a key. Legacy files may have a key on both sides of a cut.
      const keys=[...a.keys.map(k=>({...k,at:a.t+k.at})),...b.keys.map(k=>({...k,at:b.t+k.at}))]
        .filter((k,j,all)=>!all[j+1]||Math.abs(all[j+1].at-k.at)>=eps)
      const local=(start:number,end:number)=>keys.filter(k=>k.at>=start-eps&&(k.at<end-eps||end===b.end))
        .map(k=>({...k,at:clamp(k.at-start,0,end-start)}))
      if(e.op==='merge'){
        const before=Math.min((a.end-a.t)*.5,.65),after=Math.min((b.end-b.t)*.5,.65)
        const left=poseAt(a.base,b.t),right=poseAt(b.base,b.t)
        const continuous=distance(left.eye,right.eye)+distance(left.target,right.target)+
          Math.abs(left.fov-right.fov)+Math.abs(left.focus-right.focus)<eps
        const base=shotFrom(a.t,b.end,a.label,t=>continuous?poseAt(t<b.t?a.base:b.base,t):
          blend(poseAt(a.base,t),poseAt(b.base,t),curve((t-b.t+before)/(before+after))))
        setups.splice(i-1,2,{...setup(base),keys:local(a.t,b.end)})
      } else {
        ensure(Number.isFinite(e.to)&&e.to>a.t+eps&&e.to<b.end-eps,'Keep the cut inside the two shots.')
        const left=trimSetup(a,a.t,e.to),right=trimSetup(b,e.to,b.end)
        setups.splice(i-1,2,{...left,keys:local(a.t,e.to),manual:true},{...right,keys:local(e.to,b.end),manual:true})
      }
      return {...d,setups}
    }
  }
}

/** Immutable transaction. Failed validation leaves the session and its history unchanged. */
export function editDirection(original:Direction,take:Take,edits:Edit[]) {
  ensure(edits.length>0&&edits.length<=64,'Use 1–64 edits per transaction.')
  let d=original
  for(const e of edits) {
    d=editOne(d,take,e)
    if(!['rename','sound','lock'].includes(e.op))d={...d,findings:[]}
    compile(d,take)
  }
  return d
}

export function alternatives(d:Direction,take:Take,r:Range) {
  return (['Orbit','Pullback','Lead'] as const).map(behaviour=>
    editDirection(d,take,[{op:'behaviour',range:r,behaviour}]))
}

/** Map an automatic option through the user's current clock. Only replace
 * unlocked, unmodified camera samples. Preserve every protected setup. */
export function regenerate(d:Direction,take:Take,r:Range,option:Direction) {
  available(d,r,true)
  const alt=compile(option,take)
  // Replacing a passage with a multi-shot edit must preserve explicit cuts.
  // Sampling straight through a cut would hide a jump inside a camera track.
  const cuts=alt.shots.slice(1).flatMap(shot=>
    occurrences(d.timing,takeAt(alt.timing,shot.t))).sort((a,b)=>a-b)
  let changed=false
  const setups=d.setups.flatMap(s=>{
    if(!owns(s,r)||s.locked||s.manual)return [s]
    changed=true
    const a=Math.max(s.t,r.start),b=Math.min(s.end,r.end)
    const stops=[a,...cuts.filter(at=>at>a+eps&&at<b-eps),b]
    const clock=(t:number)=>filmAt(option.timing,takeAt(d.timing,t))
    const replacement=stops.slice(0,-1).map((start,i)=>{
      const end=stops[i+1],mid=clock((start+end)/2)
      const shot=alt.shots.findLast(c=>c.t<=mid)!
      const base=shotFrom(start,end,shot.label,t=>{
        const weight=curve(Math.min(t-a,b-t)/Math.min(.4,(b-a)*.26))
        return blend(poseAt(s.base,t),poseAt(shot,clock(t)),weight)
      })
      return {...s,t:start,end,base,label:shot.label}
    })
    return [...(a>s.t?[trimSetup(s,s.t,a)]:[]),...replacement,...(b<s.end?[trimSetup(s,b,s.end)]:[])]
  })
  ensure(changed,'This range contains only locked or manually directed shots.')
  const next={...d,setups,findings:[]}
  compile(next,take)
  return next
}
