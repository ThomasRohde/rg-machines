import R from '@dimforge/rapier3d-deterministic-compat'
import type {Hit,Part} from '../model'
import { fabric,fold } from '../props/curtain-layout'
import { beds,seatJoint,seatMarbles } from '../props/stops'
import { clamp,type PropWorld } from '../props/world'

const tau=2*Math.PI
const torque=.39
export const drivenSet=(p:Part)=>p.kind==='stage'||p.kind==='curtains'

// A single friction point under a spinning flat foot can move steadily
// outwards even at a slow walk. Test the impulse required for the whole
// contact patch to stick, including its yaw moment. Outside the friction
// cone or the tipping limit, keep the full sliding or overturning solve.
function foot(p:Part){
  const round=p.kind==='weight',ice=p.kind==='ice'
  const h=ice?p.length:p.height,d=p.length,w=ice||round?d:p.width
  const support=round?.46*d:Math.min(d,w)*(ice?.39:.5)
  return {p,h,support,r:round?d*.5:Math.hypot(w,d)*.5}
}
interface Patch {
  body:R.RigidBody
  x:number; z:number; yaw:number; y:number
  vx:number; vz:number; spin:number
  budget:number; support:number
}

/** Integrate the governed spindle from its *measured* angular travel.
 * A strike, slipping load or taut rim cord changes the angle actually
 * delivered by the winding. The recording clock only samples the result. */
class Spindle {
  private swept=0
  private last:number
  private p:Part
  private w:PropWorld
  private world:R.World
  constructor(p:Part,w:PropWorld,world:R.World){
    this.world=world
    this.p=p;this.w=w;this.last=p.yaw
    this.feet=w.machine.parts.filter(q=>['eraser','weight','magnet','ice','domino'].includes(q.kind)).map(foot)
  }
  private feet:ReturnType<typeof foot>[]
  private bearing:Patch[]=[]

  private load(dt:number){
    const deck=this.p
    this.bearing.length=0
    for(const {p,h,support,r} of this.feet)for(let i=0;i<(p.kind==='domino'?p.count:1);i++){
      const body=this.w.moving(p,i),a=body.translation()
      const y=deck.pos[1]+deck.height+h*.5
      const x=a.x-deck.pos[0],z=a.z-deck.pos[2]
      if(a.y-y>.000004||y-a.y>.0005||Math.hypot(x,z)+r>deck.length*.5)continue
      const q=body.rotation(),v=body.linvel(),b=body.angvel()
      if(Math.hypot(q.x,q.z)>.002||Math.abs(v.y)>.02)continue
      const mu=p.kind==='ice'?Math.min(p.friction,deck.friction):(p.friction+deck.friction)*.5
      const budget=9.81*dt*Math.min(mu,2*support/h)
      if(!budget)continue
      this.bearing.push({body,x,z,y,yaw:2*Math.atan2(q.y,q.w),vx:v.x,vz:v.z,spin:b.y,budget,support})
    }
  }

  private freeContact(body:R.RigidBody){
    let hit=false
    const spindle=this.w.moving(this.p)
    for(let i=0;i<body.numColliders()&&!hit;i++){
      const stock=body.collider(i)
      this.world.contactPairsWith(stock,other=>{
        const load=other.parent()
        if(load!==spindle&&!this.bearing.some(a=>a.body===load))
          this.world.contactPair(stock,other,m=>{if(m.numSolverContacts())hit=true})
      })
    }
    return hit
  }

  private speed=0
  private step=0
  private drop=0
  private sticks({x,z,vx,vz,spin,budget,support}:Patch,delta:number,speed:number){
    const c=Math.cos(delta),s=Math.sin(delta)
    const dx=(c*z-s*x)*speed,dz=-(c*x+s*z)*speed
    return Math.hypot(dx-vx,dz-vz)+support*Math.abs(speed-spin)<=budget
  }

  private carry(delta:number,speed:number){
    const c=Math.cos(delta),s=Math.sin(delta)
    for(const {body,x,z,y,yaw} of this.bearing){
      const u=c*x+s*z,v=c*z-s*x,a=(yaw+delta)*.5
      body.setRotation({x:0,y:Math.sin(a),z:0,w:Math.cos(a)},false)
      body.setTranslation({x:this.p.pos[0]+u,y,z:this.p.pos[2]+v},false)
      body.setLinvel({x:v*speed,y:0,z:-u*speed},false)
      body.setAngvel({x:0,y:speed,z:0},false)
    }
  }

