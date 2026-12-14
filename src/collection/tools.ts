import type { Kind, Machine, Part, V3 } from '../model'
import { makePart, placeOnRamp } from '../physics/layout'

export function part(kind:Kind,id:string,pos:V3,patch:Partial<Part>={}):Part {
  const basis=makePart(kind,id)
  return {...basis,pos,...patch,...(patch.tune ? {tune:{...basis.tune,...patch.tune}} : {})}
}
export const onTrack=(track:Part,id='marble',d=.036,mass=.06,u=.08)=>
  part('marble',id,placeOnRamp(track,d,u),{length:d,mass})
export const platform=(id:string,pos:V3,length:number,height:number,width:number,material:Part['material']='walnut')=>
  part('support',id,pos,{length,height,width,material})
export const machine=(name:string,parts:Part[],duration=5,space:Machine['space']='table'):Machine=>
  ({version:1,name,space,parts,duration,views:[]})
