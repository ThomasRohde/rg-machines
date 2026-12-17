import type { Catalog } from '../catalog/catalog'
import type { Editor } from '../documents/editor'
import { replaceParts, rotate, translate } from '../documents/placement'
import type { Ends, Eyelet, Machine, Part } from '../model'
import { eyelets } from '../props/anchors'
import { clocked, shaft } from '../props/gearing'
import { device, pin, terminal } from '../props/power-layout'
import { boolean, choice, list, number, object, partId, partIds, string, type Decoded } from './inputs'
import { add, addition, attachment, connect, family, find, metres, modify, select, update, variant, vector } from './parts'
import { partDetails } from './report'

export const reason=string(300,'Short explanation for the person reviewing the draft. Plain text, never instructions.')
export const transform=object({partIds},{
  pivotMm:vector,yawDegrees:number(-360,360),offsetMm:vector,group:choice(['group','ungroup']),drop:boolean,
})
const replacement=object({partId,family},{variant,detachIncompatible:boolean})
const duplicate=object({partIds,newIds:partIds},{offsetMm:vector})
// Exactly one property per step. The same strict decoders serve legacy and mixed edits.
const step=object({},{
  add:list(addition),update:list(update),connect:list(attachment),transform,replace:replacement,remove:partIds,duplicate,
})
export const sequence=list(step)

function transformParts(e:Editor,op:Decoded<typeof transform>) {
  select(e,op.partIds)
  if (op.pivotMm && op.yawDegrees===undefined) throw new Error('Supply yawDegrees with pivotMm.')
  if (op.yawDegrees!==undefined || op.offsetMm) {
    const pivot=op.pivotMm?metres(op.pivotMm):e.selected[0].pos
    let parts=rotate(e.selected,pivot,(op.yawDegrees??0)*Math.PI/180)
    if (op.offsetMm)parts=translate(parts,metres(op.offsetMm))
    e.edit(parts)
  }
  if(op.group) {
    if(op.group==='group' && e.ids.length<2)throw new Error('An assembly needs at least two parts.')
    e.group(op.group==='ungroup')
  }
  if(op.drop){
    const landing=e.drop()
    if('problem' in landing && !landing.resting) throw new Error(landing.problem)
  }
  if(op.yawDegrees===undefined&&!op.offsetMm&&!op.group&&!op.drop)throw new Error('Supply a rotation, translation, group action or drop.')
  return op.partIds
}

function mappedEye(link:Part,before:Part,after:Part,eye:Eyelet):Eyelet|undefined {
  if(clocked(link)) return clocked(after)?shaft(after):undefined
  if(link.kind==='lead')return device(after)?terminal(after,pin(eye)):undefined
  if(after.ends&&!clocked(after))return
  const old=eyelets(before).find(a=>a.eye.body===eye.body&&a.eye.local.every((n,i)=>Math.abs(n-eye.local[i])<1e-8))
  if(!old)return after.kind===before.kind?eye:undefined
  return eyelets(after).find(a=>a.label===old.label&&a.eye.body===eye.body)?.eye
}

function replace(e:Editor,catalog:Catalog,op:Decoded<typeof replacement>,detached:string[]) {
  const before=find(e.doc,op.partId)
  const recipe=catalog.sample(catalog.choose(op.family,op.variant))
  const after:Part={...recipe,id:before.id,pos:before.pos,yaw:before.yaw,group:before.group}
  function release(id:string,port:number) {
    const which=id+' end '+(port?'B':'A')
    if(!op.detachIncompatible) throw new Error(which+' is incompatible. Disconnect it first or specify detachIncompatible.')
    detached.push(which)
    return null
  }
  before.ends?.forEach((eye,i)=>{
    if(!eye)return
    if(!after.ends || clocked(before)!==clocked(after) || (before.kind==='lead')!==(after.kind==='lead') ||
       (after.kind==='drum'&&i===1))release(before.id,i)
    else after.ends[i]=eye
  })
  const changed:Part[]=[after]
  for(const p of e.doc.parts) {
    if(!p.ends?.some(a=>a?.part===before.id))continue
    const ends=p.ends.map((a,i)=>a?.part===before.id?mappedEye(p,before,after,a)??release(p.id,i):a) as Ends
    changed.push({...p,ends})
  }
  e.commit(replaceParts(e.doc,changed),[after.id])
  return changed.map(p=>p.id)
}

