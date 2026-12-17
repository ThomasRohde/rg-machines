import type { Machine } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { property } from '../documents/fields'
import { Editor } from '../documents/editor'
import { round } from '../documents/placement'
import { list, number, object, partId, revision, string, type Decoded } from './inputs'
import { fields, find, integerSetting, modify, type update } from './parts'
import { checkGoals, type GoalSet } from './goals'

const key=string(64,'xMm, yMm, zMm, yawDegrees or a sweepKey from rg_describe_part, e.g. values.height or settings.wind.',
  /^(?:[xyz]Mm|yawDegrees|(?:settings|values)\.[a-zA-Z][a-zA-Z0-9]*)$/)
const value=number(-1000000,1000000)
const parameter=object({partId,key},{values:list(value,36,true),min:value,max:value,steps:number(2,36,true)})
const perturbation=object({partId,key,offset:value})
export const experimentRequest=object({revision,parameters:list(parameter,3)},{
  goalId:string(80,'Expected goalId from rg_define_goals.'),candidateBudget:number(1,36,true),
  maxSimulations:number(1,72,true),perturbations:list(perturbation,4),
})

type Input=Decoded<typeof experimentRequest>
export type Setting={partId:string;key:string;value:number}
export type Adjustment=Decoded<typeof perturbation>
export type Plan=ReturnType<typeof planExperiment>

const coordinates=['xMm','yMm','zMm']
function parameterInfo(doc:Machine,{partId,key}:{partId:string;key:string}) {
  const part=find(doc,partId),axis=coordinates.indexOf(key)
  if(axis>=0)return {base:part.pos[axis]*1000,min:-60000,max:60000,unit:'mm',integer:false}
  if(key==='yawDegrees')return {base:part.yaw*180/Math.PI,min:-360,max:360,unit:'°',integer:false}
  const [field,k]=key.split('.')
  if(field==='settings'){
    const params=mechanisms[part.kind].parameters
    if(params&&Object.hasOwn(params,k)){
      const {min,max,unit}=params[k]
      return {base:part.tune![k],min,max,unit,integer:integerSetting(k)}
    }
  }else if(field==='values'){
    const match=fields(part).find(f=>f===k)
    if(match){
      const {min,max,unit,factor}=property(part,match)
      return {base:part[match]*factor,min,max,unit,integer:k==='count'}
    }
  }
  throw new Error('Unknown parameter '+key+' for '+part.id+'. Check sweepKey in rg_describe_part.')
}

function bounds(info:ReturnType<typeof parameterInfo>,n:number,label:string) {
  if(!(n>=info.min&&n<=info.max)||info.integer&&!Number.isInteger(n))
    throw new Error('Check '+label+' ('+info.min+' to '+info.max+' '+info.unit+(info.integer?', whole numbers':'')+').')
}
const id=(s:{partId:string;key:string})=>s.partId+':'+s.key

/** Construct an explicit grid before allocating a worker. No adaptive or repeated trials. */
export function planExperiment(doc:Machine,goalSet:GoalSet,a:Input) {
  if(a.goalId&&a.goalId!==goalSet.goalId)throw new Error('Goals changed. Refresh goalId with rg_inspect_machine.')
  checkGoals(doc,goalSet.goals)
  if(new Set(a.parameters.map(id)).size!==a.parameters.length)throw new Error('Specify each varied parameter once.')
  const axes=a.parameters.map(p=>{
    const {partId,key,min,max,steps}=p,info=parameterInfo(doc,p)
    let values=p.values
    if(values){
      if([min,max,steps].some(x=>x!==undefined))throw new Error('Use either values or min, max and steps.')
    }else{
      if(min===undefined||max===undefined||steps===undefined||min>=max)
        throw new Error('Use a list of values or increasing min and max with steps (number of points including endpoints).')
      values=Array.from({length:steps},(_,i)=>i===steps-1?max:round(min+(max-min)*i/(steps-1)))
    }
    for(const n of values)bounds(info,n,id(p))
    if(new Set(values.map(round)).size!==values.length)throw new Error('Use distinct values at workshop precision.')
    return {partId,key,base:info.base,unit:info.unit,values}
  })
  const budget=a.candidateBudget??12
  const combinations=axes.reduce((n,axis)=>n*axis.values.length,1)
  if(combinations>budget)throw new Error('Grid has '+combinations+' entries, exceeding candidateBudget '+budget+'. Use a smaller grid or explicitly request up to 36.')
  const adjustments=a.perturbations??[]
  if(new Set(adjustments.map(p=>id(p)+'/'+p.offset)).size!==adjustments.length)throw new Error('Use unique perturbations.')
  for(const p of adjustments){
    if(!round(p.offset))throw new Error('A perturbation must have a nonzero offset.')
    const info=parameterInfo(doc,p)
    for(const n of [info.base,...axes.find(x=>id(x)===id(p))?.values??[]])bounds(info,round(n+p.offset),id(p))
  }
  const baseline=axes.map(a=>a.base)
  let grid:number[][]=[[]]
  for(const axis of axes)grid=grid.flatMap(row=>axis.values.map(v=>[...row,v]))
  const candidates=grid.filter(row=>row.some((v,i)=>Math.abs(v-baseline[i])>1e-9))
  if(!candidates.length&&!adjustments.length)throw new Error('Every parameter is unchanged. Choose different values or add perturbations.')
  const trials=(candidates.length+1)*(adjustments.length+1)
  if(trials>(a.maxSimulations??72)||trials*doc.duration>1200)
    throw new Error('Plan needs '+trials+' trials. Reduce the grid, duration or offsets. At most '+(a.maxSimulations??72)+' trials and 1200 simulated seconds including the baseline.')
  return {doc,goalSet,axes,adjustments,baseline,candidates,trials,revision:a.revision}
}

export function settingsFor(plan:Plan,row:number[]) {
  return plan.axes.map(({partId,key},i)=>({partId,key,value:row[i]}))
}

export function vary(doc:Machine,settings:Setting[]) {
  const editor=new Editor(doc)
  const updates=new Map<string,Decoded<typeof update>>()
  for(const {partId,key,value} of settings) {
    const p=find(doc,partId)
    const item:Decoded<typeof update>=updates.get(partId)??{id:partId}
    const axis=coordinates.indexOf(key)
    if(axis>=0){
      item.positionMm??=p.pos.map(n=>n*1000)
      item.positionMm[axis]=value
    }else if(key==='yawDegrees')item.yawDegrees=value
    else {
      const [group,field]=key.split('.')
      if(group==='values')item.values={...item.values,[field]:value}
      else item.settings={...item.settings,[field]:value}
    }
    updates.set(partId,item)
  }
  modify(editor,{parts:[...updates.values()]})
  for(const param of settings)if(Math.abs(parameterInfo(editor.doc,param).base-param.value)>1e-7)
    throw new Error('A dependent edit changed '+id(param)+'. Test these parameters separately.')
  return editor.doc
}

export function perturb(doc:Machine,a:Adjustment) {
  const {partId,key}=a,info=parameterInfo(doc,a),value=round(info.base+a.offset)
  bounds(info,value,id(a))
  return vary(doc,[{partId,key,value}])
}
