import type R from '@dimforge/rapier3d-deterministic-compat'
import type { Hit, Part } from '../model'
import { mirrorInertia,mirrorStart } from './mirrors'
import type { PropWorld } from './world'

const spin=(y:number)=>({x:0,y,z:0})
const threshold=.014*2*Math.PI

function winding(p:Part,w:PropWorld){
  const body=w.moving(p),centre=body.translation()
  const drag=p.tune!.drag*.001/mirrorInertia(p)
  return {p,body,centre,drag,rate:mirrorStart(p),phase:p.yaw,travel:0,mean:0}
}

/** A free axle has one source of friction. Integrate the viscous brake
 * analytically even on the first tick. Pass the mean speed through the
 * contact solver so a glancing blow can still drive or stop the ball. */
export class MirrorBalls {
  private rotors:ReturnType<typeof winding>[]
  private balls:{body:R.RigidBody,r:number}[]
  constructor(private w:PropWorld,private world:R.World){
    this.rotors=w.active.filter(p=>p.kind==='disco').map(p=>winding(p,w))
    this.balls=w.marbles.map(p=>({body:w.moving(p),r:p.length*.5}))
  }
  steps(){
    const dt=this.w.dt
    let steps=1
    for(const {p,centre,rate} of this.rotors)for(const {body,r} of this.balls){
      const a=body.translation(),v=body.linvel(),d=p.length*.5
      const speed=Math.hypot(v.x,v.y,v.z)+9.81*dt
      if(Math.hypot(a.x-centre.x,a.y-centre.y,a.z-centre.z)>d*1.03+r+dt*speed)continue
      steps=Math.max(steps,Math.ceil(dt*(speed+d*Math.abs(rate))/.0014))
    }
    return Math.min(steps,96)
  }
  pull(dt:number){
    for(const rotor of this.rotors){
      const {body,drag,rate}=rotor
      const start=rate+(body.angvel().y-Math.fround(rate))
      const x=drag*dt
      rotor.mean=x?start*(-Math.expm1(-x)/x):start
      rotor.rate=start*Math.exp(-x)
      body.setAngvel(spin(rotor.mean),true)
    }
  }
  // A bearing iteration rounds angular velocity even in air. Admit
  // only real contact impulses, including a CCD rebound which clears
  // the solver manifold before we read the end of the substep.
  readonly loaded=new Set<R.RigidBody>()
  seat(dt:number){
    for(const rotor of this.rotors){
      const {body,phase,mean}=rotor
      const impulse=body.angvel().y-Math.fround(mean)
      let delta=mean*dt
      if(impulse&&this.loaded.has(body)){
        const q=body.rotation(),a=2*Math.atan2(q.y,q.w)-phase
        delta=Math.atan2(Math.sin(a),Math.cos(a))
        rotor.rate+=impulse
      }
      rotor.travel+=Math.abs(delta)
      rotor.phase+=delta
      const u=rotor.phase*.5
      body.setAngvel(spin(rotor.rate),true)
      body.setRotation({x:0,y:Math.sin(u),z:0,w:Math.cos(u)},true)
    }
    this.loaded.clear()
    if(!this.balls.length)return
    this.world.propagateModifiedBodyPositionsToColliders()
    for(const {p,body,centre} of this.rotors)for(const {body:load,r} of this.balls){
      const a=load.translation()
      if(Math.hypot(a.x-centre.x,a.y-centre.y,a.z-centre.z)>p.length*.514+r)continue
      // Resolve the remaining contact tolerance against the moving
      // glass itself. A marble may land between adjacent bevels.
      for(let i=0;i<body.numColliders();i++){
        const point=body.collider(i).projectPoint(a,false)?.point
        if(!point)continue
        const x=a.x-point.x,y=a.y-point.y,z=a.z-point.z,l=Math.hypot(x,y,z)
        if(l>=r-.000025||!l)continue
        const shift=(r-.000005)/l-1
        a.x+=x*shift
        a.y+=y*shift
        a.z+=z*shift
        load.setTranslation(a,true)
      }
    }
  }
  signals(t:number,hits:Hit[]){
    for(const {travel,p,rate,centre} of this.rotors)if(travel>=threshold)
      this.w.signal(hits,t,p,undefined,rate,[centre.x,centre.y,centre.z])
  }
}
