import { filmAt } from '../direction/time'
import { Box3, Vector3 } from 'three/webgpu'
import type { Take, View } from '../model'
import type { Workshop } from '../workshop'
import type { Marks } from '../viewport/annotations'
import { edges } from '../viewport/annotations'
import { speeds } from '../cinema/filmPlan'
import { boolean, choice, number, object, partId, partIds, string, takeId, tool, type Decoded } from './inputs'
import { find, metres, vector } from './parts'
import { hasPoses, bodyId, seconds } from './evidence'
import { position, staleTake } from './report'
import { anchorPoint, mm, sweepBounds } from './geometry'
import { timeline } from './events'
import { interval, track } from './motion'
import { closeUp, extent, follow } from './framing'

const eventId=string(80,'An event from rg_query_events.')
const angle=choice(['angled','above','front','right'])
const anchor=number(0,511,true)
const display=object({},{
  action:choice(['show','clear','restore']),partIds,highlight:boolean,isolate:boolean,focus:boolean,angle,
  eyeMm:vector,targetMm:vector,fovDegrees:number(12,75),
  annotation:choice(['distance','trajectory','event','envelope']),takeId,eventId,bodyId,
  fromSeconds:seconds,toSeconds:seconds,anchor,targetAnchor:anchor,
})
const control=object({takeId,action:choice(['preview','seek','play','pause','replay','restore','build'])},{
  timeSeconds:seconds,eventId,leadSeconds:number(0,60),fromSeconds:seconds,toSeconds:seconds,loop:boolean,
  speed:number(.25,2),camera:choice(['Director','Wide','Free']),followPartId:partId,bodyId,
})

export const canGuide=(s:Workshop)=>!s.studio.previewing&&!s.recording&&!s.panel&&!s.insert&&!s.stage?.tools.dragging&&!s.siteTools.draft?.running
export const guideBusy={error:'BUSY',message:'Finish the current operation or close the open dialog first.'}
const pine=0x07503f,teal=0x13d8ad

function displayScene(s:Workshop,a:Decoded<typeof display>){
  if(!canGuide(s))return guideBusy
  const p=s.siteTools.presentation,stage=s.stage
  if(!stage)throw new Error('Wait for the 3D view to finish loading.')
  if(a.action==='restore'||a.action==='clear'){
    if(Object.keys(a).length>1)throw new Error('Use clear or restore without additional options.')
    if(a.action==='restore')p.restore()
    else{p.clear();s.sync()}
    return p.status()
  }
  const doc=s.current,r=s.siteTools.recording()
  if(a.takeId&&a.takeId!==r?.takeId)return staleTake
  const take=r&&hasPoses(r.take)?r.take:undefined
  const time=s.watching?s.studio.time:0
  if(a.eventId&&a.annotation!=='event')throw new Error('Use annotation event with eventId.')
  if((a.fromSeconds!==undefined||a.toSeconds!==undefined||a.bodyId)&&a.annotation!=='trajectory')
    throw new Error('Use a time interval or bodyId with annotation trajectory.')
  if((a.anchor!==undefined||a.targetAnchor!==undefined)&&a.annotation!=='distance')throw new Error('Use anchors with distance.')
  if(a.angle&&!a.focus)throw new Error('Set focus true for an angle.')
  if(!!a.eyeMm!==!!a.targetMm||a.eyeMm&&a.focus||a.fovDegrees&&!a.focus&&!a.eyeMm)
    throw new Error('Choose focus or a camera using both eyeMm and targetMm.')
  let ids=a.partIds??[]
  const box=new Box3()
  let mark:Marks|undefined
  if(a.annotation==='event'){
    if(!a.takeId||!r||!a.eventId)throw new Error('Supply takeId and eventId from rg_query_events.')
    const log=timeline(r)
    const h=log.events[log.locate(a.eventId)]
    if(!ids.length)ids=[...new Set([h.a,h.b].filter(Boolean))]
    mark={pins:[h.pos],segments:[],color:pine,label:(h.type==='signal'?'Signal':'Contact')+' at '+(+h.t.toFixed(5))+' s'}
    box.expandByPoint(new Vector3(...h.pos))
  }
  const parts=ids.map(id=>find(doc,id))
  if(!parts.length&&(!a.eyeMm||a.isolate||a.highlight||a.annotation))throw new Error('Choose partIds, a recorded event or an explicit camera.')
  for(const part of parts)box.union(extent(part,s.watching?take:undefined,time))
  if(a.annotation==='trajectory'){
    if(!a.takeId||!take||parts.length!==1)throw new Error('Use one moving part in partIds and a matching takeId.')
    const path=track(take,parts[0].id,a.bodyId)
    const {start,end}=interval(take,a.fromSeconds,a.toSeconds)
    const count=Math.max(2,Math.min(400,Math.ceil((end-start)*path.fps)))
    const points=Array.from({length:count+1},(_,i)=>path.at(i===count?end:start+(end-start)*i/count).pos)
    for(const point of points)box.expandByPoint(new Vector3(...point))
    mark={pins:[points[0],points[count]],color:teal,label:path.key+' path · '+start+'–'+end+' s',
      segments:points.slice(1).map((b,i)=>[points[i],b])}
  }else if(a.annotation==='distance'){
    if(parts.length!==2)throw new Error('Specify two partIds for distance.')
    const pins=parts.map((part,i)=>{
      const index=i?a.targetAnchor:a.anchor
      return index===undefined?part.pos:anchorPoint(part,index,doc)
    })
    for(const point of pins)box.expandByPoint(new Vector3(...point))
    const d=new Vector3(...pins[0]).distanceTo(new Vector3(...pins[1]))
    mark={pins,color:pine,label:(+mm(d).toFixed(2))+' mm · authored points',segments:[[pins[0],pins[1]]]}
  }else if(a.annotation==='envelope'){
    const sweeps=parts.map(sweepBounds)
    for(const sweep of sweeps)box.union(sweep.box)
    mark={pins:[],color:teal,label:sweeps.some(b=>b.unrestricted)?'Starting bounds · free motion can leave these bounds':'Conservative motion bounds',
      segments:sweeps.flatMap(b=>edges(b.box))}
  }
  let view:View|undefined
  if(a.focus)view=closeUp(box,stage.camera.aspect,a.angle,a.fovDegrees)
  else if(a.eyeMm&&a.targetMm){
    const eye=metres(a.eyeMm),target=metres(a.targetMm)
    const d=new Vector3(...eye).distanceTo(new Vector3(...target))
    if(d<.008||d>85||eye[1]<target[1]||Math.hypot(eye[0]-target[0],eye[2]-target[2])<.00001)
      throw new Error('Place the eye 8–85000 mm away, at or above the target and slightly off vertical.')
    view={eye,target,fov:a.fovDegrees??stage.camera.fov}
  }
  p.begin()
  p.selection=a.highlight===false?[]:ids
  p.isolate=a.isolate?ids:undefined
  p.marks=mark
  if(view){
    p.following=undefined
    if(s.watching)s.camera='Free'
    stage.guideView(view)
  }
  s.sync()
  return {...p.status(),revision:s.siteTools.revision(),...(mark&&{pointsMm:mark.pins.map(position)}),
    ...(view&&{camera:{eyeMm:position(view.eye),targetMm:position(view.target),fovDegrees:view.fov}})}
}

