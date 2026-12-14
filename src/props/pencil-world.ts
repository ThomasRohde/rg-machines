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
          if(angle>.154)w.signal(hits,t,p,undefined,Math.abs(rate))
        }else if(p.kind==='stapler'){
          // Counter the weight of the top and preload its return spring.
          w.torque(b,p,p.mass*9.81*p.length*.48-k.spring*angle-rate*.011)
          if(angle<-Math.atan2(p.height*.48,.86*p.length))
            w.signal(hits,t,p,undefined,Math.abs(rate))
        } else {
          const friction=Math.min(k.drag*.001,Math.abs(rate)*p.mass*p.length**2/(w.dt*12))
          w.torque(b,p,-Math.sign(rate)*friction)
          if(Math.abs(angle)>.18) w.signal(hits,t,p,undefined,Math.abs(rate))
        }
        break
      }
      case 'pen': {
        const b=w.moving(p),v=b.linvel().y
        const pressed=(p.pos[1]+p.height*.966-b.translation().y)/p.height
        if(pressed>.053)w.signal(hits,t,p,undefined,Math.abs(v))
        const detent=w.fired.has(p.id)?.074:0
        w.force(b,0,p.mass*9.81+k.spring*p.height*(pressed-detent)-v*.7*Math.sqrt(k.spring*p.mass),0)
        break
      }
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
