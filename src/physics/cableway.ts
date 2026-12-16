import R from '@dimforge/rapier3d-deterministic-compat'
import type { Hit,Part } from '../model'
import { liftFloor,tiltOf,travel } from '../props/curtain-layout'
import { seatJoint } from '../props/stops'
import { clamp,type PropWorld } from '../props/world'
import { contact,gauge,move,unit,type Surface } from './contacts'

const g=9.81
const cargo=(p:Part)=>['marble','pingpong','weight','roller','coin','rollingpin','spool','magnet','eraser'].includes(p.kind)
function transit(w:PropWorld,p:Part){
  const b=w.moving(p),v=b.linvel(),r=b.translation(),[u,h,f]=w.starts.get(p.id+':0')!.pos
  const a=tiltOf(p),y=Math.sin(a),x=Math.cos(a)*Math.cos(p.yaw),z=-Math.cos(a)*Math.sin(p.yaw)
  return {at:(r.x-u)*x+(r.y-h)*y+(r.z-f)*z,speed:v.x*x+v.y*y+v.z*z}
}

/** The lift's two slides share one inextensible line. The trolley's
 * guide carries a load-rated parking brake and a viscous running brake.
 * Resolve both with the contacts, including in subdivided ticks. */
export class Cableways {
  private parked=new Map<Part,R.PrismaticImpulseJoint>()
  private lifts:Part[]
  readonly cars:Part[]
  private w:PropWorld
  private loads:Part[]
  constructor(w:PropWorld){
    this.w=w
    this.cars=w.active.filter(p=>p.kind==='lift'||p.kind==='trolley')
    this.lifts=this.cars.filter(p=>p.kind==='lift')
    this.loads=w.machine.parts.filter(cargo)
  }

  steps(){
    const w=this.w,dt=w.dt
    let n=Math.ceil(dt*240)
    // A weight has a thin foot and a broad shoulder. Once the foot
    // has passed through the deck, the next contact is on the wrong
    // side. Subdivide only near the car, using relative approach.
    for(const p of this.cars){
      const car=w.moving(p),a=car.translation(),u=car.linvel()
      const lift=p.kind==='lift',c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      const half=lift?p.length*.5:p.width*.616
      // A load sharing the car's speed still has that full speed
      // relative to the deck as soon as the car bottoms out.
      const speedOfCar=Math.hypot(u.x,u.y,u.z)
      const at=lift?0:transit(w,p).at
      const stop=lift?(u.y<0?a.y-p.pos[1]-.027:p.pos[1]+p.height+.027-a.y):
        Math.min(travel(p)-at,at)
      const landing=stop<dt*(speedOfCar+g*dt)+.003||lift&&p.tune!.brake*dt>.2*p.mass
      for(const load of this.loads){
        const body=w.moving(load),b=body.translation(),v=body.linvel()
        const speed=Math.max(Math.hypot(v.x-u.x,v.y-u.y,v.z-u.z),landing?speedOfCar:0)
        const step=dt*(speed+g*dt)
        if(step<=.002*n)continue
        const reach=.5*(load.kind==='weight'?Math.hypot(load.height,load.length):load.length)+step
        if(b.y<a.y-reach-.01||b.y>a.y+reach+(lift?.049:p.width*.42))continue
        const x=(b.x-a.x)*c-(b.z-a.z)*s,z=(b.z-a.z)*c+(b.x-a.x)*s
        if(Math.abs(x)>half+reach||Math.abs(z)>p.width*.5+reach)continue
        n=Math.max(n,Math.min(48,Math.ceil(step/.002)))
      }
    }
    return n
  }

  brake(p:Part,joint:R.PrismaticImpulseJoint){
    joint.configureMotorModel(R.MotorModel.ForceBased)
    if(!p.tune!.load){
      joint.configureMotorVelocity(0,p.tune!.brake)
      return
    }
    const force=(p.mass+p.tune!.load*.001)*g*-Math.sin(tiltOf(p))
    // The pawl can yield 4 mm before it trips. A sharp impact on a
    // light load can also trip it. Never test the authored mass alone.
    joint.configureMotorPosition(0,200000,640)
    joint.setMotorMaxForce(force)
    this.parked.set(p,joint)
  }

