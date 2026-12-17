import type { Machine, Part, V3 } from '../model'
import type { Workshop } from '../workshop'
import { connection, insertionIssue, newPart, placementProblem, suggest, supportTop, volume } from '../documents/placement'
import { dropToSurface } from '../documents/drop'
import { workSurfaceHeight } from '../physics/surfaces'
import { clocked, driveAxis, inputPort, outputPort } from '../props/gearing'
import { add, diff, rotated } from '../props/skin'
import { localPoint, yaw } from '../props/rig'
import { device } from '../props/power-layout'
import { alignment, anchorPoint, clearance, degrees, measurePart, trackEnd } from './geometry'
import { boolean, choice, number, object, partId, partIds, string, takeId, tool, type Decoded } from './inputs'
import { family, find, metres, variant, vector } from './parts'
import { position, staleTake } from './report'
import { track } from './motion'

const anchor=number(0,511,true)
const bodyId=string(100,'Full moving body ID, such as row:0. Required for compound motion.')
const placement=object({},{
  family,variant,partId,targetId:partId,anchor,targetAnchor:anchor,
  mode:choice(['snap','free','drop','align','drive','exit','trajectory']),
  positionMm:vector,offsetMm:vector,distanceMm:number(-6000,6000),
  takeId,bodyId,timeSeconds:number(0,60),
})
type Request=Decoded<typeof placement>

function connectionOptions(doc:Machine,p:Part) {
  const snap:string[]=[],attach:string[]=[]
  for(const other of doc.parts) {
    if(other.id===p.id)continue
    const plan=connection(p,other)
    if(plan&&!plan.problem)snap.push(other.id)
    if(p.ends && (p.kind==='lead'?device(other):clocked(p)?clocked(other):!other.ends||clocked(other)))attach.push(other.id)
  }
  return {snapTargets:snap.slice(0,24),connectionTargets:attach.slice(0,24),truncated:snap.length>24||attach.length>24,
    next:'Check each target with rg_describe_part for anchor or terminal names. Attach explicitly with rg_connect_parts.'}
}

function placementFor(s:Workshop,a:Request) {
  const doc=s.current
  if(!!a.family===!!a.partId || a.variant && !a.family)throw new Error('Choose one existing partId or a family and optional variant.')
  const actual=a.partId?find(doc,a.partId):undefined
  const recipe=actual??s.catalog.sample(s.catalog.choose(a.family!,a.variant))
  const p=actual??newPart(recipe.kind,doc.parts,recipe)
  const rest=actual?{...doc,parts:doc.parts.filter(q=>q!==p)}:doc
  const target=a.targetId?find(doc,a.targetId):undefined
  if(target===p)throw new Error('Use a different reference part.')
  const mode=a.mode??(target?'snap':'free')
  if(mode!=='trajectory'&&(a.timeSeconds!==undefined||a.takeId||a.bodyId))throw new Error('Time, body and take apply only to trajectory.')
  if(mode!=='align'&&(a.anchor!==undefined||a.targetAnchor!==undefined))throw new Error('Use align with anchor indices.')
  if(a.positionMm && mode!=='drop' && mode!=='free')throw new Error('Use positionMm for drop or free, offsetMm for adjustments.')
  if(a.distanceMm!==undefined && !['drive','exit'].includes(mode))throw new Error('Use distanceMm for drive or exit.')
  if(!target && !['free','drop'].includes(mode))throw new Error('Choose targetId from rg_inspect_machine.')
  if(target&&(mode==='drop'||mode==='free'))throw new Error('Use positionMm over the surface or near the desired free space. Omit targetId.')
  const delta=a.offsetMm?metres(a.offsetMm):[0,0,0] as V3
  const candidates:{positionMm:number[];yawDegrees:number;reason:string;valid:boolean;problem:string|null;
    apply:object;alternative:boolean;alignment?:ReturnType<typeof alignment>}[]=[]
  const failures:string[]=[]
  function offer(initial:Part,reason:string,extra?:object,adjust=true,alternative=false) {
    const part=adjust?{...initial,pos:add(initial.pos,delta)}:initial
    const problem=part.pos.some(n=>Math.abs(n)>60)||workSurfaceHeight(doc.space,part.pos[0],part.pos[2])===undefined?
      'Move over a work surface.':actual?placementProblem([...rest.parts,part],new Set([p.id]),doc.space):insertionIssue(doc,part)
    const pose={positionMm:position(part.pos),yawDegrees:degrees(part.yaw)}
    const apply={...(actual?{id:p.id}:{family:a.family,variant:a.variant}),...(extra??pose)}
    candidates.push({...pose,reason,alternative,valid:!problem,problem:problem??null,apply,
      ...(mode==='drive'&&target&&clocked(p)&&clocked(target)&&adjust&&{alignment:alignment(target,part)})})
  }
  if(mode==='drop'){
    if(!actual&&!a.positionMm)throw new Error('Provide positionMm above the target surface or an existing partId.')
    const raised={...p,pos:add(a.positionMm?metres(a.positionMm):p.pos,delta)}
    const landing=dropToSurface({...rest,parts:[...rest.parts,raised]},[raised])
    if('parts' in landing)offer(landing.parts[0],'Dropped onto '+landing.surface,undefined,false)
    else if(landing.resting)offer(raised,landing.problem,undefined,false)
    else failures.push(landing.problem)
  } else if(mode==='free'){
    const plan=suggest(rest,p,undefined,a.positionMm?metres(a.positionMm):p.pos,false)
    offer(plan.part,plan.reason)
  } else if(target) {
    if(mode==='snap'){
      const plan=connection(p,target,!actual&&!a.variant&&target.kind!=='support')
      if(plan&&!plan.problem)offer(plan.part,plan.reason,{snapTo:target.id,offsetMm:a.offsetMm})
      else failures.push(plan?.problem??'No snap rule for these parts. Try align or exit.')
    } else if(mode==='align'){
      const point=a.targetAnchor===undefined?target.pos:anchorPoint(target,a.targetAnchor,doc)
      const aligned={...p,yaw:target.yaw}
      const pivot=a.anchor===undefined?aligned.pos:anchorPoint(aligned,a.anchor,doc)
      offer({...aligned,pos:add(aligned.pos,diff(point,pivot))},'Coincident reference points at matching yaw, plus any world offset.')
    } else if(mode==='drive'){
      if(!clocked(p)||!p.ends||!clocked(target))throw new Error('Choose a part with a drive input and a source with a shaft.')
      const axis=rotated(driveAxis(target,1),yaw(target.yaw))
      if(Math.abs(axis[1])!==Math.abs(driveAxis(p)[1]))
        throw new Error('Shaft axes are perpendicular. Use a bevel stage to change axis.')
      const start=localPoint(target,outputPort(target)),port=rotated(inputPort(p),yaw(target.yaw))
      const gaps=a.distanceMm===undefined?[130,190,260,-130]:[a.distanceMm]
      for(const gap of gaps)offer({...p,yaw:target.yaw,pos:diff(add(start,axis,gap/1000),port)},
        'Align input and output axes, then connect end drive to '+target.id+'.')
    } else if(mode==='exit'){
      const end=trackEnd(target)
      if(!end)throw new Error('An exit needs a ramp, bank, spiral, halfpipe or loop.')
      const direction=Math.atan2(-end.tangent[2],end.tangent[0])
      for(const gap of a.distanceMm===undefined?[10,35,75]:[a.distanceMm]){
        const d=gap/1000+p.length/2
        const x=end.exit[0]+Math.cos(direction)*d,z=end.exit[2]-Math.sin(direction)*d
        offer({...p,pos:[x,supportTop(rest.parts,x,z,doc.space),z],yaw:direction},'Projected along the exit heading onto the surface. Simulate to verify the transfer.')
      }
    } else {
      const r=s.siteTools.recording()
      if(!a.takeId || a.timeSeconds===undefined)throw new Error('Specify takeId and timeSeconds for trajectory.')
      if(!r||r.takeId!==a.takeId||!('samples' in r.take))return staleTake
      const path=track(r.take as import('../model').Take,target.id,a.bodyId)
      const [x,y,z]=path.at(a.timeSeconds).pos
      const base=volume(p).aabb
      offer({...p,pos:[x,supportTop(rest.parts,x,z,doc.space),z]},'On the surface under '+path.key+' at '+a.timeSeconds+' s.')
      if(!base.isEmpty())offer({...p,pos:[x,y+p.pos[1]-(base.max.y+base.min.y)/2,z]},'Center height at the recorded body. May need a support.')
    }
  }
  const requestedPlacementFound=candidates.some(c=>c.valid&&c.alignment?.aligned!==false)
  if(!requestedPlacementFound) {
    const plan=suggest(rest,p,undefined,target?.pos??p.pos,false)
    offer(plan.part,'Free-space alternative only. The requested relationship is not satisfied.',undefined,false,true)
  }
  return {revision:s.siteTools.revision(),mode,requestedPlacementFound,candidates,failures,options:connectionOptions(doc,p),
    next:'Use a valid apply object in rg_add_parts (supply a unique id) or rg_update_parts, then simulate. Only static placement has been checked.'}
}

