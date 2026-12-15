import type R from '@dimforge/rapier3d-deterministic-compat'
import type {Hit,Part} from '../model'
import {rotated} from '../props/anchors'
import {fork,keys} from '../props/music-layout'
import {jingle,lean,stations} from '../props/percussion'
import {isBall} from '../props/rig'
import {seatJoint} from '../props/stops'
import type {PropWorld} from '../props/world'
import {workSurfaceHeight} from './surfaces'

type Load={p:Part,b:R.RigidBody}

/** The narrow edge of a sliding drumhead can carry part of a tilted
 * ring. Inspect both lower edges, including any arc over the fixed hoop. */
function seatRing({p,b}:Load,drum:Part,skin:number){
  const q=b.translation(),d=drum.length,outer=p.length*.512
  const dx=q.x-drum.pos[0],dz=q.z-drum.pos[2],dist=Math.hypot(dx,dz)
  if(q.y<skin||dist>d*.51+outer+p.height*.5)return
  const {x,y,z,w}=b.rotation(),up=1-2*(x*x+z*z)
  const half=p.height*.5,tilt=Math.hypot(2*(x*y-z*w),2*(y*z+x*w))
  const low=half*Math.abs(up)+tilt*outer
  const rim=drum.pos[1]+drum.height*.983
  if(q.y-low>=Math.max(skin,rim))return
  let height=q.y
  if(dist+outer+half*tilt<=d*.4495)height=skin+low-.000036
  else{
    const vertical=up>=0?-half:half
    for(const [a,c] of circle)for(const r of [.404,.512]){
      const [u,v,t]=rotated([p.length*a*r,vertical,p.length*c*r],[x,y,z,w])
      const radius=Math.hypot(dx+u,dz+t)
      if(radius>d*.508)continue
      const top=radius<=d*.4495?skin:rim
      if(q.y+v>top-.006)height=Math.max(height,top-v-.000036)
    }
  }
  if(height>q.y)b.setTranslation({...q,y:height},true)
}

const circle=Array.from({length:80},(_,i)=>[Math.cos(i*Math.PI/40),Math.sin(i*Math.PI/40)])

/** The empty mid-plane is equidistant from the rails. Break the tie
 * toward the upper one so a point in the window never sees a third rim. */
export function nearestRail(along:number,h:number,rail:number,edge:number){
  const half=h/2
  const centre=Math.max(half-rail+edge,Math.min(half-edge,Math.abs(along)))
  return along<0?-centre:centre
}

/** Project residual ball penetration onto the rounded annular rail.
 * The radial and axial clearances are measured in the frame's own axes.
 * This leaves the window between the rails and the centre unobstructed. */
function rimContact(ring:Load,ball:Load,predict:number){
  const {p,b}=ring,o=b.translation(),q=ball.b.translation(),d=p.length,r=ball.p.length*.5
  const x=q.x-o.x,y=q.y-o.y,z=q.z-o.z
  if(Math.hypot(x,y,z)>Math.hypot(.516*d,p.height/2)+r+predict)return false
  const rot=b.rotation(),{x:i,y:j,z:k,w}=rot
  const u=2*(i*j-k*w),v=1-2*(i*i+k*k),s=2*(j*k+i*w)
  const along=u*x+v*y+s*z
  const a=x-along*u,c=y-along*v,e=z-along*s
  const rho=Math.hypot(a,c,e)
  const {rail}=jingle(p),edge=Math.min(.007*d,rail*.15)
  const ay=along-nearestRail(along,p.height,rail,edge)
  const dr=rho-Math.max(.404*d+edge,Math.min(.512*d-edge,rho))
  const length=Math.hypot(dr,ay)
  if(predict)return length<r+edge+predict
  if(length<r+edge-.000034&&length>1e-8){
    const shift=(r+edge-.00003)/length-1,delta=dr/(rho||1)
    q.x+=shift*(ay*u+a*delta)
    q.y+=shift*(ay*v+c*delta)
    q.z+=shift*(ay*s+e*delta)
    ball.b.setTranslation(q,true)
  }
  return false
}