  pull(dt:number){
    this.load(dt)
    this.drop=9.81*dt
    const p=this.p,k=p.tune!,body=this.w.moving(p)
    const inertia=p.mass*p.length**2/8
    const v=body.angvel().y,left=Math.max(0,k.turns*tau-this.swept)
    let moment=inertia,momentum=inertia*v
    // Include a resting load by the parallel axis theorem. Project
    // the combined motion only if all the feet can actually grip.
    for(const {body,x,z,vx,vz,spin} of this.bearing){
      const m=body.mass(),i=1/body.effectiveWorldInvInertia().m22
      moment+=i+m*(x*x+z*z)
      momentum+=spin*i+m*(z*vx-x*vz)
    }
    const requested=k.speed*tau/60
    const target=Math.sign(requested)*Math.min(Math.abs(requested),left*6,Math.sqrt(left*torque/moment))
    const gain=Math.abs(target)<Math.abs(v)?38:13
    const impulse=clamp((target-v)*inertia*(-Math.expm1(-gain*dt)),-torque*dt,torque*dt)
    this.speed=(momentum+impulse)/moment
    this.step=this.speed*dt
    body.applyTorqueImpulse({x:0,y:impulse,z:0},true)
  }

  seat(){
    const body=this.w.moving(this.p),q=body.rotation()
    const yaw=2*Math.atan2(q.y,q.w)
    const free=Math.atan2(Math.sin(yaw-this.last),Math.cos(yaw-this.last))
    // An external strike or a lifted foot releases static friction.
    const held=this.bearing.length>0&&this.bearing.every(a=>{
      const q=a.body.rotation(),vy=a.body.linvel().y
      return this.sticks(a,this.step,this.speed)&&Math.hypot(q.x,q.z)<.002&&
        vy<=.02&&vy>=-.02-this.drop&&!this.freeContact(a.body)
    })&&!this.freeContact(body)
    const delta=held?this.step:free
    const end=this.p.tune!.turns*tau,left=end-this.swept
    const turn=Math.sign(delta)*Math.min(left,Math.abs(delta))
    this.last+=turn
    this.swept+=Math.abs(turn)
    const speed=this.swept>=end?0:held?this.speed:body.angvel().y
    if(held||this.swept>=end){
      body.setRotation({x:0,y:Math.sin(this.last*.5),z:0,w:Math.cos(this.last*.5)},false)
      body.setAngvel({x:0,y:speed,z:0},false)
      if(held&&this.bearing.every(a=>this.sticks(a,turn,speed)))this.carry(turn,speed)
    }
  }

  signal(t:number,hits:Hit[]){
    if(this.swept<=.014*tau)return
    const body=this.w.moving(this.p),{x,y,z}=body.translation()
    this.w.signal(hits,t,this.p,undefined,body.angvel().y,[x,y,z])
  }
}

export class Scenery {
  private w:PropWorld
  private tables:Spindle[]
  private curtains:Part[]
  private levels:ReturnType<typeof beds>
  private travel=new Map<R.RigidBody,number>()
  constructor(w:PropWorld,world:R.World){
    this.w=w
    this.tables=w.active.filter(p=>p.kind==='stage').map(p=>new Spindle(p,w,world))
    this.curtains=w.active.filter(p=>p.kind==='curtains')
    this.levels=this.curtains.length?beds(w.machine,false):[]
  }

  private support(body:R.RigidBody,r:number){
    const {x,y,z}=body.translation()
    let floor=-Infinity
    for(const b of this.levels){
      const u=x-b.x,v=z-b.z
      if(y<b.y||Math.abs(b.c*u-b.s*v)>b.u||Math.abs(b.s*u+b.c*v)>b.v)continue
      floor=Math.max(floor,b.y+r-.00003)
    }
    return floor
  }

  steps(){
    const dt=this.w.dt
    let n=this.tables.length?Math.ceil(dt*240):1
    for(const p of this.curtains){
      const k=p.tune!,force=this.w.power.current(p)*k.pull
      // A stationary curtain can still take a fast hit from either side.
      for(const ball of this.w.marbles){
        const body=this.w.moving(ball),v=body.linvel(),speed=Math.hypot(v.x,v.y,v.z)
        if(this.near(p,body,ball.length*.5+speed*dt))n=Math.max(n,Math.ceil(dt*speed/(ball.length*.083)))
      }
      for(const i of [0,1]){
        const v=this.w.moving(p,i).linvel()
        const slide=this.stroke(p,i)
        if((force>=0?slide>=fold(p)-1e-6:slide<1e-6)&&Math.hypot(v.x,v.z)<.0001)continue
        const reach=(Math.hypot(v.x,v.z)*p.mass+Math.abs(force)*dt)/(p.mass+k.brake*dt)
        n=Math.max(n,Math.ceil(dt*Math.max(240,reach/.003)))
      }
    }
    return Math.min(64,n)
  }

