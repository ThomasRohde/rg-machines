import { workshopSurfaces } from '../physics/surfaces'
import { crossing } from './curtain-layout'
import { wetEdge } from './water-layout'
import { tapeStock } from './wire-layout'
import { box as stockBox } from './rig'
import { rotated } from './anchors'
import type { Machine,Part,Q4,Shape,V3 } from '../model'
import type { PropWorld } from './world'

/** Enforce the physical stops after integration but before recording. Keep
 * any inward rebound. This applies to yawed horizontal and vertical slides. */
export function seatJoint(w:PropWorld,p:Part,index=0) {
  const start=w.starts.get(p.id+':'+index)!
  if(start.guide){
    const body=w.moving(p,index),[x,y,z]=start.pos
    const {axis:[a,b,c],limits:[lo,hi]}=start.guide
    const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw)
    const u=a*cos+c*sin,v=c*cos-a*sin
    const pos=body.translation()
    const at=(pos.x-x)*u+(pos.y-y)*b+(pos.z-z)*v
    if(p.kind==='curtains'||p.kind==='lift'||p.kind==='trolley'||p.kind==='pad'||p.kind==='solenoid'||p.kind==='snare'||p.kind==='musicbox'||p.kind==='trampoline'||p.kind==='spring'||p.kind==='springscale'||p.kind==='measure'||p.kind==='toaster'){
      const d=Math.max(lo,Math.min(hi,at))
      const [rx,ry,rz,rw]=start.rot
      body.setRotation({x:rx,y:ry,z:rz,w:rw},false)
      body.setTranslation({x:x+u*d,y:y+b*d,z:z+v*d},false)
      body.setAngvel({x:0,y:0,z:0},false)
      const vel=body.linvel(),rate=vel.x*u+vel.y*b+vel.z*v
      const speed=at<=lo&&rate<0||at>=hi&&rate>0?0:rate
      body.setLinvel({x:speed*u,y:speed*b,z:speed*v},false)
      return
    }
    if(p.kind==='flag'){
      // An off-centre strike can shift the thin pole farther than its
      // radial clearance. The latch holds it in the bore until it fires.
      const free=w.fired.has(p.id)
      const d=free?Math.max(lo,Math.min(hi,at)):lo
      const [rx,ry,rz,rw]=start.rot
      body.setRotation({x:rx,y:ry,z:rz,w:rw},false)
      body.setTranslation({x,y:y+d,z},false)
      body.setAngvel({x:0,y:0,z:0},false)
      const rate=body.linvel().y
      const blocked=!free||at<=lo&&rate<0||at>=hi&&rate>0
      body.setLinvel({x:0,y:blocked?0:rate,z:0},false)
      return
    }
    if(at<lo||at>hi){
      const d=at<lo?lo:hi
      body.setTranslation({x:x+u*d,y:y+b*d,z:z+v*d},true)
      const vel=body.linvel(),rate=vel.x*u+vel.y*b+vel.z*v
      if(at<lo?rate<0:rate>0)body.setLinvel({x:0,y:0,z:0},true)
    }
    return
  }
  const {angle:rotation,rate}=w.axle(p,index)
  const hinge=start.hinge!
  const [lo,hi]=hinge.limits!
  // A fully folded ruler can pass the +/-pi representation seam.
  const mid=(lo+hi)*.5
  const angle=mid+Math.atan2(Math.sin(rotation-mid),Math.cos(rotation-mid))
  const peg=crossing(p)||p.kind==='clapper'||p.kind==='castanets'||p.kind==='kalimba'||p.kind==='doorstop'||p.kind==='ladle'||p.kind==='gong'||p.kind==='triangle'||p.kind==='cymbal'
  const track=p.kind==='flap'||p.kind==='switchtrack'||peg
  if(!track&&angle>=lo&&angle<=hi)return
  const clipped=angle<=lo&&rate<0||angle>=hi&&rate>0
  pinAngle(w,p,Math.max(lo,Math.min(hi,angle)),peg?clipped?0:rate:undefined,index)
  if(!peg&&clipped){
    const body=w.moving(p,index)
    body.setAngvel({x:0,y:0,z:0},true)
    body.setLinvel({x:0,y:0,z:0},true)
  }
}

export function pinAngle(w:PropWorld,p:Part,angle:number,speed?:number,index=0){
  const body=w.moving(p,index),a=angle*.5
  const hinge=w.starts.get(p.id+':'+index)!.hinge!
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  body.setRotation({x:s*Math.sin(a),y:s*Math.cos(a),z:c*Math.sin(a),w:c*Math.cos(a)},true)
  const [x,y,z]=hinge.anchor
  body.setTranslation({x,y,z},true)
  if(speed!==undefined){
    const u=Math.sin(p.yaw)*speed,v=Math.cos(p.yaw)*speed
    // Rapier's linear velocity belongs to the centre of mass, not
    // the pin. Its tangential component must survive a constraint.
    const centre=body.worldCom()
    body.setAngvel({x:u,y:0,z:v},false)
    body.setLinvel({x:-v*(centre.y-y),y:v*(centre.x-x)-u*(centre.z-z),z:u*(centre.y-y)},false)
  }
}

