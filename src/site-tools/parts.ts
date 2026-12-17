import type { Catalog } from '../catalog/catalog'
import { mechanisms } from '../catalog/mechanisms'
import { geometryFields, property, type Field } from '../documents/fields'
import { Editor } from '../documents/editor'
import { connection, newPart, plus, round, suggest } from '../documents/placement'
import { materials, type Ends, type Machine, type Part, type V3 } from '../model'
import { bodies } from '../physics/layout'
import { capabilities } from './capabilities'
import { eyelets, pointAt } from '../props/anchors'
import { localPoint } from '../props/rig'
import { mountedEye } from '../props/cables'
import { device, pin, terminal, validPin } from '../props/power-layout'
import { clocked, shaft } from '../props/gearing'
import { boolean, choice, list, number, numericFields, object, partId, string, type Decoded } from './inputs'
import { partDetails, position } from './report'

export const name=string(80,'Display name.')
export const durationSeconds=number(1,60)
export const family=string(63,'Family ID from rg_list_parts.')
export const variant=string(63,'Preset ID from rg_describe_part. Defaults to the family preset.')
export const vector=list(number(-60000,60000),3,false,3)
const adjustments={
  message:string(7,'Split-flap sign only. Up to seven letters, digits, spaces or ! ? . -',/^[A-Za-z0-9 !?.-]{1,7}$/),
  name,positionMm:vector,offsetMm:vector,relativeTo:partId,localMm:vector,yawDegrees:number(-360,360),
  snapTo:partId,material:choice(materials),profile:choice(['straight','curve','switchback']),
  values:numericFields('Inspector keys and units from rg_describe_part, e.g. length in mm, mass in g, angle in degrees, pivot in percent.'),
  settings:numericFields('Mechanism parameters from rg_describe_part, in their listed units.'),
}
export const addition=object({id:partId,family},{variant,...adjustments})
export const update=object({id:partId},adjustments)
export const attachment=object({partId,end:choice(['A','B','drive'])},{
  targetId:partId,terminal:choice(['A','B']),anchor:number(0,511,true),body:partId,localMm:vector,disconnect:boolean,
})

export function find(doc:Machine,id:string) {
  const part=doc.parts.find(p=>p.id===id)
  if (!part) throw new Error('Unknown part '+id+'. Check rg_inspect_machine.')
  return part
}

export const integerSetting=(key:string)=>['prime','enabled','latch','slots','input','output','teeth','engaged'].includes(key)
export function fields(p:Part):Field[] {
  return [...geometryFields(p),...(mechanisms[p.kind].motion==='fixed' ? [] : ['mass' as const]),'friction','bounce']
}

export function describe(catalog:Catalog,doc:Machine,args:{family?:string;variant?:string;partId?:string;anchorOffset?:number}) {
  if (!!args.family===!!args.partId || args.partId && args.variant)
    throw new Error('Supply a family and optional variant, or an existing partId.')
  const actual=args.partId ? find(doc,args.partId) : undefined
  const f=actual ? catalog.families.find(f=>f.kind===actual.kind) : catalog.get(args.family!)
  if (!f) throw new Error('Unknown family. Search with rg_list_parts.')
  const p=actual ?? catalog.sample(catalog.choose(f.id,args.variant))
  const m=mechanisms[p.kind]
  const preset=catalog.sample(catalog.choose(f.id,args.variant))
  const anchors=p.ends && !clocked(p) ? [] : eyelets(p)
  const offset=args.anchorOffset??0
  const layout=bodies(p)
  return {
    ...capabilities(p,f),shelfFinishes:f.finishes,
    ...(p.kind==='ramp'&&{profiles:['curve','switchback','straight']}),
    bodyCount:layout.length,bodies:layout.slice(0,24).map(b=>({key:b.key,motion:b.motion})),
    pose:actual?'authored world coordinates':'template at origin, replace sample with your part ID',
    family:f.id,kind:p.kind,name:p.name,summary:f.summary,variants:f.variants.map(({id,label})=>({id,label})),
    defaultVariant:f.default,materials:m.finishes??materials,motion:m.motion,signal:m.signal??m.voice??null,
    ...partDetails(p),
    values:fields(p).map(key=>{
      const {label,unit,min,max,step,factor}=property(p,key)
      return {key,sweepKey:'values.'+key,label,unit,min,max,step,default:round(preset[key]*factor),value:round(p[key]*factor),
        ...(key==='count'&&{integer:true})}
    }),
    settings:Object.entries(m.parameters??{}).map(([key,param])=>({key,sweepKey:'settings.'+key,...param,default:preset.tune![key],value:p.tune![key],
      ...(integerSetting(key)&&{integer:true})})),
    endsAvailable:!p.ends ? [] : clocked(p) ? ['drive'] : p.kind==='drum' ? ['A'] : ['A','B'],
    driveSource:clocked(p),
    anchorCount:anchors.length,nextAnchorOffset:offset+32<anchors.length?offset+32:null,
    anchors:anchors.slice(offset,offset+32).map(({label,eye},i)=>{
      const body=layout.find(b=>b.key===p.id+':'+eye.body)!
      const point=pointAt(body.pos,body.rot,mountedEye(p,eye,actual?doc.parts:[]))
      return {index:offset+i,label,body:eye.body,localMm:position(eye.local),worldMm:position(point),
        ...(validPin(p,eye)&&{terminal:pin(eye)?'B':'A'})}
    }),
    snapTargets:catalog.families.filter(target=>connection(p,catalog.sample(catalog.choose(target.id)))).map(t=>t.id),
  }
}