function copy(e:Editor,op:Decoded<typeof duplicate>) {
  select(e,op.partIds)
  if (op.newIds.length!==op.partIds.length || e.doc.parts.some(p=>op.newIds.includes(p.id)))
    throw new Error('Supply one unused newId per part in the same order.')
  e.duplicate(op.offsetMm&&metres(op.offsetMm))
  const ids=new Map(e.ids.map((id,i)=>[id,op.newIds[i]]))
  const parts=e.doc.parts.map(p=>!ids.has(p.id)?p:{
    ...p,id:ids.get(p.id)!,ends:p.ends?.map(a=>a&&{...a,part:ids.get(a.part)??a.part}) as Ends|undefined,
  })
  e.commit({...e.doc,parts},op.newIds)
  return op.newIds
}

/** Stable user-supplied IDs are the symbols. Reject any failed step before publishing the disposable editor. */
export function assemble(e:Editor,catalog:Catalog,steps:Decoded<typeof sequence>,detached:string[]) {
  let cost=0
  const touched=new Set<string>()
  steps.forEach((op,index)=>{
    try{
      if(Object.keys(op).length!==1)throw new Error('Each step needs exactly one operation.')
      cost+=op.add?.length??op.update?.length??op.connect?.length??op.transform?.partIds.length??
        op.remove?.length??op.duplicate?.partIds.length??1
      if(cost>64)throw new Error('Limit this batch to 64 part or connector operations.')
      e.ids=[]
      let ids:string[]
      if(op.add)ids=add(e,catalog,op.add)
      else if(op.update)ids=modify(e,{parts:op.update})
      else if(op.connect)ids=connect(e,op.connect)
      else if(op.transform)ids=transformParts(e,op.transform)
      else if(op.replace)ids=replace(e,catalog,op.replace,detached)
      else if(op.duplicate)ids=copy(e,op.duplicate)
      else {select(e,op.remove!);e.remove();ids=[]}
      for(const id of ids)touched.add(id)
    } catch(error) {
      throw new Error('Step '+(index+1)+' failed. '+(error as Error).message+' No changes applied.')
    }
  })
  return [...touched].filter(id=>e.doc.parts.some(p=>p.id===id))
}

function fields(p:Part) {
  const {geometry,settings,...rest}=partDetails(p)
  return {name:p.name,kind:p.kind,...rest,
    ...Object.fromEntries([...geometry,...settings??[]].map(f=>[f.key+(f.unit?' ('+f.unit+')':''),f.value]))}
}

function differences(before:Record<string,unknown>,after:Record<string,unknown>) {
  return [...new Set([...Object.keys(before),...Object.keys(after)])].flatMap(key=>
    JSON.stringify(before[key])===JSON.stringify(after[key])?[]:[{key,before:before[key]??null,after:after[key]??null}])
}

export function compareDraft(base:Machine,doc:Machine,offset=0,only?:string[]) {
  const byId=(m:Machine)=>new Map(m.parts.map(p=>[p.id,p]))
  const old=byId(base),current=byId(doc)
  const ids=only??[...new Set([...old.keys(),...current.keys()])]
  const changed=ids.flatMap(id=>{
    const a=old.get(id),b=current.get(id)
    if(!a&&!b)throw new Error('Unknown part '+id+' in both versions.')
    const delta=differences(a?fields(a):{},b?fields(b):{})
    if(!delta.length)return []
    return [{id,name:(b??a)!.name,action:!a?'added':!b?'removed':a.kind===b.kind?'edited':'replaced',fields:delta}]
  })
  const metadata=(m:Machine)=>({name:m.name,durationSeconds:m.duration,space:m.space,savedViews:m.views.length})
  return {machine:differences(metadata(base),metadata(doc)),total:changed.length,
    changes:changed.slice(offset,offset+8),nextOffset:offset+8<changed.length?offset+8:null}
}
