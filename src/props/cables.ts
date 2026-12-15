import type { Part, V3 } from '../model.ts'
import { add, diff, times, unit } from './skin.ts'
import { cordRadius, drumLead, returnHeight, wheel } from './wire-layout.ts'

export const line=(p:Part)=>p.kind==='cord'||p.kind==='pulley'||p.kind==='tackle'||p.kind==='drum'
export const flexible=(p:Part)=>p.kind==='band'||p.kind==='cord'||p.kind==='lead'
type Span={length:number; a:V3; b:V3}
/** Tangents from the two eyes to the pitch circle, in the axle frame.
 * Separating each side at twelve o'clock also gives the signed payout
 * for turning the wheel. The rope stays seated as either load swings. */
function tangent(p:Part,end:V3,s:number){
  const r=wheel(p),h=p.height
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

export function pulleyRoute(p:Part,a:V3,b:V3){
  const r=wheel(p)
  const left=tangent(p,a,-1),right=tangent(p,b,1)
  const angle=left.angle-right.angle
  const arc=(angle<0?angle+2*Math.PI:angle)*r
  return {left,right,arc,length:arc+left.length+right.length}
}

/** The two equal wheels require an internal common tangent. The
 * returning leg goes to the peg, not to the centre of the upper wheel.
 * Both angles vary continuously with horizontal motion of the load. */
export function tackleRoute(p:Part,a:V3,b:V3){
  const r=wheel(p),h=p.height
  const head:V3=[0,h,0],peg:V3=[3*r,h,0]
  const lower=add(b,[0,returnHeight(p),0])
  const [x,y]=diff(lower,head),[u,v]=diff(peg,lower)
  const angle=Math.atan2(x,-y)-Math.asin(Math.min(1,2*r/(Math.hypot(x,y)||r)))
  const out=Math.asin(Math.min(1,r/(Math.hypot(u,v)||r)))-Math.atan2(u,v)
  const turn=(theta:number):V3=>[r*Math.cos(theta),r*Math.sin(theta),0]
  const left=tangent(p,a,-1)
  const from=add(head,turn(angle)),to=diff(lower,turn(angle))
  const last=add(lower,turn(out))
  const down=diff(to,from),up=diff(last,peg)
  const topArc=r*(left.angle-angle),bottomArc=r*(Math.PI+out-angle)
  const fall=Math.hypot(...down),rise=Math.hypot(...up)
  return {left,lower,peg,from,to,last,angle,out,topArc,bottomArc,fall,rise,
    length:left.length+topArc+bottomArc+fall+rise,gradient:add(unit(down),unit(up))}
}

/** Signed wrap from the centre of a four-turn winding. A positive
 * shaft rotation pays out. The rope advances by one pitch per turn. */
export function drumRoute(p:Part,end:V3,spin=0){
  const left=tangent(p,end,-1),r=wheel(p)
  const angle=left.angle-Math.PI
  const z=drumLead(p,angle-spin)
  const start:V3=[left.contact[0],left.contact[1],z]
  const axis=diff(end,start)
  const free=Math.hypot(...axis)
  return {angle,start,free,gradient:unit(axis),length:free+r*angle}
}

/** Gradients of the routed path with respect to the two body-local eyelets.
 * The travelling block contributes two legs, both with the velocity of B. */
export function cable(p:Part,a:V3,b:V3,spin=0):Span {
  const section=(u:V3,v:V3)=>{const axis=diff(u,v);return {length:Math.hypot(...axis),gradient:unit(axis)}}
  if(flexible(p)){
    const c=section(a,b)
    return {length:c.length,a:c.gradient,b:times(c.gradient,-1)}
  }
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const local=([x,y,z]:V3):V3=>[c*x-s*z,y,s*x+c*z]
  const world=([x,y,z]:V3):V3=>[c*x+s*z,y,c*z-s*x]
  const u=local(diff(a,p.pos)),v=local(diff(b,p.pos))
  if(p.kind==='drum'){
    const {length,gradient}=drumRoute(p,u,spin)
    return {length,a:world(gradient),b:[0,0,0]}
  }
  if(p.kind==='tackle'){
    const {length,left,gradient}=tackleRoute(p,u,v)
    return {length,a:world(left.gradient),b:world(gradient)}
  }
  const {length,left,right}=pulleyRoute(p,u,v)
  return {length,a:world(left.gradient),b:world(right.gradient)}
}