export function metres(v:number[]):V3 { return [v[0]/1000,v[1]/1000,v[2]/1000] }

export function patch(doc:Machine,p:Part,options:Decoded<typeof update>&{variant?:string},adding=false) {
  const {name,positionMm,offsetMm,snapTo,yawDegrees,material,profile,values,settings}=options
  const changes:Partial<Part>={}
  if (name) changes.name=name
  if (options.message!==undefined) {
    if (p.kind!=='sign') throw new Error('Only split-flap signs accept message.')
    changes.message=options.message.trim().toUpperCase()
  }
  if (material) {
    if (mechanisms[p.kind].finishes && !mechanisms[p.kind].finishes!.includes(material))
      throw new Error('Choose a finish for '+p.id+' from '+mechanisms[p.kind].finishes!.join(', ')+'.')
    changes.material=material
  }
  if (profile) {
    if (p.kind!=='ramp') throw new Error('Only ramps support a profile.')
    changes.profile=profile==='curve' ? undefined : profile
    if (profile==='straight') changes.bend=0
  }
  const editable=fields({...p,...changes})
  for (const [k,v] of Object.entries(values??{})) {
    const key=editable.find(key=>key===k)
    if (!key) throw new Error('Unknown field '+k+' for '+p.kind+'. Check rg_describe_part.')
    const {min,max,factor,unit}=property(p,key)
    if (v<min || v>max || (k==='count' && !Number.isInteger(v)))
      throw new Error('Check '+k+' for '+p.id+' ('+min+'–'+max+' '+unit+').')
    changes[key]=round(v/factor)
  }
  if (settings) {
    const parameters=mechanisms[p.kind].parameters
    for (const [key,value] of Object.entries(settings)) {
      if (!parameters || !Object.hasOwn(parameters,key)) throw new Error('Unknown setting '+key+' for '+p.kind+'.')
      const {min,max}=parameters[key]
      if (value<min || value>max) throw new Error('Check '+key+' ('+min+'–'+max+').')
    }
    changes.tune={...p.tune,...settings}
  }
  if ([positionMm,snapTo,options.relativeTo].filter(Boolean).length>1)
    throw new Error('Choose one of positionMm, relativeTo or snapTo.')
  if (options.localMm && !options.relativeTo) throw new Error('Specify relativeTo for localMm.')
  if (options.relativeTo) {
    const target=find(doc,options.relativeTo)
    if (p.id===target.id) throw new Error('Use a different reference part.')
    changes.pos=localPoint(target,metres(options.localMm??[0,0,0]))
    changes.yaw=target.yaw
  } else if (snapTo) {
    if (snapTo===p.id) throw new Error('A part cannot snap to itself.')
    const target=find(doc,snapTo)
    // Use the shelf's fitted marble or light striker only for an uncustomized addition.
    const adaptive=adding && target.kind!=='support' && !options.variant && !values && !settings && !material
    const plan=connection({...p,...changes},target,adaptive)
    if (!plan) throw new Error('No snap rule for '+p.id+' on '+snapTo+'. Use positionMm instead.')
    if (plan.problem) throw new Error(plan.problem)
    if (adaptive) Object.assign(changes,plan.part)
    changes.pos=plan.part.pos
    changes.yaw=plan.part.yaw
  } else if (positionMm) changes.pos=metres(positionMm)
  else if (adding) changes.pos=suggest(doc,{...p,...changes},undefined,undefined,false).part.pos
  if (offsetMm) changes.pos=plus(changes.pos??p.pos,metres(offsetMm))
  if (yawDegrees!==undefined) changes.yaw=yawDegrees*Math.PI/180
  if (!Object.keys(changes).length) throw new Error('Specify at least one change for '+p.id+'.')
  return changes
}

