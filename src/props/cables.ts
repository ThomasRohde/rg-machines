import type { Part, V3 } from '../model.ts'
import { localPoint } from './rig.ts'
import { add, diff, times, unit } from './skin.ts'
import { fixedPath, wheel } from './wire-layout.ts'

export const line=(p:Part)=>p.kind==='cord'||p.kind==='pulley'||p.kind==='tackle'||p.kind==='drum'
export const flexible=(p:Part)=>p.kind==='band'||p.kind==='cord'||p.kind==='lead'
type Span={length:number; a:V3; b:V3}
/** Gradients of the routed path with respect to the two body-local eyelets.
 * The travelling block contributes two legs, both with the velocity of B. */
export function cable(p:Part,a:V3,b:V3):Span {
  const section=(u:V3,v:V3)=>{const axis=diff(u,v);return {length:Math.hypot(...axis),gradient:unit(axis)}}
  if(flexible(p)){
    const c=section(a,b)
    return {length:c.length,a:c.gradient,b:times(c.gradient,-1)}
  }
  const r=wheel(p)
  const left=section(a,localPoint(p,[-r,p.height,0]))
  if(p.kind==='drum')return {length:left.length,a:left.gradient,b:[0,0,0]}
  const block=p.kind==='tackle'
  const right=section(block?add(b,[0,1.35*r,0]):b,localPoint(p,[(block?2:1)*r,p.height,0]))
  const n=block?2:1
  return {length:left.length+right.length*n+fixedPath(p),a:left.gradient,b:times(right.gradient,n)}
}
