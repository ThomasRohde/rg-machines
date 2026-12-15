import type R from '@dimforge/rapier3d-deterministic-compat'
import type { Part,Shape,V3 } from '../model'

import { isBall } from '../props/rig'
import { rotated } from '../props/anchors'
import { ribLip } from '../props/breakfast-layout'

interface Fixture {
  part?:Part
  shape?:Shape
  body:R.RigidBody
  collider:R.Collider
  top?:number
}

/** Closest support of each rounded corner in the rotating stock frame.
 * Approximate convex queries alone lost up to 2 mm on the thin fins.
 * With a sphere there is just one support at the centre. */
function onRib(ref:Fixture,points:V3[],pos:R.Vector,radius:number){
  const axis=ref.body.translation(),r=ref.body.rotation(),s=ref.shape!
  const [x,y,z]=s.pos,c=1-2*r.y*r.y,d=2*r.y*r.w
  const dx=pos.x-axis.x-c*x-d*z,dy=pos.y-axis.y-y,dz=pos.z-axis.z-c*z+d*x
  const a=s.rot![1],b=s.rot![3]
  const u=c*(1-2*a*a)-d*2*a*b,v=d*(1-2*a*a)+c*2*a*b
  const lip=ribLip(ref.part!),h=s.size[0]*.5-lip,k=s.size[1]*.5-lip,l=s.size[2]*.5-lip
  let distance=0,normal1={x:0,y:0,z:0}
  const trim=(w:number,e:number)=>w>e?w-e:w< -e?w+e:0
  for(const [i,j,m] of points){
    const X=trim(u*(dx+i)-v*(dz+m),h),Y=trim(dy+j,k),Z=trim(v*(dx+i)+u*(dz+m),l)
    const gap=Math.hypot(X,Y,Z)
    if(!gap||gap-lip-radius>=distance)continue
    distance=gap-lip-radius
    normal1={x:(u*X+v*Z)/gap,y:Y/gap,z:(u*Z-v*X)/gap}
  }
  return {distance,normal1}
}

/** Resolve residual penetration against the actual individual slats.
 * The floor, ribs and the two rings can all touch a load at once. The
 * angular filter only rejects sectors on the far side of the basket. */
export function seatLoads(world:R.World,refs:Map<number,Fixture>){
  const all=[...refs.values()]
  const baskets=all.filter(r=>r.part?.kind==='spinner')
  const loads=all.filter(r=>r.part?.kind==='ice'||baskets.length&&r.part&&isBall(r.part))
  if(!loads.length)return
  const fixtures=[...all.filter(r=>!r.part||r.part.kind==='support'||r.part.kind==='ramp'),...baskets]
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const load of loads){
      const p=load.part!,ice=p.kind==='ice',reach=(ice?.79:.5)*p.length
      const body=load.body,pos=body.translation()
      const near=fixtures.filter(({top,part:q,body:other,shape:s})=>{
        if(!q)return ice&&pos.y-reach<top!
        if(q.kind!=='spinner')return ice&&Math.hypot(pos.x-q.pos[0],pos.y-q.pos[1],pos.z-q.pos[2])<reach+Math.hypot(q.width,q.height,q.length)
        const x=pos.x-q.pos[0],z=pos.z-q.pos[2],r=Math.hypot(x,z)
        if(pos.y>q.pos[1]+q.height+reach||pos.y+reach<q.pos[1]||r>.5*q.length+reach)return false
        if(!s||s.tag==='pan'||s.tag==='foot'||s.tag==='boss'||s.tag==='fin')return true
        const a=other.rotation(),c=1-2*a.y*a.y,d=2*a.y*a.w
        return Math.hypot(x*c-z*d-s.pos[0],x*d+z*c-s.pos[2])<reach+.087*q.length
      })
      if(!near.length)continue
      const u=body.rotation(),h=.39*p.length
      const radius=ice?.11*p.length:reach
      const points:V3[]=ice&&baskets.length?Array.from({length:8},(_,k)=>
        rotated([k&1?h:-h,k&2?h:-h,k&4?h:-h],[u.x,u.y,u.z,u.w])):[[0,0,0]]
      for(let j=0;j<9;j++){
        let moved=false
        for(const ref of near){
          const rib=ref.part?.kind==='spinner'&&(ref.shape?.tag==='slat'||ref.shape?.tag==='fin')
          let contact:{normal1:R.Vector,distance:number}|null=ice||!rib?ref.collider.contactCollider(load.collider,0):null
          if(ref.shape?.tag==='pan'&&ref.part?.kind==='spinner'){
            const q=ref.part,surface=q.pos[1]+q.height*.189
            if(pos.y>surface&&Math.hypot(pos.x-q.pos[0],pos.z-q.pos[2])<.462*q.length){
              const distance=pos.y-surface-radius+Math.min(...points.map(point=>point[1]))
              if(!contact||distance<contact.distance)contact={distance,normal1:{x:0,y:1,z:0}}
            }
          }
          if(rib){
            const support=onRib(ref,points,pos,radius)
            if(!contact||support.distance<contact.distance)contact=support
          }
          if(!contact||contact.distance>=-.00004)continue
          const {x,y,z}=contact.normal1,depth=-.000028-contact.distance
          pos.x+=x*depth
          pos.y+=y*depth
          pos.z+=z*depth
          body.setTranslation(pos,false)
          world.propagateModifiedBodyPositionsToColliders()
          moved=true
        }
        if(!moved)break
      }
    }
  }
}