export function add(editor:Editor,catalog:Catalog,parts:Decoded<typeof addition>[]) {
  for (const item of parts) {
    const recipe=catalog.sample(catalog.choose(item.family,item.variant))
    const part=newPart(recipe.kind,editor.doc.parts,recipe,item.id)
    editor.add(part.kind,{...part,...patch(editor.doc,part,item,true)})
  }
  return parts.map(p=>p.id)
}

export function modify(editor:Editor,args:{parts?:Decoded<typeof update>[];name?:string;durationSeconds?:number;space?:Machine['space']}) {
  if (args.name || args.durationSeconds || args.space) editor.commit({...editor.doc,name:args.name??editor.doc.name,space:args.space??editor.doc.space,
    duration:args.durationSeconds??editor.doc.duration})
  for (const item of args.parts??[]) {
    const part=find(editor.doc,item.id)
    editor.modify(part,patch(editor.doc,part,item))
  }
  return args.parts?.map(p=>p.id)??[]
}

function endpoint(doc:Machine,options:Decoded<typeof attachment>) {
  const {targetId,disconnect,end,anchor,body,localMm}=options
  const custom=body!==undefined || localMm!==undefined
  if (disconnect) {
    if (targetId || options.terminal || anchor!==undefined || custom) throw new Error('Disconnect takes no target or anchor.')
    return null
  }
  if (!targetId) throw new Error('Supply targetId or disconnect.')
  const target=find(doc,targetId)
  if (options.terminal) {
    if(!device(target) || find(doc,options.partId).kind!=='lead' || custom || anchor!==undefined)
      throw new Error('Use terminal A or B only on leads with an electrical target. Omit anchor, body and localMm.')
    return terminal(target,options.terminal==='A'?0:1)
  }
  if (end==='drive') {
    if (!clocked(target) || anchor!==undefined || custom) throw new Error('A drive needs an output shaft.')
    return shaft(target)
  }
  if (custom) {
    if (!body || !localMm || anchor!==undefined) throw new Error('Supply body and localMm together, without anchor.')
    return {part:targetId,body,local:metres(localMm)}
  }
  const point=eyelets(target)[anchor??0]
  if (!point) throw new Error('Unknown anchor. Use rg_describe_part with the target partId.')
  return point.eye
}

export function connect(editor:Editor,connections:Decoded<typeof attachment>[]) {
  // Check all link constraints together so a batch can swap two ends.
  const changed=new Map<string,Part>()
  for (const item of connections) {
    const p=changed.get(item.partId)??find(editor.doc,item.partId)
    if (!p.ends || clocked(p)!==(item.end==='drive') || (p.kind==='drum' && item.end==='B'))
      throw new Error('No '+item.end+' connection on '+p.id+'.')
    const ends:Ends=[...p.ends]
    const next=endpoint(editor.doc,item)
    if(p.kind==='lead' && next && !validPin(find(editor.doc,next.part),next))
      throw new Error('Specify terminal A or B on an electrical module to connect this lead.')
    ends[item.end==='B'?1:0]=next
    changed.set(p.id,{...p,ends})
  }
  editor.edit([...changed.values()])
  return [...changed.keys()]
}

export function select(editor:Editor,ids:string[]) {
  for (const id of ids) find(editor.doc,id)
  editor.ids=ids
}