  pull(dt:number){
    for(const p of this.lifts){
      const car=this.w.moving(p),block=this.w.moving(p,1)
      const a=car.mass(),b=block.mass(),drag=p.tune!.brake*dt
      const slack=car.translation().y+block.translation().y-2*p.pos[1]-p.height-.079
      // Implicit drag opposes the car's resulting velocity, including
      // gravity. Equal, upward impulses take up a slack run but never
      // push a raised end down. Avoid feeding float noise into the line.
      const v=a*(car.linvel().y-g*dt)/(a+drag),u=block.linvel().y-g*dt
      const j=Math.max(0,(-v-u-(slack>1e-6?slack/dt:0))/(1/(a+drag)+1/b))
      car.applyImpulse({x:0,y:j-a*g*dt-drag*(v+j/(a+drag)),z:0},true)
      block.applyImpulse({x:0,y:j-b*g*dt,z:0},true)
    }
  }

  private takeUp(p:Part){
    const w=this.w,car=w.moving(p),block=w.moving(p,1)
    const a=car.mass(),b=block.mass(),x=car.translation(),y=block.translation()
    const excess=p.height+.079+2*p.pos[1]-x.y-y.y
    if(excess>0){
      // A landing can stretch the cable after the impulse above.
      // Split the extension by inverse mass, respecting both stops.
      const d=clamp(b*excess/(a+b),p.pos[1]+.027-x.y,p.pos[1]+.027+p.height-x.y)
      x.y+=d
      y.y+=excess-d
      car.setTranslation(x,false)
      block.setTranslation(y,false)
    }
    const v=car.linvel().y,u=block.linvel().y
    if(excess>=-1e-6&&v+u<0){
      let speed=(a*v-b*u)/(a+b)
      if(speed<0&&x.y<=p.pos[1]+.0270005||speed>0&&y.y<=p.pos[1]+.0520005)speed=0
      car.setLinvel({x:0,y:speed,z:0},false)
      block.setLinvel({x:0,y:-speed,z:0},false)
    }
  }

  seat(contacts?:()=>void){
    for(const p of this.cars){
      seatJoint(this.w,p)
      if(p.kind==='lift'){
        seatJoint(this.w,p,1)
        this.takeUp(p)
      }else if(this.parked.has(p)&&transit(this.w,p).at>.004){
        const joint=this.parked.get(p)!
        joint.configureMotorVelocity(0,p.tune!.brake)
        joint.setMotorMaxForce(1e9)
        this.parked.delete(p)
      }
    }
    if(this.w.seatLines())for(const p of this.lifts)this.takeUp(p)
    contacts?.()
    for(const p of this.cars)this.w.seatWeights(p)
  }

  signals(t:number,hits:Hit[]){
    const w=this.w
    for(const p of this.cars){
      if(w.fired.has(p.id))continue
      const body=w.moving(p),{x,y,z}=body.translation()
      if(p.kind==='lift'){
        if(Math.abs(y-p.pos[1]-liftFloor(p))>.018)w.signal(hits,t,p,undefined,body.linvel().y,[x,y,z])
      }else{
        const {at,speed}=transit(w,p)
        if(at>Math.min(.036,travel(p)*.052))w.signal(hits,t,p,undefined,speed,[x,y,z])
      }
    }
  }
}

/** A hard landing can push a deck metres per second before the rope
 * catches. Resolve remaining compression against the actual floor,
 * rims and runners at their constrained positions, retaining impulse,
 * spin and rebound. Include loads resting on the counterweight. */
export function seatCargo(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const parts=all.filter(r=>Number.isFinite(r.mass)&&(r.part?.kind==='lift'||r.part?.kind==='trolley'))
  if(!parts.length)return
  const loads=all.filter(r=>Number.isFinite(r.mass)&&r.part&&(cargo(r.part)||r.part.kind==='domino'))
  if(!loads.length)return
  const stock=new Map([...parts,...loads].map(r=>[r,gauge(r)]))
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const a of parts)for(const b of loads){
      const h=contact(a,b,stock)
      if(!h||h.distance>=-.027)continue
      move(b,h.normal1,(-.006-h.distance)/unit)
      world.propagateModifiedBodyPositionsToColliders()
    }
  }
}
