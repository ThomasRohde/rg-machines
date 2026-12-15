import type { Hit, Part } from '../model'
import type { PropWorld } from './world'
import { openAngle } from './pencil-layout'

export class Desk {
  // A catch holds the lid upright until an impact inside the rim.
  private locked=new Set<string>()
  private unlatched=new Map<string,Part>()
  private world:PropWorld
  constructor(world:PropWorld) {this.world=world}
  step(p:Part,t:number,hits:Hit[]) {
    const w=this.world,k=p.tune!
    switch(p.kind) {
      case 'ruler': case 'stapler': case 'clothespin': case 'pencilcase': {
        const {angle,rate}=w.axle(p)
        const b=w.moving(p)
        if(p.kind==='pencilcase') {
          const cause=this.unlatched.get(p.id)
          if(!cause) {
            if(!this.locked.has(p.id)) {b.lockRotations(true,true);this.locked.add(p.id)}
            return
          }
          if(angle>openAngle-.042) w.signal(hits,t,p,cause,Math.abs(rate))
          w.torque(b,p,k.spring*.001-.0021*rate)
        }else if(p.kind==='clothespin'){
          w.torque(b,p,-k.spring*(angle+.117)-.00042*rate)
          const stop=w.starts.get(p.id+':0')!.hinge!.limits![1]
          if(angle>Math.min(.154,stop*.8))w.signal(hits,t,p,undefined,Math.abs(rate))
        }else if(p.kind==='stapler'){
          // A preloaded spring balances the arm. Scale the damping with
          // its inertia, including at the short and light end of the range.
          const inertia=p.mass*p.length**2/3
          const drag=.79*Math.sqrt(k.spring*inertia)
          const stroke=-w.starts.get(p.id+':0')!.hinge!.limits![0]
          w.torque(b,p,(-k.spring*angle-rate*(drag+k.spring*w.dt))/
            (1+(drag+k.spring*w.dt)*w.dt/inertia))
          if(angle<-.74*stroke)
            w.signal(hits,t,p,undefined,Math.abs(rate))
        } else {
          // Solve Coulomb friction and gravity as a single torque on
          // the leaf. At rest the joint can carry any load up to drag.
          const inertia=p.mass*(p.length**2+p.height**2)/12
          const gravity=-p.mass*9.81*p.length*.25*Math.cos(p.angle+angle)
          const limit=k.drag*.001
          const friction=Math.max(-limit,Math.min(limit,gravity+rate*inertia/w.dt))
          w.torque(b,p,gravity-friction)
          if(Math.abs(angle)>.18) w.signal(hits,t,p,undefined,Math.abs(rate))
        }
        break
      }
      case 'pen': {
        const b=w.moving(p),v=b.linvel().y
        const pressed=(p.pos[1]+p.height*.966-b.translation().y)/p.height
        if(pressed>.053)w.signal(hits,t,p,undefined,Math.abs(v))
        const detent=w.fired.has(p.id)?.074:0
        const drag=.7*Math.sqrt(k.spring*p.mass)+k.spring*w.dt
        w.force(b,0,(k.spring*p.height*(pressed-detent)-v*drag)/(1+drag*w.dt/p.mass),0)
        break
      }
    }
  }
  /** A long blade magnifies a fraction of a degree of solver slop.
   * Seat it on the stop before recording, retaining any inward bounce. */
  settle(p:Part) {
    const w=this.world
    if(p.kind==='pen'){
      const body=w.moving(p)
      const [x,y,z]=w.starts.get(p.id+':0')!.pos
      const extent=y-p.height*.074
      const at=body.translation().y
      if(at<extent||at>y){
        body.setTranslation({x,y:at<extent?extent:y,z},true)
        const rate=body.linvel().y
        if(at<extent?rate<0:rate>0)body.setLinvel({x:0,y:0,z:0},true)
      }
      return
    }
    const {angle:rotation,rate}=w.axle(p)
    const hinge=w.starts.get(p.id+':0')!.hinge!
    const [lo,hi]=hinge.limits!
    // A fully folded ruler can pass the +/-pi representation seam.
    const mid=(lo+hi)*.5
    const angle=mid+Math.atan2(Math.sin(rotation-mid),Math.cos(rotation-mid))
    if(angle>=lo && angle<=hi)return
    const body=w.moving(p)
    const a=(angle<lo?lo:hi)*.5
    const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
    body.setRotation({x:s*Math.sin(a),y:s*Math.cos(a),z:c*Math.sin(a),w:c*Math.cos(a)},true)
    const [x,y,z]=hinge.anchor
    body.setTranslation({x,y,z},true)
    if(angle<lo?rate<0:rate>0){
      body.setAngvel({x:0,y:0,z:0},true)
      body.setLinvel({x:0,y:0,z:0},true)
    }
  }
  impact(p:Part,other:Part,hit:Hit) {
    if(p.kind!=='pencilcase' || this.unlatched.has(p.id) || hit.impulse<p.tune!.threshold*.001)return
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const x=hit.pos[0]-p.pos[0],z=hit.pos[2]-p.pos[2]
    if(Math.abs(c*x-s*z)>p.length*.485 || Math.abs(s*x+c*z)>p.width*.48 ||
      hit.pos[1]>p.pos[1]+p.height*.35) return
    this.unlatched.set(p.id,other)
    this.world.moving(p).lockRotations(false,true)
  }
}
