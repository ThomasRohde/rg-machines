import type {Part,Shape,V3} from '../model.ts'

const zAxis:[number,number,number,number]=[Math.SQRT1_2,0,0,Math.SQRT1_2]

export function leverStock(p:Part) {
  const {length:l,height:h,width:w}=p
  const x=l*(p.pivot-.5)
  const length=Math.min(h*1.2,l*.32)
  const thickness=Math.min(w*.35,h*.5,length*.55)
  const axle:V3=[x,h,0]
  // Two independent feet. The entire middle of the trestle is clear for
  // the board, including a short arm at the very end of its adjustment.
  const plate=Math.min(w*.103,length*.24),foot=h*.154
  const clear=w*.024,offset=w*.5+clear+plate*.5
  const radius=thickness*.59
  const span=offset*2+plate+thickness*.57
  const fixed:Shape[]=[]
  for(const sign of [-1,1]){
    const z=offset*sign
    fixed.push({tag:'stand',type:'box',size:[length,foot,plate],pos:[x,foot/2,z]})
    fixed.push({tag:'cheek',type:'box',size:[length*.91,h+radius-foot,plate*.785],
      pos:[x,(h+radius+foot)*.5,z]})
  }
  fixed.push({tag:'axis',type:'cylinder',size:[thickness*.55,span,thickness*.55],pos:axle,rot:zAxis})
  return {x,axle,thickness,fixed,plate,foot,radius,offset,span}
}

/** Tangent sides and a circular head above the bearing. The contact hull
 * and the two machined cheeks use the same local outline. */
export function cheekOutline(p:Part,s:Shape):[number,number][] {
  const {radius}=leverStock(p)
  const [l,h]=s.size
  const y=h/2-radius
  const start=Math.acos(radius/Math.hypot(l/2,h-radius))-Math.atan2(h-radius,l/2)
  const edge:[number,number][]=[[-l/2,-h/2],[l/2,-h/2]]
  for(let i=0;i<=36;i++){
    const a=start+(Math.PI-2*start)*i/36
    edge.push([radius*Math.cos(a),y+radius*Math.sin(a)])
  }
  return edge
}

export function cheekHull(p:Part,s:Shape){
  return new Float32Array(cheekOutline(p,s).flatMap(([x,y])=>[x,y,-s.size[2]/2,x,y,s.size[2]/2]))
}

export function pendulumStock(p:Part) {
  const {width:w,height:h}=p
  const post=Math.min(w*.42,h*.46),depth=w*1.55,base=post*.65
  const rear=-depth-post*.5,face=-w*.208
  const span=face-rear
  const pinStart=face-post*.16,pinEnd=w*.22,r=post*.135
  const fixed:Shape[]=[
    {tag:'post',type:'box',size:[post,h-post*.5-base,post],pos:[0,(h-post*.5+base)/2,-depth]},
    {tag:'beam',type:'box',size:[post,post,span],pos:[0,h,(rear+face)*.5]},
    {tag:'base',type:'box',size:[w*1.31,base,w*.84],pos:[0,base/2,-depth]},
    {tag:'pin',type:'cylinder',size:[2*r,pinEnd-pinStart,2*r],pos:[0,h,(pinStart+pinEnd)*.5],rot:zAxis},
  ]
  return {fixed,post,r,face,pinEnd}
}