/** Contact at the two tangent points of the turned handle and gourd. */
function ground(w:PropWorld,{p,b}:Load){
  const q=b.translation(),d=p.length,{x,y,z,w:r}=b.rotation()
  const check=(a:number,h:number,c:number,radius:number)=>{
    const [dx,dy,dz]=rotated([a,h,c],[x,y,z,r])
    const top=workSurfaceHeight(w.machine.space,q.x+dx,q.z+dz)
    if(top===undefined)return
    const err=top+radius-q.y-dy
    if(err>.00004&&err<.006){
      q.y+=err-.00003
      b.setTranslation(q,true)
    }
  }
  if(p.kind==='maraca'){
    for(const a of [-.44,.291])check(d*a*Math.cos(lean),d*a*Math.sin(lean),0,d*(a<0?.0635:.211))
  }else{
    const u=2*(x*y+z*r),v=1-2*(x*x+z*z),s=2*(y*z-x*r)
    const tilt=Math.hypot(u,s)
    const h=(v<0?1:-1)*p.height/2
    if(q.y>Math.abs(h)+tilt*d*.55+.002)return
    const scale=-.512*d/(tilt||1)
    check(u*scale,h,s*scale,0)
    if(tilt>.1){
      // Test the downhill lips at their current offsets on the pins.
      const {radius,depth}=jingle(p)
      const first=b.numColliders()-(h<0?2:1)*stations
      for(let i=0;i<stations;i++){
        const {x:a,y:lip,z:c}=b.collider(first+i).translationWrtParent()!
        check(a-radius*u/tilt,lip+Math.sign(h)*depth*.1,c-radius*s/tilt,0)
      }
    }
  }
}

/** Integrate the actual head tension, even on a very light skin.
 * Split a fast approach and stiff spring into shorter steps rather
 * than clipping the selected tension to the 240 Hz tick. */
