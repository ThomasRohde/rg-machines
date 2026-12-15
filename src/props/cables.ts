import type { Part, V3 } from '../model.ts'
import { localPoint } from './rig.ts'
import { add, diff, times, unit } from './skin.ts'
import { cordRadius, fixedPath, wheel } from './wire-layout.ts'

export const line=(p:Part)=>p.kind==='cord'||p.kind==='pulley'||p.kind==='tackle'||p.kind==='drum'
export const flexible=(p:Part)=>p.kind==='band'||p.kind==='cord'||p.kind==='lead'
type Span={length:number; a:V3; b:V3}
/** Tangents from the two eyes to the pitch circle, in the axle frame.
 * Separating each side at twelve o'clock also gives the signed payout
 * for turning the wheel. The rope stays seated as either load swings. */
export function pulleyRoute(p:Part,a:V3,b:V3){
  const r=wheel(p),h=p.height
  const side=(end:V3,s:number)=>{
    const x=end[0],y=end[1]-h
    const angle=(s<0?Math.PI:0)+Math.atan2(x,-y)-s*Math.asin(Math.min(1,r/(Math.hypot(x,y)||r)))
    const contact:V3=[r*Math.cos(angle),h+r*Math.sin(angle),0]
    const axis=diff(end,contact)
    const plane=Math.hypot(axis[0],axis[1])
    const lip=Math.sqrt((p.width*.5+cordRadius(p))**2-r*r)
    // The entrance to the slot has finite play. Small displacements
    // inside it must not swap the normal from vertical to axial.
    const play=.32*cordRadius(p)
    const run=Math.min(plane*.95,lip)*Math.max(0,1-play/Math.max(1e-12,Math.abs(axis[2])))
    const along=unit([axis[0],axis[1],0])
    const exit=add(contact,along,run)
    const free=diff(end,exit)
    return {angle,contact,end,exit,run,length:run+Math.hypot(...free),gradient:
      !axis[2]?unit(axis):unit(free)}
  }
  const left=side(a,-1),right=side(b,1)
  const angle=left.angle-right.angle
  const arc=(angle<0?angle+2*Math.PI:angle)*r
  return {left,right,arc,length:arc+left.length+right.length}
}

/** Gradients of the routed path with respect to the two body-local eyelets.
 * The travelling block contributes two legs, both with the velocity of B. */
export function cable(p:Part,a:V3,b:V3):Span {
  const section=(u:V3,v:V3)=>{const axis=diff(u,v);return {length:Math.hypot(...axis),gradient:unit(axis)}}
  if(flexible(p)){
    const c=section(a,b)
    return {length:c.length,a:c.gradient,b:times(c.gradient,-1)}
  }
  const r=wheel(p)
  if(p.kind==='pulley'){
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const local=([x,y,z]:V3):V3=>[c*x-s*z,y,s*x+c*z]
    const world=([x,y,z]:V3):V3=>[c*x+s*z,y,c*z-s*x]
    const {length,left,right}=pulleyRoute(p,local(diff(a,p.pos)),local(diff(b,p.pos)))
    return {length,a:world(left.gradient),b:world(right.gradient)}
  }
  const left=section(a,localPoint(p,[-r,p.height,0]))
  if(p.kind==='drum')return {length:left.length,a:left.gradient,b:[0,0,0]}
  const block=p.kind==='tackle'
  const right=section(block?add(b,[0,1.35*r,0]):b,localPoint(p,[(block?2:1)*r,p.height,0]))
  const n=block?2:1
  return {length:left.length+right.length*n+fixedPath(p),a:left.gradient,b:times(right.gradient,n)}
}