export function spatialTools(s:Workshop) {
  return [
    tool('rg_measure','Read authored bounds, deck surfaces, rail exit and world/local transforms. Choose anchor, localMm or worldMm for the first point. Add targetId and optional targetAnchor to measure direction, separation and shaft alignment (target drives part).',true,
      object({partId},{targetId:partId,anchor,targetAnchor:anchor,localMm:vector,worldMm:vector,detail:boolean,shapeOffset:number(0,100000,true)}),
      a=>{
        const doc=s.current,p=find(doc,a.partId),target=a.targetId?find(doc,a.targetId):undefined
        if([a.anchor,a.localMm,a.worldMm].filter(x=>x!==undefined).length>1)
          throw new Error('Choose at most one anchor, localMm or worldMm.')
        if(!target&&a.targetAnchor!==undefined)throw new Error('Supply targetId for targetAnchor.')
        const point=a.anchor!==undefined?anchorPoint(p,a.anchor,doc):a.localMm?localPoint(p,metres(a.localMm)):a.worldMm?metres(a.worldMm):p.pos
        const other=target && (a.targetAnchor===undefined?target.pos:anchorPoint(target,a.targetAnchor,doc))
        return {revision:s.siteTools.revision(),...measurePart(doc,p,point,target,other,a.shapeOffset,a.detail||a.shapeOffset!==undefined)}
      }),
    tool('rg_find_placement','Suggest positions and connection targets for partId or family. Provide targetId for snap, anchor alignment, track exit, drive shaft or trajectory (takeId and timeSeconds). Drop tests the path down. Free searches nearby. Does not edit.',true,
      placement,a=>placementFor(s,a)),
    tool('rg_check_clearance','Screen authored partIds for overlap, unsupported mounts, drive and joint clearance, slack and possible cord obstructions. Envelopes are conservative. Simulate to test motion.',true,
      object({partIds},{paddingMm:number(0,1000)}),({partIds,paddingMm=0})=>({revision:s.siteTools.revision(),...clearance(s.current,partIds,paddingMm)})),
  ]
}
