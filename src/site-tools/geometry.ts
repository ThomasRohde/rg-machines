import { Box3, Vector3 } from 'three/webgpu'
import type { BodySpec, Machine, Part, V3 } from '../model'
import { openMounts, overlap, placementProblem, volume, type Piece } from '../documents/placement'
import { bodies, rampPath } from '../physics/layout'
import { workshopSurfaces } from '../physics/surfaces'
import { eyelets, span } from '../props/anchors'
import { cable, drumRoute, flexible, line, mountedEye, pulleyRoute, tackleRoute } from '../props/cables'
import { clocked, driveAxis, gearing, inputPort, outputPort, transmission } from '../props/gearing'
import { localPoint, yaw } from '../props/rig'
import { add, diff, dot, pointAt, railSections, rotated, unit } from '../props/skin'
import { isRail } from '../props/turns-layout'
import { find } from './parts'
import { position } from './report'

export const mm=(m:number)=>+(m*1000).toFixed(5)
export const degrees=(rad:number)=>+(rad*180/Math.PI).toFixed(5)
export function toLocal(p:Part,point:V3):V3 {return rotated(diff(point,p.pos),yaw(-p.yaw))}
const coords=(v:Vector3)=>v.toArray() as V3
export function boxInfo(box:Box3) {
  if(box.isEmpty())return null
  return {minMm:position(coords(box.min)),maxMm:position(coords(box.max)),
    sizeMm:position(coords(box.getSize(new Vector3()))),centerMm:position(coords(box.getCenter(new Vector3())))}
}
export function surfaces(doc:Machine) {
  const decks=workshopSurfaces(doc.space)
  // Legs and aprons collide, but are not intended work surfaces.
  return decks.flatMap(({pos,size},i)=>doc.space==='table'&&i>1&&i<decks.length-1 ? [] :
    [{surface:doc.space==='room'?'room floor':i===0?'board':i===1?'bench':'room floor',
      centerMm:position([pos[0],pos[1]+size[1]/2,pos[2]]),sizeMm:[mm(size[0]),mm(size[2])]}])
}
export function anchorPoint(p:Part,index:number,doc:Machine) {
  const a=eyelets(p)[index]
  if(!a)throw new Error('Unknown anchor '+index+' on '+p.id+'. Use rg_describe_part.')
  const b=bodies(p).find(spec=>spec.key===p.id+':'+a.eye.body)!
  return pointAt(b.pos,b.rot,mountedEye(p,a.eye,doc.parts))
}
export function trackEnd(p:Part) {
  const path=p.kind==='ramp'?rampPath(p):isRail(p)?railSections(p).map(s=>s.point):undefined
  if(!path)return
  const exit=localPoint(p,path.at(-1)!)
  const tangent=unit(diff(exit,localPoint(p,path.at(-2)!)))
  return {entry:localPoint(p,path[0]),exit,tangent}
}
function limits(body:BodySpec) {
  const {hinge,guide}=body
  return {bodyId:body.key,motion:body.motion,originMm:position(body.pos),quaternion:body.rot,
    ...(hinge&&{axis:hinge.axis,hingeMm:position(hinge.anchor),angleLimitsDegrees:hinge.limits?.map(degrees)}),
    ...(guide&&{axisLocal:guide.axis,travelLimitsMm:guide.limits.map(mm)})}
}
export function measurePart(doc:Machine,p:Part,point:V3,target?:Part,other?:V3,offset=0,detail=false) {
  const end=trackEnd(p),layout=bodies(p),shape=volume(p)
  const delta=other&&diff(other,point)
  const list=detail?layout.flatMap(b=>b.shapes.map(s=>({bodyId:b.key,primitive:s.type,tag:s.tag,
    centerLocalMm:position(s.pos),sizeMm:position(s.size),quaternionLocal:s.rot??[0,0,0,1]}))):[]
  const drive=clocked(p)&&target&&clocked(target)?alignment(target,p):undefined
  return {partId:p.id,positionMm:position(p.pos),yawDegrees:degrees(p.yaw),bounds:boxInfo(shape.aabb),
    worldMm:position(point),localMm:position(toLocal(p,point)),
    ...(end&&{track:{entryMm:position(end.entry),exitMm:position(end.exit),tangent:end.tangent}}),
    ...(delta&&other&&{targetId:target?.id,targetMm:position(other),deltaMm:position(delta),distanceMm:mm(Math.hypot(...delta)),
      direction:Math.hypot(...delta)>0?unit(delta):null,relativeYawDegrees:target&&degrees(target.yaw-p.yaw)}),
    drive,bodyCount:layout.length,bodies:layout.slice(0,16).map(limits),
    ...(detail&&{shapes:list.slice(offset,offset+16),shapeCount:list.length,nextShapeOffset:offset+16<list.length?offset+16:null}),
    surfaces:surfaces(doc),contactBounds:'Authored world AABB in mm. Shape coordinates are local to the indicated body, quaternion XYZW.'}
}

export function alignment(source:Part,p:Part) {
  const axis=rotated(driveAxis(source,1),yaw(source.yaw)),input=rotated(driveAxis(p),yaw(p.yaw))
  const from=localPoint(source,outputPort(source)),to=localPoint(p,inputPort(p)),v=diff(to,from)
  const axial=dot(v,axis)
  const perpendicular=mm(Math.hypot(...add(v,axis,-axial)))
  const angleDegrees=degrees(Math.acos(Math.min(1,Math.abs(dot(axis,input)))))
  const pair=p.kind==='spur'||p.kind==='bevel'?gearing(p):undefined
  return {source:source.id,driven:p.id,connected:p.ends?.[0]?.part===source.id,
    outputMm:position(from),inputMm:position(to),axis,axialMm:mm(axial),perpendicularMm:perpendicular,
    angleDegrees,aligned:perpendicular<.1&&angleDegrees<.05,transmission:transmission(p),
    ...(pair&&{mesh:{engaged:!!p.tune!.engaged,pitchRadiiMm:[mm(pair.a),mm(pair.b)],gapMm:mm(pair.gap),
      ratio:p.tune!.engaged?pair.ratio:null}}),
    note:'Alignment is geometric. Workshop shafts use explicit drive connections. Gear pairs mesh internally.'}
}

