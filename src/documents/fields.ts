import type { Part } from '../model'
import { mechanisms, type Adjustable } from '../catalog/mechanisms'
import { round } from './placement'

/** One set of part-specific names, units and editable geometry for the inspector and site tools. */
export function geometryFields(p: Part) {
  return mechanisms[p.kind].fields.filter(k=>k!=='mass' && k!=='bounce' && !(k==='bend' && p.profile==='straight'))
}

const metric = {unit:'mm',factor:1000,step:1,min:1,max:20000}
const fields = {
  length:{...metric,label:'Length'},
  width:{...metric,label:'Width'},
  height:{...metric,label:'Height'},
  bend:{...metric,label:'Bend',min:-6000,max:6000},
  count:{label:'Count',min:1,max:200,factor:1,step:1,unit:''},
  spacing:{...metric,label:'Spacing',max:1000},
  pivot:{label:'Pivot',min:2,max:98,factor:100,step:1,unit:'%'},
  mass:{label:'Mass',min:0.01,max:1000000,factor:1000,step:1,unit:'g'},
  angle:{label:'Tilt',min:-175,max:175,factor:180/Math.PI,step:1,unit:'°'},
  yaw:{label:'Rotation',min:-360,max:360,factor:180/Math.PI,step:1,unit:'°'},
  friction:{label:'Friction',min:0,max:3,factor:1,step:0.01,unit:''},
  bounce:{label:'Bounce',min:0,max:1,factor:1,step:0.01,unit:''}
}
export type Field = keyof typeof fields
export function property(p: Part,key: Field) {
  const descriptor = {...fields[key]}
  const custom = mechanisms[p.kind].labels?.[key as Adjustable]
  const range = mechanisms[p.kind].bounds?.[key as Adjustable]
  if(range) {
    descriptor.min=round(range[0]*descriptor.factor)
    descriptor.max=round(range[1]*descriptor.factor)
  }
  if (custom) descriptor.label = custom
  if (key==='bend' && p.profile==='switchback') descriptor.label='Half span'
  return descriptor
}
