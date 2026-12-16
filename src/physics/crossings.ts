import R from '@dimforge/rapier3d-deterministic-compat'
import type {Hit,Part} from '../model'
import { catchArm,catchTravel,crossing,deckInertia } from '../props/curtain-layout'
import { localPoint } from '../props/rig'
import { seatJoint } from '../props/stops'
import type { PropWorld } from '../props/world'
import { cargo } from './contacts'

/** The spindle has a single rotational degree of freedom. Use its
 * moment in all three principal directions so the locked directions
 * cannot amplify contact error on a narrow board. With the catch
 * engaged, its balancing load acts at the rated half-span. */
export function moments(p:Part,latched=false){
  const load=latched&&p.kind==='trapdoor'?p.tune!.trip*.001:0
  const i=deckInertia(p)+load*p.length**2/4
  return {x:i,y:i,z:i}
}

/** One real hinge per leaf. The latch carries the hatch itself. The
 * builder rates the remaining torque at the centre of the deck, so
 * both leverage and impulse matter. Let the joint solve the spring
 * and brake with the load rather than lagging behind it by one tick. */
export class Crossings {
  private catches=new Set<Part>()
  private standing=new Map<Part,{deck:Part,x:number,z:number}>()
  private incoming=new Map<Part,number>()
  private counterweight:boolean
  private joints=new Map<Part,R.RevoluteImpulseJoint>()
  private leaves:Part[]
  private cargo:Part[]
  private w:PropWorld
  constructor(w:PropWorld){
    this.w=w
    this.leaves=w.active.filter(crossing)
    this.cargo=w.machine.parts.filter(cargo)
    this.counterweight=w.active.some(p=>p.kind==='pulley'&&
      p.ends?.some(e=>e&&e.body==='0'&&this.leaves.some(q=>q.id===e.part))&&
      p.ends?.some(e=>e&&this.cargo.some(q=>q.id===e.part)))
  }

  mount(p:Part,joint:R.RevoluteImpulseJoint){
    this.joints.set(p,joint)
    const k=p.tune!
    joint.configureMotorModel(R.MotorModel.ForceBased)
    if(p.kind==='drawbridge')return
    const torque=9.81*p.length*.5*k.trip*.001
    joint.configureMotorPosition(0,100000,480)
    joint.setMotorMaxForce(torque)
    this.catches.add(p)
  }

  pull(){
    // Prevent slow sideways creep of an upright, static metal foot.
    // Preserve the vertical reaction. A tilted deck, moving cargo
    // or an incoming strike breaks the initial equilibrium.
    const w=this.w
    this.standing.clear()
    for(const p of this.leaves){
      if(Math.abs(w.axle(p).angle)>.00025)continue
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      const u=w.moving(p).translation()
      for(const q of this.cargo){
        if(q.kind!=='weight'||!p.friction&&!q.friction)continue
        const load=w.moving(q),a=load.translation()
        const x=(a.x-u.x)*c-(a.z-u.z)*s,z=(a.x-u.x)*s+(a.z-u.z)*c
        const r=q.length*.5
        if(x<r||x>p.length-r||Math.abs(z)+r>p.width*.5||Math.abs(a.y-u.y-.006-q.height*.5)>.0001)continue
        const v=load.linvel(),b=load.rotation()
        if(Math.hypot(v.x,v.y,v.z)<.003&&Math.hypot(b.x,b.z)<.003)
          this.standing.set(q,{deck:p,x:a.x,z:a.z})
      }
    }
    for(const [p,joint] of this.joints){
      if(this.catches.has(p))continue
      const {angle,rate}=this.w.axle(p)
      if(p.kind==='drawbridge'){
        // A speculative stop brakes a fast leaf while its tip is still
        // in midair. Only let the joint carry a load once seatJoint
        // has brought the leaf to the stops.
        const [,high]=w.starts.get(p.id+':0')!.hinge!.limits!
        joint.setLimits(angle>.00001?-.25:0,high)
        if(angle>.00001&&(p.tune!.raise>0||this.incoming.has(p)||angle*p.length>.0005))
          this.incoming.set(p,rate)
      }
      const k=p.tune!,hatch=p.kind==='trapdoor'
      const brake=.001*(hatch?k.brake:k.drag)
      const torque=p.mass*9.81*p.length*.5*Math.cos(angle)
      joint.configureMotor(0,-torque/brake,hatch?0:k.spring,brake)
    }
  }