/** Clip a finite segment to the expanded oriented bounds of each collider. */
function crosses(piece:Piece,a:V3,b:V3,pad:number) {
  const start=new Vector3(...a).sub(piece.axis.center)
  const step=new Vector3(...b).sub(new Vector3(...a))
  const x=new Vector3(),y=new Vector3(),z=new Vector3()
  piece.axis.rotation.extractBasis(x,y,z)
  let lo=0,hi=1
  return [x,y,z].every((dir,i)=>{
    const origin=start.dot(dir),delta=step.dot(dir),radius=piece.half.getComponent(i)+pad
    if(Math.abs(delta)<1e-10)return Math.abs(origin)<=radius
    const l=(-radius-origin)/delta,h=(radius-origin)/delta
    lo=Math.max(lo,Math.min(l,h));hi=Math.min(hi,Math.max(l,h))
    return lo<=hi
  })
}

export function cableReport(doc:Machine,p:Part) {
  if(!p.ends||!(flexible(p)||line(p)))return
  const [a,b]=span(p,doc.parts)
  const route=cable(p,a,b,0,doc.parts)
  const x=toLocal(p,a),y=toLocal(p,b)
  let paths:V3[][]=[route.run?.points??(route.via?[a,route.via,b]:[a,b])]
  if(p.kind==='pulley'){
    const {left,right}=pulleyRoute(p,x,y)
    paths=[[a,localPoint(p,left.exit),localPoint(p,left.contact)],[localPoint(p,right.contact),localPoint(p,right.exit),b]]
  } else if(p.kind==='tackle'){
    const {left,from,to,last,peg}=tackleRoute(p,x,y)
    paths=[[a,localPoint(p,left.exit),localPoint(p,left.contact)],[localPoint(p,from),localPoint(p,to)],[localPoint(p,last),localPoint(p,peg)]]
  } else if(p.kind==='drum')paths=[[a,localPoint(p,drumRoute(p,x).start)]]
  const skip=new Set([p.id,...p.ends.map(e=>e?.part)])
  const obstructions=doc.parts.filter(q=>!skip.has(q.id)&&!flexible(q)&&volume(q).pieces.some(piece=>
    paths.some(path=>path.slice(1).some((b,i)=>crosses(piece,path[i],b,p.width/2)))))
  return {partId:p.id,lengthMm:mm(p.length),routedMm:mm(route.length),slackMm:mm(p.length-route.length),
    missing:p.ends.slice(0,p.kind==='drum'?1:2).flatMap((e,i)=>e?[]:[i?'B':'A']),
    segmentsMm:paths.map(path=>path.map(position)),possibleObstructions:obstructions.map(q=>q.id).slice(0,16),
    note:'Initial routed length. Straight runs tested against padded oriented bounds. Excludes endpoints, rim arcs, sag and movement.'}
}

/** Conservative swept volume. Hinges reserve a full turn even when stops restrict travel. */
export function sweepBounds(p:Part) {
  const result=volume(p).aabb.clone()
  let unrestricted=false
  for(const body of bodies(p)) {
    if(body.motion==='dynamic'||body.frame)unrestricted=true
    if(body.guide) {
      const axis=rotated(body.guide.axis,yaw(p.yaw))
      for(const d of body.guide.limits) result.union(volume(p).aabb.clone().translate(new Vector3(...axis).multiplyScalar(d)))
    }
    if(!body.hinge)continue
    const {anchor,axis}=body.hinge
    for(const shape of body.shapes) {
      const center=pointAt(body.pos,body.rot,shape.pos),v=diff(center,anchor),along=dot(v,axis)
      const origin=add(anchor,axis,along)
      const reach=Math.hypot(...add(v,axis,-along))+Math.hypot(...shape.size)/2
      result.expandByPoint(new Vector3(...origin).addScalar(reach))
      result.expandByPoint(new Vector3(...origin).addScalar(-reach))
    }
  }
  return {box:result,unrestricted}
}

export function clearance(doc:Machine,ids:string[],paddingMm:number) {
  const parts=ids.map(id=>find(doc,id)),selected=new Set(ids)
  const unsupported=new Set(openMounts(doc).map(p=>p.id))
  const checks=parts.map(p=>{
    const {box,unrestricted}=sweepBounds(p)
    const expanded=box.clone().expandByScalar(paddingMm/1000)
    const rest=doc.parts.filter(q=>q!==p)
    const nearby=rest.filter(q=>expanded.intersectsBox(volume(q).aabb))
    return {partId:p.id,unsupportedMount:unsupported.has(p.id),staticIntersections:rest.filter(q=>overlap(p,q)).map(q=>q.id).slice(0,16),
      sweptBounds:boxInfo(box),freeMotion:unrestricted,possibleInterference:nearby.slice(0,16).map(q=>q.id),nearbyCount:nearby.length,
      cable:cableReport(doc,p)}
  })
  return {placementError:placementProblem(doc.parts,selected,doc.space)??null,paddingMm,checks,
    evidence:'Calculated from starting shapes and joint limits. Swept bounds intentionally overestimate travel. Free bodies have no bounded sweep.',
    next:'Inspect possible contacts, then simulate and query events or trajectories. Intended contacts can be present.'}
}
