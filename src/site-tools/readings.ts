import type { BodySpec, Part, Take } from '../model'
import { recordedBodies } from '../physics/layout'
import { sensor } from '../props/power-layout'
import { field, poleOffset, type Pole } from '../props/magnetic-field'
import { localPoint } from '../props/rig'
import { add, rotated } from '../props/skin'
import { powerAt } from '../props/power-recording'
import { reading } from '../props/water-recording'
import { capacity, ml, stride, waterHz } from '../props/water-layout'
import { jackHead } from '../props/toy-layout'
import { playbackPoses } from '../documents/recording'
import { position } from './report'
import { rates, rounded, track } from './motion'

/** Integrate only completed 15 Hz bins. Relative level may include displaced volume. */
export function waterMeter(take:Take,p:Part,t:number) {
  const rows=take.water?.levels.find(l=>l.id===p.id)?.rows
  if(!rows)return
  const bins=Math.min(rows.length/stride-1,Math.floor(t*waterHz+1e-8))
  let sum=0,loss=0,max=0
  for(let i=1;i<=bins;i++){
    sum+=rows[i*stride+1]
    loss+=rows[i*stride+2]
    max=Math.max(max,rows[i*stride+1])
  }
  return {levelFraction:rounded(reading(take,p.id,t)),capacityMl:rounded(capacity(p)/ml),
    outletMlPerSecond:rounded(reading(take,p.id,t,1)),overflowMlPerSecond:rounded(reading(take,p.id,t,2)),
    peakOutletMlPerSecond:max,estimatedOutMl:rounded(sum/waterHz),estimatedOverflowMl:rounded(loss/waterHz),
    integratedThroughSeconds:bins/waterHz,rateQuantizationMlPerSecond:1}
}
export function balance(take:Take) {
  if(!take.water)return
  const {initial,held,absorbed,flying,drained,spilled}=take.water
  return Object.fromEntries(Object.entries({initial,held,absorbed,flying,drained,spilled})
    .map(([k,v])=>[k,rounded(v/ml)]))
}
function reedField(take:Take,p:Part,t:number) {
  const sources:Pole[]=[]
  for(const q of take.machine.parts){
    if(q.kind==='magnet'){
      const pose=track(take,q.id).at(t)
      for(const s of [-1,1])sources.push({p:q,point:add(pose.pos,rotated(poleOffset(q,s),pose.rot)),strength:s*q.tune!.field})
    }else if(q.kind==='coil'){
      const current=powerAt(take,q.id,t,1)
      if(Math.abs(current)>.001)for(const s of [-1,1])
        sources.push({p:q,point:localPoint(q,poleOffset(q,s)),strength:s*q.tune!.strength*current})
    }
  }
  return {estimatedFieldMt:rounded(Math.hypot(...field(sources,localPoint(p,sensor)))),closeMt:p.tune!.threshold,
    releaseMt:rounded(p.tune!.threshold*.72),basis:'Calculated from replay poses and recorded current. The solver uses previous-tick current and reed hysteresis.'}
}

export function electricMeter(take:Take,p:Part,t:number) {
  const rows=take.circuit?.find(l=>l.id===p.id)?.rows
  if(!rows)return
  let peak=0,first:number|null=null
  for(let i=0;i<rows.length && rows[i]<=t*take.hz+1e-6;i+=4) {
    if(rows[i+1] && first===null)first=rows[i]/take.hz
    peak=Math.max(peak,Math.abs(rows[i+1]))
  }
  const level=powerAt(take,p.id,t)
  return {...(p.kind==='reed'&&{magnetic:reedField(take,p,t)}),amperes:powerAt(take,p.id,t,1),volts:powerAt(take,p.id,t,2),
    ...(p.kind==='battery'?{chargeFraction:level}:{outputFraction:level}),peakAbsAmperes:peak/1000,firstCurrentSeconds:first}
}
export function meters(take:Take,parts:Part[],t:number) {
  return parts.flatMap(p=>{
    const water=waterMeter(take,p,t),circuit=electricMeter(take,p,t)
    return water||circuit?[{partId:p.id,water,circuit}]:[]
  })
}

function pose(take:Take,b:BodySpec,p:Part,t:number) {
  const path=take.keys.includes(b.key)?track(take,p.id,b.key):undefined
  const at=path?.at(t)??b
  const role=p.kind==='jackbox'?({0:'button',1:'lid',2:'rising platform',3:'clown'} as Record<string,string>)[b.key.split(':')[1]]:undefined
  return {bodyId:b.key,partId:p.id,motion:b.motion,role,features:[...new Set(b.shapes.map(s=>s.tag))].slice(0,10),
    ...(role==='clown'&&{headCenterLocalMm:[0,rounded(jackHead.height*p.length*1000),0],
      headRadiusMm:rounded(jackHead.radius*p.length*1000),boxRimYmm:rounded((p.pos[1]+.938*p.length)*1000)}),
    basis:path?Math.abs(t*path.fps-Math.round(t*path.fps))<1e-7?'sample':'interpolated':'layout',
    positionMm:position(at.pos),quaternionXYZW:at.rot.map(rounded),...(path&&rates(path,t)),
    ...(b.guide&&{slideLimitsMm:b.guide.limits.map(n=>rounded(n*1000))}),
    ...(b.hinge?.limits&&{hingeLimitsRad:b.hinge.limits.map(rounded)})}
}

export function state(take:Take,t:number,ids?:string[],bodyId?:string,offset=0) {
  if(t>take.duration)throw new Error('Choose a time from 0 to '+take.duration+' s.')
  if(bodyId&&offset)throw new Error('Omit offset for one bodyId.')
  const parts=take.machine.parts.filter(p=>(!ids||ids.includes(p.id))&&(!bodyId||bodyId.startsWith(p.id+':')))
  const all=parts.flatMap(p=>recordedBodies(p,take).filter(b=>!bodyId||b.key===bodyId).map(b=>({p,b})))
  if(bodyId&&!all.length)throw new Error('Unknown bodyId. Request state for partIds first to see the keys.')
  if(offset&&offset>=all.length)throw new Error('Request the first page without offset.')
  const page=all.slice(offset,offset+16)
  return {timeSeconds:t,sampleHz:playbackPoses(take).fps,totalBodies:all.length,
    bodies:page.map(({b,p})=>pose(take,b,p,t)),nextOffset:offset+16<all.length?offset+16:null,
    readings:meters(take,ids||bodyId?parts:parts.filter(p=>page.some(row=>row.p===p)),t),
    basis:'World XYZ, Y up. Fixed bodies use layout. Velocities are finite differences of replay poses, shortest rotation per interval. Circuit uses last change. Water rates are interpolated 15 Hz bins.'}
}