export function percussion(w:PropWorld|undefined){
  if(!w)return
  const drums=w.active.filter(p=>p.kind==='snare').map(p=>{
    const head=w.moving(p),rest=w.starts.get(p.id+':0')!.pos[1]
    const k=p.tune!.rate,m=p.mass,c=.218*Math.sqrt(k*m)
    const parts=w.machine.parts.filter(other=>other!==p&&(isBall(other)||other.kind==='tambourine'))
      .map(other=>({p:other,b:w.moving(other)}))
    return {p,head,rest,k,m,c,parts}
  })
  const rattles=w.active.filter(p=>p.kind==='maraca'||p.kind==='tambourine').map(p=>({p,b:w.moving(p)}))
  const shells=w.active.filter(p=>p.kind==='castanets').map(p=>({
    p,b:w.moving(p),spring:p.tune!.spring*.001,inertia:p.mass*p.length**2*.174,
  }))
  const tongues=w.active.filter(p=>p.kind==='kalimba').flatMap(p=>Array.from({length:keys},(_,i)=>({
    p,i,b:w.moving(p,i),weight:p.mass*fork(p,i)**2,
  })))
  if(!drums.length&&!rattles.length&&!shells.length&&!tongues.length)return
  const balls=w.machine.parts.filter(isBall).map(p=>({p,b:w.moving(p)}))
  const tick=w.dt
  const hard=[...shells,...tongues,...shells.map(({p})=>({p,b:w.bodies.get(p.id+':base')!}))]
  function approach(p:Part,head:R.RigidBody,other:Part,b:R.RigidBody){
    const l=other.length*.5,o=b.translation(),v=b.linvel()
    const ring=other.kind==='tambourine'
    const delta=Math.abs(v.y-head.linvel().y)*tick
    const radius=ring?Math.hypot(l*1.1,other.height/2):l
    return delta>(ring?.0008:.0007) && Math.abs(o.y-head.translation().y)<radius+delta+p.height*.026+.003&&
      Math.hypot(o.x-p.pos[0],o.z-p.pos[2])<radius+delta+p.length*.455
  }
  return {
    steps(){
      let n=1
      for(const {p,b,spring,inertia} of shells){
        const {angle,rate}=w.axle(p)
        if(Math.abs(angle)>.00001||Math.abs(rate)>.0001)
          n=Math.max(n,Math.ceil(Math.sqrt(spring/inertia)*tick/.8))
        for(const ball of balls){
          const q=ball.b.translation(),v=ball.b.linvel(),l=p.length
          const move=(Math.hypot(v.x,v.y,v.z)+Math.abs(rate)*l)*tick
          if(move<.0005||Math.hypot(q.x-p.pos[0],q.z-p.pos[2])>l*.59+move+ball.p.length*.5)continue
          if(b.collider(0).contactCollider(ball.b.collider(0),move+.002))return 8
        }
      }
      for(const {p,b} of tongues)for(const ball of balls){
        const q=ball.b.translation(),v=ball.b.linvel(),l=p.length
        const spin=b.angvel()
        const move=(Math.hypot(v.x,v.y,v.z)+Math.hypot(spin.x,spin.y,spin.z)*l)*tick
        if(move<.00075||Math.hypot(q.x-p.pos[0],q.z-p.pos[2])>l*.5+p.width*.5+move+ball.p.length*.5)continue
        if(b.collider(0).contactCollider(ball.b.collider(0),move+.001))return 6
      }
      for(const {p,head,rest,k,m,parts} of drums){
        if(parts.some(({p:a,b})=>approach(p,head,a,b)))return 8
        if(Math.abs(head.translation().y-rest)>1e-6||Math.abs(head.linvel().y)>.0001)
          n=Math.max(n,Math.ceil(Math.sqrt(k/m)*w.dt/.93))
      }
      for(const item of rattles)for(const ball of balls){
        const {p,b}=item,o=b.translation(),q=ball.b.translation(),v=b.linvel(),u=ball.b.linvel(),s=b.angvel()
        const predict=(Math.hypot(u.x-v.x,u.y-v.y,u.z-v.z)+Math.hypot(s.x,s.y,s.z)*p.length*.54)*tick
        if(predict<.00075||Math.hypot(o.x-q.x,o.y-q.y,o.z-q.z)>p.length*.62+p.height/2+ball.p.length/2+predict)continue
        if(p.kind==='tambourine'){
          if(rimContact(item,ball,predict+.002))return 8
        }else for(let j=0;j<b.numColliders();j++)
          if(b.collider(j).contactCollider(ball.b.collider(0),predict+.003))return 8
      }
      return n
    },
    pull(dt:number){
      // A balanced return spring. A small instrument may need several
      // impulses per tick to preserve the user-selected stiffness.
      for(const {p,b,spring,inertia} of shells){
        const {angle,rate}=w.axle(p)
        const impulse=-(angle*spring+.46*Math.sqrt(inertia*spring)*rate)*dt
        b.applyTorqueImpulse({x:Math.sin(p.yaw)*impulse,y:0,z:Math.cos(p.yaw)*impulse},true)
      }
      for(const {p,b,i,weight} of tongues){
        const {angle,rate}=w.axle(p,i)
        const impulse=-(angle*2180+rate*16.5)*weight*dt
        b.applyTorqueImpulse({x:Math.sin(p.yaw)*impulse,y:0,z:Math.cos(p.yaw)*impulse},true)
      }
      for(const {head,rest,c,k} of drums){
        const force=k*(rest-head.translation().y)-c*head.linvel().y
        head.applyImpulse({x:0,y:force*dt,z:0},true)
      }
    },
    settle(){
      for(const item of rattles){
        ground(w,item)
        if(item.p.kind==='tambourine')for(const ball of balls)rimContact(item,ball,0)
      }
    },
    seat(world:R.World,t:number,hits:Hit[]){
      for(const {p} of shells){
        w.orchestra.snap(p,t,hits)
        seatJoint(w,p)
      }
      for(const {p,i} of tongues)seatJoint(w,p,i)
      if(hard.length&&balls.length){
        // Re-seating a stop can lift a key through the striker. Recover
        // contact against the same surface Rapier used for its impulse.
        world.propagateModifiedBodyPositionsToColliders()
        for(const {b,p} of hard)for(const ball of balls){
          const q=ball.b.translation(),r=ball.p.length/2,o=b.translation()
          if(Math.hypot(o.x-q.x,o.y-q.y,o.z-q.z)>p.length+r)continue
          const shape=ball.b.collider(0).shape,rotation=ball.b.rotation()
          for(let j=0;j<b.numColliders();j++){
            const hit=b.collider(j).contactShape(shape,q,rotation,0)
            if(!hit||hit.distance>=-.000028)continue
            const v=hit.normal1,s=-hit.distance-.000024
            q.x+=s*v.x;q.y+=s*v.y;q.z+=s*v.z
            ball.b.setTranslation(q,true)
          }
        }
      }
      for(const {p,head,parts} of drums){
        seatJoint(w,p)
        const y=head.translation().y+p.height*.025
        // At the lower stop the skin cannot yield to the weight. Keep
        // the striker on the upper side of the sheet after CCD.
        for(const {p:a,b} of parts){
          const q=b.translation()
          if(a.kind==='tambourine')seatRing({p:a,b},p,y)
          if(isBall(a)){
            const over=Math.max(0,Math.hypot(q.x-p.pos[0],q.z-p.pos[2])-p.length*.4495)
            const r=a.length/2-.00003
            if(over>=r)continue
            const at=y+Math.sqrt(r*r-over*over)
            if(q.y<at&&q.y>y-r)b.setTranslation({...q,y:at},true)
          }
        }
      }
    },
  }
}