function playback(s:Workshop,a:Decoded<typeof control>,signal?:AbortSignal) {
  if(!canGuide(s))return guideBusy
  const r=s.siteTools.recording()
  if(!r||a.takeId!==r.takeId||!hasPoses(r.take))return staleTake
  const take:Take=r.take,p=s.siteTools.presentation
  if(a.action==='restore'||a.action==='build'){
    if(Object.keys(a).length!==2)throw new Error('Use only action and takeId.')
    if(a.action==='restore')p.restore()
    else if(s.watching)s.build()
    return {mode:s.mode,...p.status()}
  }
  if(a.timeSeconds!==undefined&&a.eventId||a.leadSeconds!==undefined&&!a.eventId)
    throw new Error('Choose timeSeconds or eventId with an optional leadSeconds.')
  if(a.action==='replay'?(a.fromSeconds===undefined||a.toSeconds===undefined||a.timeSeconds!==undefined||a.eventId):
    a.fromSeconds!==undefined||a.toSeconds!==undefined||a.loop!==undefined)
    throw new Error('Use replay with fromSeconds and toSeconds and optional loop. Use seek for one time or event.')
  const range=a.action==='replay'?{...interval(take,a.fromSeconds,a.toSeconds),loop:a.loop??false}:undefined
  let t=range?.start??a.timeSeconds
  if(a.eventId){
    const log=timeline(r)
    t=Math.min(take.duration,Math.max(0,log.events[log.locate(a.eventId)].t-(a.leadSeconds??0)))
  }
  if(t===undefined&&a.action==='seek')throw new Error('Specify timeSeconds or eventId.')
  if(t!==undefined&&t>take.duration)throw new Error('Choose a time from 0 to '+take.duration+' s.')
  if(a.speed!==undefined&&!speeds.some(v=>v===a.speed))throw new Error('Available speeds are '+speeds.join(', ')+'.')
  if(a.bodyId&&!a.followPartId||a.followPartId&&a.camera&&a.camera!=='Free')
    throw new Error('Follow a single moving part with followPartId and an optional bodyId. Omit camera or use Free.')
  const following=a.followPartId&&follow(take,find(take.machine,a.followPartId),a.bodyId,t??s.studio.time,s.stage?.camera.aspect??16/9)
  const project=s.siteTools.projectId
  return p.open(take,signal).then(ready=>{
    if(!ready||signal?.aborted||project!==s.siteTools.projectId)return {error:'CANCELLED',message:'Playback request ended.'}
    s.stop()
    p.range=range&&s.studio.enabled?{...range,start:filmAt(s.studio.plan.timing,range.start),end:filmAt(s.studio.plan.timing,range.end)}:range
    if(t!==undefined)s.seekTake(t)
    if(a.speed!==undefined)s.rate(a.speed)
    if(a.camera||following)p.following=following||undefined
    if(a.camera)s.camera=a.camera
    if(following){
      s.camera='Free'
      s.stage?.guideView(following.view(s.clock.time()))
    }
    const at=s.studio.time
    if(a.action==='play'||range)s.play()
    else s.sync()
    return {takeId:r.takeId,mode:s.mode,timeSeconds:at,speed:s.clock.speed,playing:s.clock.playing,camera:s.camera,...p.status()}
  }).catch((e:Error)=>({error:'PREVIEW_FAILED',message:e.message}))
}

export function visualTools(s:Workshop) {
  return [
    tool('rg_present','Temporarily highlight partIds, isolate or focus together, or set eyeMm and targetMm. Draw distance between authored points, conservative envelope, event location or one recorded trajectory. Each show replaces marks. Clear removes guides. Restore returns to the previous view and replay. No design edits.',false,
      display,a=>displayScene(s,a)),
    tool('rg_control_playback','Preview a take or draft, seek paused to timeSeconds or eventId with leadSeconds, play, pause or replay fromSeconds to toSeconds. Optional loop, speed 0.25/0.5/0.75/1/1.5/2, camera or followPartId. Restore undoes guidance. Build returns to editing. Changes are temporary.',false,
      control,(a,signal)=>playback(s,a,signal)),
  ]
}
