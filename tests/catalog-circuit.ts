import type {Part} from '../src/model'
import {machine,part} from '../src/collection/tools'
import {terminal} from '../src/props/power-layout'

/** One supply, a normally open pressure switch and a resistive light.
 * The weight holds the key down beyond the end of the charge. */
export function nightlight(){
  const battery=part('battery','pack',[-.191,0,0],{material:'walnut',tune:{energy:3.2}})
  const lamp=part('lamp','bulb',[.165,0,0],{material:'maple'})
  const pad=part('pad','plate',[0,0,0])
  const weight=part('weight','weight',[0,.485,-.011],{mass:.136,width:.035,length:.034,height:.038,material:'brass'})
  const link=(id:string,a:Part,i:number,b:Part,j:number,length:number)=>
    part('lead',id,[0,0,.03],{length,ends:[terminal(a,i),terminal(b,j)],material:id==='return'?'rubber':'red'})
  const leads=[link('live',battery,0,pad,0,.232),link('feed',pad,1,lamp,0,.149),link('return',battery,1,lamp,1,.439)]
  const design=machine('A Little Light',[battery,lamp,pad,weight,...leads],4.5)
  return {design,battery,lamp,pad,weight,leads}
}
