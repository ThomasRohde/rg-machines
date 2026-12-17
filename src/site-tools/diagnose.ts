import type { Machine, Part, Take, V3 } from '../model'
import type { Workshop } from '../workshop'
import { mechanisms } from '../catalog/mechanisms'
import { diagnostics } from '../diagnostics'
import { localPoint } from '../props/rig'
import { add, diff, dot, rotated } from '../props/skin'
import { nozzle, throat, wick } from '../props/wish-layout'
import { device, pin, reach } from '../props/power-layout'
import { outlet, wet } from '../props/water-layout'
import { clocked } from '../props/gearing'
import { bodyId, hasPoses, lookup, noPoses, seconds } from './evidence'
import { object, partId, partIds, takeId, tool } from './inputs'
import { position, staleTake, unknownPart, missing } from './report'
import { find, metres, vector } from './parts'
import { validate } from './draft'
import { interval, track } from './motion'
import { balance, meters } from './readings'
import { mm } from './geometry'

/** Geometry of the direct bellows jet in WindWorld.transit. No shutter or pressure inference. */
function directJet(pump:Part,p:Part) {
  const origin=localPoint(pump,nozzle(pump))
  const point=localPoint(p,p.kind==='candle'?wick(p):[p.kind==='blower'?-p.length*.28:0,p.height,0])
  const dir:V3=[Math.cos(pump.yaw),0,-Math.sin(pump.yaw)]
  const along=dot(diff(point,origin),dir)
  const center=add(origin,[dir[0],.12,dir[2]],along)
  const v=diff(point,center),radial=Math.hypot(...v),radius=throat(pump)+.25*along
  const inRange=along>=0&&along<=1.1
  return {source:pump.id,receiver:p.id,nozzleMm:position(origin),receiverMm:position(point),
    alongMm:mm(along),offsetFromAxisMm:position(v),radialMm:mm(radial),jetRadiusMm:inRange?mm(radius):null,
    insideDirectJet:inRange&&radial<=radius,thresholdMps:p.tune?.wind}
}

function wiring(doc:Machine) {
  const used=new Set<string>()
  const faulty=doc.parts.flatMap(p=>{
    if(p.kind!=='lead')return []
    const length=reach(p,doc.parts)
    if(length!==undefined&&length<=p.length+.0001){
      for(const end of p.ends!)used.add(end!.part+':'+pin(end!))
      return []
    }
    const ends=p.ends!.map((e,i)=>({end:i?'B':'A',targetId:e?.part??null,terminal:e?(pin(e)?'B':'A'):null}))
    return [{partId:p.id,ends,problem:length===undefined?'missing or invalid terminal':'lead too short',
      lengthMm:mm(p.length),requiredMm:length===undefined?null:mm(length)}]
  })
  const free=doc.parts.filter(device).flatMap(p=>[0,1].filter(i=>!used.has(p.id+':'+i)).map(i=>({partId:p.id,terminal:i?'B':'A'})))
  return {openLeads:faulty.slice(0,16),freeTerminals:free.slice(0,16),truncated:faulty.length>16||free.length>16}
}

export function approach(take:Take,id:string,key:string|undefined,target:Part,targetKey?:string,local:V3=[0,0,0],from?:number,to?:number) {
  const {start,end}=interval(take,from,to)
  const path=track(take,id,key)
  const other=targetKey?track(take,target.id,targetKey):undefined
  const fixed=localPoint(target,local)
  let min=Infinity,at=0,delta:V3=[0,0,0]
  function visit(t:number,p:V3) {
    const b=other?.at(t)
    const v=diff(p,b?add(b.pos,rotated(local,b.rot)):fixed),d=Math.hypot(...v)
    if(d<min){min=d;at=t;delta=v}
  }
  visit(start,path.at(start).pos)
  for(let i=Math.floor(start*path.fps)+1;i<path.count&&i/path.fps<end;i++)visit(i/path.fps,path.frame(i).pos)
  visit(end,path.at(end).pos)
  return {bodyId:path.key,targetId:target.id,targetBodyId:other?.key,targetLocalMm:position(local),
    minDistanceMm:mm(min),timeSeconds:at,deltaFromTargetMm:position(delta),sampleHz:path.fps,
    basis:'Sampled body origin to '+(other?'recorded target point':'authored target point')+'. A centre distance does not establish contact.'}
}