  private stroke(p:Part,i:number){
    const pos=this.w.moving(p,i).translation(),start=this.w.starts.get(p.id+':'+i)!.pos
    return (i?1:-1)*((pos.x-start[0])*Math.cos(p.yaw)-(pos.z-start[2])*Math.sin(p.yaw))
  }

  pull(dt:number){
    for(const spindle of this.tables)spindle.pull(dt)
    for(const p of this.curtains){
      const k=p.tune!,force=this.w.power.current(p)*k.pull
      for(const i of [0,1]){
        const body=this.w.moving(p,i),v=body.linvel()
        const x=Math.cos(p.yaw)*(i?1:-1),z=-Math.sin(p.yaw)*(i?1:-1)
        const speed=v.x*x+v.z*z
        const j=(force-speed*k.brake)*dt/(1+k.brake*dt/p.mass)
        body.applyImpulse({x:x*j,y:0,z:z*j},true)
      }
    }
  }

  seat(){
    for(const spindle of this.tables)spindle.seat()
    for(const p of this.curtains)for(const i of [0,1])seatJoint(this.w,p,i)
  }

  private near(p:Part,body:R.RigidBody,r:number){
    const q=body.translation(),x=q.x-p.pos[0],z=q.z-p.pos[2],y=q.y-p.pos[1]
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    return y>=-r&&y<=p.height+r&&Math.abs(z*c+x*s)<r+.073&&Math.abs(x*c-z*s)<p.length*.5+r
  }

  // A taut line can take back part of a stroke. Recut the contact mesh
  // only after the load, guides and end stops have all been seated.
  dress(world:R.World){
    let sync=true
    for(const p of this.curtains)for(const i of [0,1]){
      const body=this.w.moving(p,i),stroke=this.stroke(p,i)
      const shapes=this.w.starts.get(p.id+':'+i)!.shapes
      const at=shapes.findIndex(s=>s.tag==='velvet')
      const cloth=body.collider(at)
      if(Math.abs((this.travel.get(body)??0)-stroke)>=1e-6){
        this.travel.set(body,stroke)
        const {vertices,indices}=fabric(p,i?1:-1,stroke)
        cloth.setShape(new R.TriMesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED))
      }
      for(const ball of this.w.marbles){
        const load=this.w.moving(ball),r=ball.length*.5
        if(!this.near(p,load,r))continue
        if(sync){world.propagateModifiedBodyPositionsToColliders();sync=false}
        const fittings=shapes.filter(s=>s.tag!=='velvet')
        const floor=this.support(load,r)
        // The lower edge can push a marble down into the floor or
        // sill. Once it bears on the floor, resolve the rest of the
        // separation horizontally, tangent to that supporting plane.
        for(let j=0;j<12;j++){
          const q=load.translation()
          if(q.y<floor)load.setTranslation({...q,y:floor},true)
          seatMarbles(this.w,p,[ball],'base')
          seatMarbles(this.w,p,[ball],i,fittings)
          const a=load.translation(),b=cloth.projectPoint(a,false)?.point
          if(!b)break
          const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,d=Math.hypot(x,y,z)
          if(!d||d>=r-.00003)break
          const radius=r-.00001,s=radius/d
          const under=a.y>q.y+1e-8?a.y:floor
          const h=Math.max(b.y+y*s,under)
          const k=h===under&&Math.hypot(x,z)>1e-8?
            Math.sqrt(Math.max(0,radius**2-(h-b.y)**2))/Math.hypot(x,z):s
          load.setTranslation({x:b.x+x*k,y:h,z:b.z+z*k},true)
        }
      }
    }
  }

  signals(t:number,hits:Hit[]){
    for(const spindle of this.tables)spindle.signal(t,hits)
    for(const p of this.curtains){
      const opened=(this.stroke(p,0)+this.stroke(p,1))/(2*fold(p))
      if(opened>.063)this.w.signal(hits,t,p,undefined,opened)
    }
  }
}
