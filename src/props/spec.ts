import type { Addition, Finish, Part, V3 } from '../model.ts'
import type { Adjustable, Mechanism, Parameter } from '../catalog/mechanisms.ts'

export interface Spec extends Mechanism {
  name:string
  defaults:Partial<Part>
}
export const param=(label:string,unit:string,value:number,min:number,max:number,step=1):Parameter=>
  ({label,unit,value,min,max,step})

/** Stock measurements in mm and grams. The stored design is always SI. */
export function define(name:string, motion:Mechanism['motion'], size:V3, grams:number, finishes:Finish[],
  fields:Adjustable[], extras:Partial<Mechanism>={}, values:Partial<Part>={}):Spec {
  const [length,height,width]=size.map(n=>n/1000)
  const bounds:Mechanism['bounds']={}
  for(const field of fields) {
    if(field==='angle') bounds.angle=[-Math.PI*.9,Math.PI*.9]
    if(field==='length'||field==='height'||field==='width'){
      const v={length,height,width}[field]
      bounds[field]=[Math.max(.001,v*.5),v*2.5]
    }
    if(field==='mass') bounds.mass=[grams/10000,grams/100]
  }
  const tune=extras.parameters && Object.fromEntries(Object.entries(extras.parameters).map(([k,p])=>[k,p.value]))
  return {name,motion,fields,finishes,...extras,bounds:{...bounds,...extras.bounds},
    defaults:{name,length,height,width,mass:grams/1000,material:finishes[0],...values,...(tune?{tune}:{}),
      ...(extras.link?{ends:[null,null]}:{})}}
}

export function records<T>(all:Record<Addition,Spec>,get:(s:Spec)=>T) {
  return Object.fromEntries(Object.entries(all).map(([key,s])=>[key,get(s)])) as Record<Addition,T>
}