/** A swinging wall or a press can travel farther than its thickness
 * in one step. Project residual penetration in its local frame. Rapier supplies
 * the impulse and the rebound, including the reaction on the hinge. */
export function seatMarbles(w:PropWorld,p:Part,marbles:Part[],index:number|'base'=0,contact?:Shape[]) {
  // The paper lies just 70 microns below the striking plane. The
  // solver's normal allowance can pass through it on the first tick.
  if(p.kind==='confetti'){
    const top=p.pos[1]+p.height
    for(const ball of marbles){
      const body=w.moving(ball),{x,y,z}=body.translation()
      const rest=top+ball.length*.5-.00004
      if(y<rest&&y>=top&&Math.hypot(x-p.pos[0],z-p.pos[2])<=p.length*.41)
        body.setTranslation({x,y:rest,z},true)
    }
    return
  }
  const box=w.bodies.get(p.id+':'+index)!,a=box.translation(),q=box.rotation()
  const reach=index==='base'||p.kind==='measure'||p.kind==='flap'||p.kind==='doorstop'?p.height+p.length+p.width:Math.hypot(p.length*(p.kind==='flag'?.82:.5),p.width*.5,p.height*(p.kind==='basket'?1.3:.35))
  let walls=contact??w.starts.get(p.id+':'+index)!.shapes
  if(p.kind==='measure'){
    const {slot,thick,blade,depth,outlet}=tapeStock(p)
    const tip=(a.x-p.pos[0])*Math.cos(p.yaw)-(a.z-p.pos[2])*Math.sin(p.yaw)
    const span=Math.max(0,tip-depth*.5-outlet)
    walls=[...walls,stockBox('blade',[span,thick,blade],[-(span+depth)*.5,slot-.259*p.height,0])]
  }
  for(const ball of marbles){
    const body=w.moving(ball),b=body.translation(),r=ball.length*.5+(
      p.kind==='waterwheel'||p.kind==='siphon'||p.kind==='drain'||p.kind==='sponge'?.000056:0)
    if(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>reach+r)continue
    if(p.kind==='stopcock'||p.kind==='siphon'){
      // The first collider is the spun bowl or the whole bent pipe.
      // Resolve against its actual surface before the smaller fittings.
      const point=box.collider(0).projectPoint(b,false)?.point??b
      const x=b.x-point.x,y=b.y-point.y,z=b.z-point.z
      const distance=Math.hypot(x,y,z)
      if(distance>0&&distance<r-.00004){
        const scale=(r-.00004)/distance-1
        b.x+=x*scale
        b.y+=y*scale
        b.z+=z*scale
        body.setTranslation(b,true)
      }
    }
    const pose:Q4=[q.x,q.y,q.z,q.w]
    const v=rotated([b.x-a.x,b.y-a.y,b.z-a.z],[-q.x,-q.y,-q.z,q.w])
    let moved=false
    // A ball can wedge between two adjacent mill paddles. Correcting
    // either face moves the centre slightly towards the other one.
    let repeat=false
    const passes=p.kind==='waterwheel'&&index===0||p.kind==='drain'||p.kind==='sponge'?16:1
    for(let i=0;i<walls.length*passes;i++){
      if(i&&i%walls.length===0){
        if(!repeat)break
        repeat=false
      }
      const {pos,size,type,rot,tag}=walls[i%walls.length]
      const sleeve=type==='cylinder'&&(p.kind==='siphon'&&(tag==='stem'||tag==='primer')||tag==='knuckle'||tag==='flexion'||tag==='cap'||p.kind==='musicbox'&&tag==='key'||
        p.kind==='waterwheel'&&(tag==='hub'||tag==='pin'||tag==='stud'))
      const tip=p.kind==='doorstop'&&type==='sphere'
      if(type!=='box'&&!sleeve&&!tip)continue
      const rel:V3=[v[0]-pos[0],v[1]-pos[1],v[2]-pos[2]]
      const local=rot?rotated(rel,[-rot[0],-rot[1],-rot[2],rot[3]]):rel
      const edge=p.kind==='measure'&&tag==='stop'?tapeStock(p).lip:wetEdge(p,tag)
      const offset:V3=[0,0,0]
      if(tip){
        const d=Math.hypot(...local),radius=size[0]*.5+r-.00004
        if(d>=radius||!d)continue
        for(let j=0;j<3;j++)v[j]=pos[j]+local[j]*radius/d
        moved=true
        continue
      }
      if(sleeve){
        // A drop onto the hinge lands on the turned sleeve, including
        // its ends. The pin inside it is smaller and cannot seat the ball.
        const [x,y,z]=local,radial=Math.hypot(x,z)
        const outside=Math.max(0,radial-size[0]/2)/(radial||1)
        offset[0]=x*outside
        offset[2]=z*outside
        offset[1]=Math.sign(y)*Math.max(0,Math.abs(y)-size[1]/2)
      }else for(let j=0;j<3;j++){
        const d=local[j]
        offset[j]=Math.sign(d)*Math.max(0,Math.abs(d)-size[j]*.5+edge)
      }
      const distance=Math.hypot(...offset)
      if(distance>=r+edge-.00004)continue
      if(distance<r+edge-.000041)repeat=true
      if(distance>0){
        for(let j=0;j<3;j++)local[j]+=offset[j]*((r+edge-.00004)/distance-1)
      }else if(sleeve){
        const radial=Math.hypot(local[0],local[2])
        if(size[1]*.5-Math.abs(local[1])<size[0]*.5-radial){
          local[1]=(local[1]<0?-1:1)*(size[1]*.5+r-.00004)
        }else{
          const scale=(size[0]*.5+r-.00004)/(radial||1)
          local[0]=(radial?local[0]:1)*scale
          local[2]*=scale
        }
      }else{
        // If a tiny ball reaches the interior, exit by the nearest face.
        const gap=(j:number)=>size[j]*.5-Math.abs(local[j])
        let face=0
        for(let j=1;j<3;j++)if(gap(j)<gap(face))face=j
        local[face]=(local[face]<0?-1:1)*(size[face]*.5+r-.00004)
      }
      const result=rot?rotated(local,rot):local
      for(let j=0;j<3;j++)v[j]=result[j]+pos[j]
      moved=true
    }
    if(moved){
      const [x,y,z]=rotated(v,pose)
      body.setTranslation({x:a.x+x,y:a.y+y,z:a.z+z},true)
    }
  }
}

