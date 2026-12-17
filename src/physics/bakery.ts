import type R from '@dimforge/rapier3d-deterministic-compat'
import type { Part,Q4,Shape,V3 } from '../model'
import { rotated } from '../props/anchors'
import { slice,spoonFacets } from '../props/kitchen'

interface Fixture {
  part?:Part
  shape?:Shape
  body:R.RigidBody
  collider:R.Collider
  top?:number
}

/** Contact on the outside of a swinging cup. Using the signed distance
 * to the turned surface avoids a nearest triangle on the far (inner)
 * side of the thin sheet when the lift is pushing up from below. */
function pressContact(pts:Float32Array,cut:R.RigidBody,spoon:R.RigidBody,p:Part){
  const at=cut.translation(),r=cut.rotation(),base=spoon.translation(),q=spoon.rotation(),w=p.width
  const pose:Q4=[q.x,q.y,q.z,q.w],inv:Q4=[-q.x,-q.y,-q.z,q.w]
  const [a,b,c]=rotated([at.x-base.x,at.y-base.y,at.z-base.z],inv)
  if(b+p.length>.01*w)return
  const toBowl=(axis:V3)=>rotated(rotated(axis,[r.x,r.y,r.z,r.w]),inv)
  const [i,j,k]=toBowl([1,0,0]),[l,m,n]=toBowl([0,1,0]),[o,t,s]=toBowl([0,0,1])
  let depth=0,point:V3=[0,0,0],normal:V3=[0,0,0]
  for(let f=0;f<pts.length;f+=3){
    const u=pts[f],v=pts[f+1],d=pts[f+2]
    const y=b+j*u+m*v+t*d,h=y+p.length
    if(h<-.275*w||h>.025*w)continue
    const x=a+i*u+l*v+o*d,z=c+k*u+n*v+s*d
    if(x*x+z*z>=.25*w*w)continue
    const radius=Math.sqrt(x*x+z*z)
    const U=radius/w,H=h/w
    let best=Infinity,dr=0,dh=0,inside=false
    for(const [x0,y0,dx,dy,scale] of spoonFacets){
      const offset=U-x0,height=H-y0
      const t=Math.max(0,Math.min(1,(offset*dx+height*dy)*scale))
      const A=t*dx-offset,B=t*dy-height,sq=A*A+B*B
      if(sq>=best)continue
      best=sq
      dr=A
      dh=B
      inside=A*dy>=B*dx
    }
    const distance=Math.sqrt(best)
    if(!inside||distance*w<=depth)continue
    depth=distance*w
    point=[x,y,z]
    const g=radius?dr/(radius*distance):0
    normal=[g*x,dh/distance,g*z]
  }
  if(depth>0){
    const [x,y,z]=rotated(point,pose),[u,h,d]=rotated(normal,pose)
    return {normal1:{x:u,y:h,z:d},distance:-depth,point2:{x:base.x+x,y:base.y+y,z:base.z+z}}
  }
}

/** Contact impulses launch the slice. Refine the position and tilt of
 * both cuts, including when a slice wedges across the slot. The spring
 * can compress under the load, but the case cannot move. */
export function seatBread(world:R.World,refs:Map<number,Fixture>){
  const cuts=[...refs.values()].filter(r=>r.part?.kind==='toast')
  if(!cuts.length)return
  const edges=cuts.map(c=>slice(c.part!).cut(c.shape?.tag==='crust'))
  const fixtures=[...refs.values()].filter(r=>!r.part||['support','toaster'].includes(r.part.kind)||r.shape?.tag==='well'&&r.part.kind==='ladle')
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(let i=0;i<14;i++){
      let changed=false
      for(let j=0;j<cuts.length;j++){
        const cut=cuts[j]
        const p=cut.part!,reach=.5*Math.hypot(p.width,p.height,p.length)
        const body=cut.body,pos=body.translation()
        for(const fixture of fixtures){
          const q=fixture.part
          if(fixture.top!==undefined&&pos.y-reach>fixture.top)continue
          if(q&&q.kind!=='ladle'&&pos.y-reach>q.pos[1]+q.height)continue
          if(q&&Math.hypot(pos.x-q.pos[0],pos.y-q.pos[1],pos.z-q.pos[2])>reach+Math.hypot(q.width,q.height,q.length))continue
          const contact=q?.kind==='ladle'?pressContact(edges[j],body,fixture.body,q):
            fixture.collider.contactCollider(cut.collider,0)
          if(!contact||contact.distance>=-.000038)continue
          const {x,y,z}=contact.normal1,depth=-.00002-contact.distance
          const point=contact.point2,u=point.x-pos.x,h=point.y-pos.y,v=point.z-pos.z
          const a=h*z-v*y,b=v*x-u*z,c=u*y-h*x
          // Small-angle contact projection. The torque arm r × n lets
          // opposite edges rotate out of a pinch instead of oscillating.
          const inv=q&&q.kind!=='support'?2/(reach*reach):0
          let d=depth/(1+inv*(a*a+b*b+c*c))
          if(q&&fixture.shape?.tag==='carrier'&&y>.85){
            const platen=fixture.body,at=platen.translation()
            const give=Math.min(at.y-q.pos[1]-.11*q.height,i>2?d:d*p.mass/(p.mass+q.mass))
            if(give>0){
              platen.setTranslation({x:at.x,y:at.y-give,z:at.z},false)
              d-=give*y
            }
          }
          if(inv){
            const r=body.rotation(),k=.5*d*inv
            const scale=1/Math.sqrt(1+k*k*(a*a+b*b+c*c))
            body.setRotation({
              x:scale*(r.x+k*(a*r.w+b*r.z-c*r.y)),
              y:scale*(r.y+k*(b*r.w+c*r.x-a*r.z)),
              z:scale*(r.z+k*(c*r.w+a*r.y-b*r.x)),
              w:scale*(r.w-k*(a*r.x+b*r.y+c*r.z)),
            },false)
          }
          pos.x+=x*d
          pos.y+=y*d
          pos.z+=z*d
          body.setTranslation(pos,false)
          world.propagateModifiedBodyPositionsToColliders()
          changed=true
        }
      }
      if(!changed)break
    }
  }
}
