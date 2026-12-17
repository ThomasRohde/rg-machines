import R from '@dimforge/rapier3d-deterministic-compat'
import type { Hit,Part } from '../model'
import { cards,clapperStock,showY,signStock } from '../props/curtain-layout'
import { localPoint } from '../props/rig'
import { pinAngle,seatJoint } from '../props/stops'
import { clamp,type PropWorld } from '../props/world'
import { cargo,gauge,unit,type Surface } from './contacts'

const pi=Math.PI
export const titleBoard=(p:Part)=>p.kind==='clapper'||p.kind==='sign'

/** Inertia about the pin. The centre of mass of the stick is half
 * a span along the rail. The flap starts at the pivot barrel. */
export function titleMoment(p:Part){
  if(p.kind==='clapper'){
    const {span,lip}=clapperStock(p)
    return p.mass*(span*span+lip*lip)/3
  }
  const {r,gap,half}=signStock(p)
  return p.mass*(r*r+r*gap+gap*gap+half*half)/3
}

function phase(body:R.RigidBody,p:Part){
  const q=body.rotation(),c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  const angle=2*Math.atan2(q.x*c-q.z*s,q.w*c+q.y*s)
  return pi*.5+Math.atan2(-Math.cos(angle),Math.sin(angle))
}

function turnCard(b:R.RigidBody,p:Part,a:number){
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  const u=Math.cos(p.yaw),v=-Math.sin(p.yaw)
  const vel=b.angvel(),rate=vel.x*u+vel.z*v
  const speed=a<=0&&rate<0||a>=pi&&rate>0?0:rate
  const t=clamp(a,0,pi)*.5,x=Math.sin(t),y=Math.cos(t)
  b.setRotation({x:x*c,y:y*s,z:-x*s,w:y*c},false)
  b.setAngvel({x:speed*u,y:0,z:speed*v},false)
}

export class TitleBoards {
  private clappers:Part[]
  private signs:Part[]
  private loads:Part[]
  private joints=new Map<R.RigidBody,R.RevoluteImpulseJoint>()
  private incoming=new Map<Part,number>()
  private w:PropWorld
  constructor(w:PropWorld){
    this.w=w
    this.clappers=w.active.filter(p=>p.kind==='clapper')
    this.signs=w.active.filter(p=>p.kind==='sign')
    this.loads=w.machine.parts.filter(cargo)
  }

  /** A loose object can touch both sides of the jaws. Resolve the
   * load against the fixed rail first, then return the remaining
   * compression to the hinge. A blocked card bears on its own pin.
   * Keep Rapier's impact, friction and rebound in both cases. */
  clearances(world:R.World,refs:Map<number,Surface>){
    const all=[...refs.values()]
    const blades=all.filter(a=>this.joints.has(a.body)&&a.collider===a.body.collider(0))
    const checks=blades.flatMap(a=>{
      const p=a.part!,slate=p.kind==='clapper'
      const lever=slate?clapperStock(p).span:signStock(p).r
      const centre=a.body.translation()
      const walls=all.filter(b=>{
        if(!b.part||p===b.part)return false
        if(!b.body.isFixed())return slate&&cargo(b.part)
        const point=b.collider.projectPoint(centre,true)
        return point&&Math.hypot(point.point.x-centre.x,point.point.y-centre.y,
          point.point.z-centre.z)<lever+.023
      })
      const axis=slate?[Math.sin(p.yaw),Math.cos(p.yaw)]:[Math.cos(p.yaw),-Math.sin(p.yaw)]
      const stock=gauge(a)!
      return walls.map(b=>({a,b,p,slate,centre,stock,wall:gauge(b),axis}))
    })
    if(!checks.length)return
    return ()=>{
      world.propagateModifiedBodyPositionsToColliders()
      for(const {a,b,p,slate,centre,stock,wall,axis:[u,v]} of checks){
        if(!wall||!a.collider.contactCollider(b.collider,.003))continue
        const l=a.collider.translation(),r=b.collider.translation()
        const pos={x:(r.x-l.x)*unit,y:(r.y-l.y)*unit,z:(r.z-l.z)*unit}
        const h=stock.contactShape({x:0,y:0,z:0},a.collider.rotation(),wall,pos,b.collider.rotation(),0)
        if(!h||h.distance>=-.025)continue
        const {point1:q,normal1:n}=h
        const x=(l.x-centre.x)*unit+q.x,y=(l.y-centre.y)*unit+q.y,z=(l.z-centre.z)*unit+q.z
        // Normal velocity at the witness per radian of hinge travel.
        const arm=-v*y*n.x+(v*x-u*z)*n.y+u*y*n.z
        if(Math.abs(arm)<1)continue
        const step=clamp((h.distance+.006)/arm,-.08,.08)
        if(slate){
          const {angle,rate}=this.w.axle(p)
          pinAngle(this.w,p,clamp(angle+step,0,pi*.465),rate)
        }else turnCard(a.body,p,phase(a.body,p)+step)
        world.propagateModifiedBodyPositionsToColliders()
      }
    }
  }