export function beds(machine:Machine,chimes:boolean){
  const levels=workshopSurfaces(machine.space).map(({pos,size})=>({
    x:pos[0],z:pos[2],y:pos[1]+size[1]/2,c:1,s:0,u:size[0]/2,v:size[2]/2,
  }))
  for(const a of machine.parts)if(a.kind==='support'||chimes&&a.kind==='chime')levels.push({
    x:a.pos[0],z:a.pos[2],y:a.pos[1]+a.height,c:Math.cos(a.yaw),s:Math.sin(a.yaw),
    u:a.length/2,v:a.width/2,
  })
  return levels
}

// A level cylinder at rest can acquire a rolling couple from an
// asymmetric contact patch. The static normal balances its weight only
// when the centre is over a fixed horizontal face. A slope, drop,
// edge balance or moving platform is always integrated by the solver.
export function restingRoller(machine:Machine,p:Part){
  const [x,y,z]=p.pos
  return beds(machine,false).some(b=>{
    const dx=x-b.x,dz=z-b.z
    return Math.abs(y-b.y)<.000001&&Math.abs(b.c*dx-b.s*dz)<b.u-.0002&&
      Math.abs(b.s*dx+b.c*dz)<b.v-.0002
  })
}

/** Support a turned profile or (with no spindle) individual corners.
 * Keep a height history per point so a piece passing below a shelf stays
 * underneath. A long glider wing can touch down at a single corner. */
export function onBed(w:PropWorld,p:Part,profile:number[][],axis:V3|null=[0,1,0],slop=0){
  const levels=beds(w.machine,!axis)
  const heights=new Float64Array(profile.length).fill(p.pos[1])
  return ()=>{
    const b=w.moving(p),q=b.rotation(),at=b.translation()
    // Rotation of the local spindle axis and the lowest radial direction.
    const rot:Q4=[q.x,q.y,q.z,q.w]
    const [x,y,z]=axis?rotated(axis,rot):[0,1,0]
    const horizontal=Math.hypot(x,z),scale=horizontal>1e-8?y/horizontal:0
    let rise=0
    for(let i=0;i<profile.length;i++){
      const [radius,h,t=0]=profile[i]
      const point=axis?undefined:rotated(profile[i] as V3,rot)
      const a=at.x+(point?point[0]:x*(h+scale*radius))
      const c=at.z+(point?point[2]:z*(h+scale*radius))
      const low=point?at.y+point[1]:at.y+y*h-horizontal*radius-t
      for(const bed of levels){
        if(low+rise>=bed.y-slop || heights[i]<bed.y-slop-.00004)continue
        const dx=a-bed.x,dz=c-bed.z
        if(Math.abs(bed.c*dx-bed.s*dz)<=bed.u && Math.abs(bed.s*dx+bed.c*dz)<=bed.v)
          rise=bed.y-low-slop
      }
      heights[i]=low
    }
    if(rise>1e-6){
      for(let i=0;i<heights.length;i++)heights[i]+=rise
      b.setTranslation({x:at.x,y:at.y+rise,z:at.z},false)
    }
  }
}