export function diagnose(take:Take,ids?:string[],time=take.duration) {
  if(time>take.duration)throw new Error('Choose a reading time from 0 to '+take.duration+' s.')
  const doc=take.machine,parts=doc.parts
  const signal=(p:Part)=>!!(mechanisms[p.kind].voice||mechanisms[p.kind].signal)
  const focus=ids?ids.map(id=>find(doc,id)):parts.filter(p=>signal(p)||wet(p)||device(p))
  const selected=focus.slice(0,16)
  const {outcomes,events}=diagnostics(take)
  const recorded=outcomes(selected.filter(signal).map(p=>p.id))
  const silent=recorded.filter(o=>!o.count).map(o=>o.partId)
  const repeated=recorded.filter(o=>o.count>1).map(o=>({partId:o.partId,count:o.count}))
  const guidance=events.filter(h=>h.result&&(!ids||ids.includes(h.a)))
  const links=wiring(doc)
  const streams=parts.filter(wet)
  const routes=selected.filter(wet).map(p=>{
    const route=outlet(streams,p)
    return {from:p.id,below:route.to?.id??null,fallMm:mm(route.fall)}
  })
  const pumps=parts.filter(p=>p.kind==='bellows')
  const jets=selected.filter(p=>['candle','pinwheel','blower'].includes(p.kind)).flatMap(p=>pumps.map(b=>directJet(b,p)))
  const noDrive=selected.filter(p=>clocked(p)&&p.ends&&!p.ends[0]).map(p=>p.id)
  const readings=meters(take,selected,time)
  const hypotheses:string[]=[]
  if(links.openLeads.length)hypotheses.push('A disconnected or undersized lead cannot carry current. Check the listed terminals and span before reconnecting, then compare the actuator and supply readings.')
  if(noDrive.length)hypotheses.push('An idle input may need an upstream shaft. Check rg_measure with a driver and compare before and after connecting.')
  if(jets.some(j=>!j.insideDirectJet&&silent.includes(j.receiver)))hypotheses.push('A silent receiver lies outside a projected bellows jet. Test a small move toward that axis. Pressure, shutters and other jets can change the result.')
  if(readings.some(m=>m.water?.estimatedOverflowMl))hypotheses.push('A vessel overflowed. Vary inflow or outlet rate and compare spilled volume and downstream outcomes.')
  if(take.water?.spilled&&!readings.some(m=>m.water?.estimatedOverflowMl))hypotheses.push('Check for outlets with no vessel below and inspect other vessels for overflow.')
  if(guidance.length)hypotheses.push('Inspect guide results and the moving body trajectory around those times before changing track spacing.')
  if(!hypotheses.length&&silent.length)hypotheses.push('Compare trigger contacts and motion near the silent parts. Specify movingPartId and targetId for closest approach, then test one change.')
  return {recorded:{outcomes:recorded,missingOutcomes:silent,repeated,
    guideEvents:guidance.slice(0,16).map(h=>({timeSeconds:h.t,partId:h.a,other:h.b,result:h.result})),
    readingSeconds:time,readings,finalWaterBalanceMl:balance(take)},
    calculated:{validation:validate(doc),...links,unconnectedDrives:noDrive,waterOutletGeometry:routes,
      directJets:jets.slice(0,16)},truncated:focus.length>16||guidance.length>16||jets.length>16,
    hypotheses,limitations:'Outcomes span the full run. Missing signals and repeats are not necessarily failures. Water rates are quantized and levels include displacement. Outlet and jet geometry alone cannot establish flow, contact or cause.'}
}

export function diagnosticTools(s:Workshop) {
  return [tool('rg_diagnose_machine','Inspect recorded successes, missing or repeated signals, open leads, drives, water losses and direct air jets. Narrow by partIds. Optional timeSeconds for meters. Pair movingPartId with targetId to measure closest approach. Use bodyId or targetBodyId for moving bodies and targetLocalMm for a point.',true,
    object({takeId},{partIds,timeSeconds:seconds,movingPartId:partId,bodyId,targetId:partId,targetBodyId:bodyId,
      targetLocalMm:vector,fromSeconds:seconds,toSeconds:seconds}),a=>{
      const r=lookup(s,a.takeId)
      if(!r)return staleTake
      if(missing(r.take.machine,a.partIds))return unknownPart
      if(!hasPoses(r.take))return noPoses
      if(!!a.movingPartId!==!!a.targetId||!a.movingPartId&&[a.bodyId,a.targetBodyId,a.targetLocalMm,a.fromSeconds,a.toSeconds].some(v=>v!==undefined))
        throw new Error('Supply movingPartId and targetId together to measure closest approach.')
      const closest=a.movingPartId?approach(r.take,a.movingPartId,a.bodyId,find(r.take.machine,a.targetId!),a.targetBodyId,
        a.targetLocalMm&&metres(a.targetLocalMm),a.fromSeconds,a.toSeconds):undefined
      return {takeId:r.takeId,source:r.source,...diagnose(r.take,a.partIds,a.timeSeconds),closest}
    })]
}
