import type {Part} from '../src/model'
import {machine,part,platform} from '../src/collection/tools'
import {reach,terminal} from '../src/props/power-layout'

/** One falling bar makes a momentary contact. A winding in parallel
 * with the lamp can hold that same contact until the supply runs down. */
export function holding(energy=9.1,strength=96,miss=false,duration=4.5){
  const pack=part('battery','pack',[-.207,0,.154],{tune:{energy}})
  const start=part('magnet','starter',[0,.359,miss?.214:.104],{tune:{field:51}})
  const relay=part('reed','switch',[0,.128,0],{tune:{threshold:1.1}})
  const winding=part('coil','latch',[-.128,.128,0],{tune:{strength}})
  const bulb=part('lamp','bulb',[.182,0,-.112])
  const post=platform('rostrum',[-.065,0,0],.262,.128,.094)
  const parts=[pack,start,relay,winding,bulb,post]
  function pair(id:string,a:Part,i:number,b:Part,j:number,reserve=1.08){
    const wire=part('lead',id,[0,0,.03],{ends:[terminal(a,i),terminal(b,j)],
      material:i===1&&j===1?'rubber':'red'})
    wire.length=Math.ceil(reach(wire,parts)!*reserve*1000)*.001
    parts.push(wire)
  }
  pair('live',pack,0,relay,0)
  pair('seal',relay,1,winding,0)
  pair('feed',relay,1,bulb,0)
  pair('earth',pack,1,winding,1)
  pair('return',pack,1,bulb,1,1.23)
  return {design:machine('The Holding Field',parts,duration),pack,start,relay,winding,bulb}
}