  steps(){
    const w=this.w,dt=w.dt
    // The neck of a reeled-in weight can move from one side of
    // a sheave to the other in the time it takes a heavy leaf
    // to brake. Resolve its two rim contacts at a finer cadence.
    let n=Math.ceil(dt*(this.counterweight?960:240))
    for(const p of this.leaves){
      const {rate,angle}=w.axle(p)
      const d=p.length,body=w.moving(p),a=body.translation()
      const pulse=p.kind==='drawbridge'&&angle>.0001?Math.sqrt(p.tune!.spring/deckInertia(p)):0
      n=Math.max(n,Math.ceil(dt*Math.max(5*pulse,Math.abs(rate)*8)))
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw),u=Math.cos(angle),v=Math.sin(angle)
      for(const q of this.cargo){
        const ball=w.moving(q),b=ball.translation(),vel=ball.linvel()
        const distance=(b.x-a.x)*c-(b.z-a.z)*s
        const rise=b.y-a.y
        const x=distance*u+rise*v,y=rise*u-distance*v,z=(b.x-a.x)*s+(b.z-a.z)*c
        const step=dt*(Math.hypot(vel.x,vel.y,vel.z)+Math.abs(rate)*Math.min(d,Math.abs(x))+9.81*dt)
        if(step<.002*n)continue
        const reach=step+.5*(q.kind==='weight'?Math.hypot(q.height,q.length):q.length)
        if(x<-.011-reach||x>d+reach||Math.abs(z)>p.width*.5+reach||Math.abs(y)>.021+reach)continue
        n=Math.max(n,Math.ceil(step/.002))
      }
    }
    return Math.min(48,n)
  }

  seat(){
    for(const p of this.leaves){
      seatJoint(this.w,p)
      if(!this.catches.has(p))continue
      const {angle}=this.w.axle(p)
      if(-Math.sin(angle)*catchArm(p)<catchTravel)continue
      this.joints.get(p)!.setMotorMaxForce(1e9)
      const body=this.w.moving(p)
      body.setAdditionalMassProperties(p.mass,{x:0,y:0,z:0},moments(p),{x:0,y:0,z:0,w:1},true)
      body.recomputeMassPropertiesFromColliders()
      // After release a loaded hatch can be hundreds of times lighter
      // than its payload. Converge the braking impulse with that load.
      body.setAdditionalSolverIterations(Math.min(180,Math.ceil(8+1.5*p.tune!.trip*.001/p.mass)))
      this.catches.delete(p)
    }
    for(const [q,{deck,x,z}] of this.standing){
      const body=this.w.moving(q),v=body.linvel(),b=body.rotation()
      const {angle}=this.w.axle(deck)
      if(Math.hypot(v.x,v.y,v.z)>.004||Math.hypot(b.x,b.z)>.003||Math.abs(angle)>.00025)continue
      const u=this.w.moving(deck).translation()
      const along=(x-u.x)*Math.cos(deck.yaw)-(z-u.z)*Math.sin(deck.yaw)
      const y=u.y+along*Math.tan(angle)+.006+q.height*.5
      const mag=Math.hypot(b.y,b.w)
      body.setRotation({x:0,y:b.y/mag,z:0,w:b.w/mag},false)
      body.setTranslation({x,y,z},false)
      body.setLinvel({x:0,y:v.y,z:0},false)
      body.setAngvel({x:0,y:body.angvel().y,z:0},false)
    }
  }

  signals(time:number,hits:Hit[]){
    const w=this.w
    for(const p of this.leaves){
      if(w.fired.has(p.id))continue
      const {angle,rate}=w.axle(p)
      const hatch=p.kind==='trapdoor'
      if(hatch?angle<-.296:this.incoming.has(p)&&angle<=.00001){
        const pos=localPoint(p,[(Math.cos(angle)-.5)*p.length,p.height+p.length*Math.sin(angle),0])
        w.signal(hits,time,p,undefined,hatch?rate:this.incoming.get(p)!,pos)
      }
    }
  }
}
