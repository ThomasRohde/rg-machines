import type { Part, V3 } from '../model.ts'

/** Relief on both sides of the axle. All spring dimensions are relative to
 * the pin, including the two straight legs, so arbitrary arm yaw is safe. */
export function clampJoint(p:Part) {
  const {length:l,height:h,width:w}=p
  const r=Math.min(l*.066,h*.1185)
  const wire=Math.min(r*.14,w*.054)
  const span=w*.56
  // The rear timber sweeps past the fixed leg of the spring.
  const gap=r*1.94
  const depth=Math.min(h*.077,r*.69)
  const post=Math.min(l*.047,r*.64)
  const toe=gap+r*1.55
  const pivot=h*.9
  const shoulder=pivot-r*1.55
  // The heel can reach either the lower handle or the work surface
  // before the hinge reaches its nominal 0.57 radian stop.
  const foot=pivot-h*.105
  const stop=Math.min(.57,Math.atan2(foot,l*.407)-Math.asin(depth/Math.hypot(foot,l*.407)),
    Math.asin(pivot/Math.max(pivot,Math.hypot(l*.5,depth)))-Math.atan2(depth,l*.5))
  const coil=(u:number,angle:number):V3=>{
    const a=-Math.PI+u*(angle-8.5*Math.PI)
    return [r*Math.cos(a),r*Math.sin(a),span*(u-.5)]
  }
  return {r,wire,span,gap,depth,post,toe,pivot,shoulder,coil,stop}
}