  mount(p:Part,b:R.RigidBody,joint:R.RevoluteImpulseJoint){
    this.joints.set(b,joint)
    joint.configureMotorModel(R.MotorModel.ForceBased)
    if(p.kind==='sign')joint.setMotorMaxForce(.09)
  }

  steps(){
    const w=this.w,dt=w.dt
    let n=Math.ceil(dt*240)
    for(const p of this.clappers){
      const {rate,angle}=w.axle(p)
      const spring=angle>.00001?Math.sqrt(p.tune!.spring/titleMoment(p)):0
      n=Math.max(n,Math.ceil(dt*Math.max(10*spring,12*Math.abs(rate))))
      const {lip,span}=clapperStock(p)
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw),u=Math.cos(angle),v=Math.sin(angle)
      const a=w.moving(p).translation()
      for(const q of this.loads){
        const body=w.moving(q),b=body.translation(),vel=body.linvel()
        const distance=(b.x-a.x)*c-(b.z-a.z)*s,rise=b.y-a.y
        const x=distance*u+rise*v,y=rise*u-distance*v,z=(b.x-a.x)*s+(b.z-a.z)*c
        const travel=dt*(Math.hypot(vel.x,vel.y,vel.z)+9.81*dt+
          Math.min(span,Math.max(0,x))*(Math.abs(rate)+angle*spring*Math.min(1,spring*dt)))
        const reach=travel+.5*Math.hypot(q.length,q.height,q.width)
        if(x<-reach||x>span+reach||Math.abs(y)>lip+reach||Math.abs(z)>.0105+reach)continue
        n=Math.max(n,Math.ceil(travel/.00165))
      }
    }
    return Math.min(96,n)
  }

  pull(){
    const w=this.w
    for(const p of this.clappers){
      const {angle,rate}=w.axle(p),body=w.moving(p)
      const joint=this.joints.get(body)!
      const torque=p.mass*9.81*clapperStock(p).span*.5*Math.cos(angle)
      // Let the joint carry a seated arm. While closing, integrate the
      // brake and spring with any reaction from the object in the jaws.
      joint.setLimits(angle>.00001?-.25:0,pi*.465)
      joint.configureMotor(0,-torque/.00085,p.tune!.spring,.00085)
      if(angle>.00001)this.incoming.set(p,rate)
    }
    for(const p of this.signs){
      const k=p.tune!,volts=clamp(w.power.current(p)*k.ohms/5,0,1)
      const {r,gap}=signStock(p),brake=titleMoment(p)*39
      let released=true
      for(let i=0;i<cards;i++){
        const body=w.moving(p,i),joint=this.joints.get(body)!,turn=phase(body,p)
        // The pin frees its neighbour only after a real quarter turn.
        // On loss of power the lifted leaf still falls under gravity.
        if(released&&(turn>.09||volts>0)){
          const drive=Math.min(k.speed,3.8+Math.max(0,pi-turn)*17)*volts
          const torque=p.mass*9.81*(r+gap)*.5*Math.sin(turn)
          const drag=drive?brake:brake*.27
          joint.configureMotor(0,drive+torque/drag,0,drag)
        }else joint.configureMotor(0,0,titleMoment(p)*611,brake)
        released=turn>=pi*.5
      }
    }
  }

  seat(){
    const w=this.w
    for(const p of this.clappers){
      // A very small lift may settle in the first substep. Measure
      // the approach before the lower stop cancels that velocity.
      const {angle,rate}=w.axle(p)
      if(angle<=.00001&&this.incoming.has(p)&&rate<0)
        this.incoming.set(p,Math.min(rate,this.incoming.get(p)!))
      seatJoint(w,p)
    }
    for(const p of this.signs)for(let i=0;i<cards;i++){
      const b=this.w.moving(p,i)
      turnCard(b,p,phase(b,p))
    }
  }

  signals(time:number,hits:Hit[]){
    const w=this.w
    for(const p of this.clappers){
      const speed=this.incoming.get(p)
      if(speed!==undefined&&speed<-.12&&w.axle(p).angle<=.00001)
        w.signal(hits,time,p,undefined,speed,localPoint(p,[p.length*.341,p.height,0]))
    }
    for(const p of this.signs){
      let i=0
      while(i<cards&&phase(w.moving(p,i),p)>=pi-.00001)i++
      if(i===cards)w.signal(hits,time,p,undefined,i,localPoint(p,[0,showY(p),0]))
    }
  }
}
