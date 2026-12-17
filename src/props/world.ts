import { crossing } from './curtain-layout'
import { Theatre } from './curtain-world'
import { PowerWorld } from './power-world'
import { ToyWorld } from './toy-world'
import { WaterWorld } from './water-world'
import { Orchestra } from './music-world'
import { WindWorld } from './wind-world'
import { ClockWorld } from './clock-world'
import { Kitchen } from './breakfast-world'
import { routedEye,mountedEye,towIndex } from './cables'
import { tapeLink } from './wire-layout'
import { WireWorld } from './wire-world'
import { GuideWorld } from './turns-world'
import { Desk } from './pencil-world'
import type R from '@dimforge/rapier3d-deterministic-compat'
import type { BodySpec, Eyelet, Hit, Machine, Part, V3 } from '../model'
import { added } from './registry'
import { pinAngle,seatJoint,seatMarbles } from './stops'
import { pointAt } from './anchors'
import { isBall,localPoint } from './rig'
import { nozzle, wick } from './wish-layout'

const vector=([x,y,z]:V3)=>({x,y,z})
const xyz=({x,y,z}:R.Vector):V3=>[x,y,z]
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(n,hi))
export function worldEye(body:R.RigidBody,local:V3) {
  const {x,y,z,w}=body.rotation()
  return vector(pointAt(xyz(body.translation()),[x,y,z,w],local))
}
export function tension(stretch:number,speed:number,k:number,damping:number) {
  return stretch>0 ? Math.max(0,k*stretch+damping*speed) : 0
}

export class PropWorld {
  private guides:GuideWorld
  private theatre:Theatre
  readonly power:PowerWorld
  private toys:ToyWorld
  readonly water:WaterWorld
  readonly orchestra:Orchestra
  private air:WindWorld
  private clock:ClockWorld
  private kitchen:Kitchen
  private wire=new WireWorld(this)
  private rigging:Set<Part>
  private pulls=new Set<Part>()
  private desk=new Desk(this)
  readonly bodies=new Map<string,R.RigidBody>()
  readonly starts=new Map<string,BodySpec>()
  readonly active:Part[]
  readonly byId:Map<string,Part>
  readonly fired=new Map<string,number>()
  private weights:Part[]
  readonly marbles:Part[]
  readonly pumps:Part[]
  constructor(readonly machine:Machine,readonly dt:number) {
    this.active=machine.parts.filter(p=>added(p.kind))
    this.byId=new Map(machine.parts.map(p=>[p.id,p]))
    // Brake and stop impulses can change within a tick. Solve
    // attached lines at the same cadence as their carriage or hinge.
    this.rigging=new Set(this.active.filter(p=>
      ['cord','pulley','tackle','drum'].includes(p.kind)&&p.ends?.some(e=>{
        const host=e&&this.byId.get(e.part)
        return e&&e.body!=='base'&&host&&(host.kind==='lift'||host.kind==='trolley'||host.kind==='stage'||host.kind==='curtains'||host.kind==='clapper'||crossing(host))
      })))
    for(const p of this.rigging)for(const e of p.ends!){
      const other=e&&e.body==='0'&&this.byId.get(e.part)
      if(other&&(other.kind==='springscale'||other.kind==='measure'))this.pulls.add(other)
    }
    this.weights=machine.parts.filter(p=>p.kind==='weight')
    this.marbles=machine.parts.filter(isBall)
    this.pumps=this.active.filter(p=>p.kind==='bellows')
    this.kitchen=new Kitchen(this)
    this.guides=new GuideWorld(this)
    this.clock=new ClockWorld(this)
    this.air=new WindWorld(this)
    this.theatre=new Theatre(this)
    this.power=new PowerWorld(this)
    this.toys=new ToyWorld(this)
    this.water=new WaterWorld(this)
    this.orchestra=new Orchestra(this)
  }
  add(spec:BodySpec,body:R.RigidBody) {
    this.bodies.set(spec.key,body)
    this.starts.set(spec.key,spec)
  }
  moving(p:Part,i=0) {return this.bodies.get(p.id+':'+i)!}
  force(body:R.RigidBody,x:number,y:number,z:number) {
    const dt=this.dt
    body.applyImpulse({x:x*dt,y:y*dt,z:z*dt},true)
  }
  axle(p:Part,i=0) {
    const b=this.moving(p,i),q=b.rotation(),spin=b.angvel()
    const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
    const angle=2*Math.atan2(q.z*c+q.x*s,q.w*c+q.y*s)
    return {angle:Math.atan2(Math.sin(angle),Math.cos(angle)),rate:spin.x*Math.sin(p.yaw)+spin.z*Math.cos(p.yaw)}
  }
  torque(body:R.RigidBody,p:Part,amount:number) {
    const axis=this.starts.get(p.id+':0')!.hinge!.axis
    body.applyTorqueImpulse({x:axis[0]*amount*this.dt,y:axis[1]*amount*this.dt,z:axis[2]*amount*this.dt},true)
  }
  signal(hits:Hit[],t:number,p:Part,from:Part|undefined,strength:number,position?:V3,repeat=false) {
    if(!repeat && this.fired.has(p.id)) return
    this.fired.set(p.id,t)
    hits.push({type:'signal',t,a:p.id,b:from?.id??'',pos:position??localPoint(p,[0,p.height*.6,0]),impulse:Math.abs(strength)})
  }
  attach(end:Eyelet) {
    const body=this.bodies.get(end.part+':'+end.body)!
    const at=worldEye(body,mountedEye(this.byId.get(end.part),end,this.machine.parts))
    return {body,at,velocity:body.velocityAtPoint(at)}
  }
  private band(p:Part) {
    const [first,second]=p.ends!
    if(!first || !second) return
    const a=this.attach(first),b=this.attach(second)
    const x=b.at.x-a.at.x,y=b.at.y-a.at.y,z=b.at.z-a.at.z
    const length=Math.hypot(x,y,z)
    if(length<=p.length) return
    const speed=((b.velocity.x-a.velocity.x)*x+(b.velocity.y-a.velocity.y)*y+(b.velocity.z-a.velocity.z)*z)/length
    // Limit the impulse in a single substep even for an extremely light load.
    const m=Math.min(...[a,b].map(o=>o.body.isFixed()?Infinity:o.body.mass()))
    const j=Math.min(12*this.dt,m*1.5,tension(length-p.length,speed,p.tune!.stiffness,p.tune!.damping)*this.dt)/length
    if(!a.body.isFixed()) a.body.applyImpulseAtPoint({x:x*j,y:y*j,z:z*j},a.at,true)
    if(!b.body.isFixed()) b.body.applyImpulseAtPoint({x:-x*j,y:-y*j,z:-z*j},b.at,true)
  }
  step(t:number,hits:Hit[]) {
    this.power.step(t,hits)
    this.theatre.step(t,hits)
    this.toys.step(t,hits)
    this.water.step(t,hits)
    this.orchestra.step(t,hits)
    this.air.step(t,hits)
    this.clock.step(t,hits)
    for(const p of this.active) {
      const b=this.moving(p),a=p.tune!
      switch(p.kind) {
        case 'toaster':case 'ladle':case 'mug':case 'egg':case 'lid':case 'ice':case 'whisk':case 'spinner':
          this.kitchen.step(p,t,hits);break
        case 'cord':case 'pulley':case 'drum':case 'tackle':case 'basket':
        case 'trampoline':case 'measure':case 'springscale':case 'doorstop':case 'spring':
          if(!this.rigging.has(p))this.wire.step(p,t,hits)
          break
        case 'loop':case 'flap':case 'switchtrack':case 'spiral':case 'stairs':case 'pegboard':
          this.guides.step(p,t,hits);break
        case 'ruler':case 'clothespin':case 'pen':case 'stapler':case 'pencilcase':
          this.desk.step(p,t,hits);break
        case 'band': this.band(p); break
        case 'cup': {
          const q=b.rotation()
          // Remove the mount yaw before measuring even at a 180° rotation.
          const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
          const angle=2*Math.atan2(q.z*c+q.x*s,q.w*c+q.y*s)
          const spin=b.angvel()
          const rate=spin.x*Math.sin(p.yaw)+spin.z*Math.cos(p.yaw)
          this.torque(b,p,-a.spring*Math.atan2(Math.sin(angle),Math.cos(angle))-.00075*rate)
          const limit=this.starts.get(p.id+':0')!.hinge!.limits![1]
          if(Math.abs(Math.sin(angle))>Math.min(.28,Math.sin(limit)*.85)) this.signal(hits,t,p,undefined,Math.abs(rate),xyz(b.translation()))
          break
        }
        case 'bellows': {
          const v=b.linvel().y,compression=this.starts.get(p.id+':0')!.pos[1]-b.translation().y
          const force=p.mass*9.81+a.spring*compression-v*.65*Math.sqrt(a.spring*p.mass)
          this.force(b,0,force,0)
          if(v<-.045) this.signal(hits,t,p,undefined,-v,localPoint(p,nozzle(p)))
          break
        }
        case 'candle':
        case 'blower':
        case 'pinwheel': {
          if(p.kind!=='pinwheel' && this.fired.has(p.id)) break
          const at=localPoint(p,p.kind==='candle'?wick(p):[p.kind==='blower'?-p.length*.28:0,p.height,0])
          const {wind,source,yaw}=this.air.at(at)
          if(!source && p.kind!=='pinwheel') break
          const axial=wind*Math.cos(yaw-p.yaw)
          if(p.kind==='pinwheel') {
            const size=p.length,rate=b.angvel()
            const spin=rate.x*Math.sin(p.yaw)+rate.z*Math.cos(p.yaw)
            const relative=axial-spin*size*.35
            const torque=.5*1.2*size**3*.17*relative*Math.abs(relative)
            // A light rotor can otherwise accelerate past the air stream
            // in a single step and reverse on the next. Bound the wind
            // impulse by the folded leaves' inertia and slip at high rpm.
            // Even the portable 60 Hz track resolves a 28 rev/s wheel.
            const terminal=clamp(axial/(size*.35),-56*Math.PI,56*Math.PI)
            const limit=(terminal-spin)*p.mass*size**2*.062/this.dt
            this.torque(b,p,clamp(clamp(torque,-.04,.04),Math.min(0,limit),Math.max(0,limit)))
            if(Math.abs(spin)>1.2) this.signal(hits,t,p,source,wind,at)
          } else {
            const flow=p.kind==='blower'?axial:wind
            if(flow>=a.wind)this.signal(hits,t,p,source,flow,at)
          }
          break
        }
        case 'bolt': {
          const v=b.linvel()
          this.force(b,-v.x*a.drag,0,-v.z*a.drag)
          const start=this.starts.get(p.id+':0')!.pos
          if(Math.hypot(b.translation().x-start[0],b.translation().z-start[2])>p.length*.06)
            this.signal(hits,t,p,undefined,Math.hypot(v.x,v.z),xyz(b.translation()))
          break
        }
        case 'flag': {
          if(this.fired.has(p.id)) {
            const dy=p.pos[1]+p.height*1.06-b.translation().y
            this.force(b,0,p.mass*9.81+a.spring*dy-b.linvel().y*.7*Math.sqrt(a.spring*p.mass),0)
          }
          break
        }
      }
    }
  }
  pullLines(t:number,hits:Hit[],dt:number){
    for(const p of this.rigging)this.wire.step(p,t,hits,dt)
  }
  seatLines(contacts?:(p:Part)=>boolean){
    let changed=false
    // A hook that hits its travel limit can no longer pay out. Seat
    // the hook before measuring the available line at each substep.
    for(const p of this.pulls)seatJoint(this,p)
    for(const p of this.rigging){
      if(p.kind==='drum')this.wire.seatDrum(p)
      // A load towed into a prop can stop a curtain. Keep it seated
      // against that prop and give the excess stroke back to the slide.
      else if(!p.ends?.some(e=>e&&e.body!=='base'&&this.byId.get(e.part)?.kind==='curtains'))
        this.wire.seatCable(p,contacts)
      // A descending span may haul its counterweight right up to a
      // sheave. Resolve that contact first so the remaining tension
      // loads the hinge instead of pulling the weight through the rim.
      const blocked=p.kind==='pulley'&&contacts?.(p)
      if(this.wire.seatRigging(p,blocked))changed=true
    }
    return changed
  }
  seatWeights(p:Part){
    if(this.weights.length)this.wire.seatPlate(p,this.weights)
  }
  contacts(t:number,hits:Hit[],first:number) {
    for(const p of this.active){
      if(!this.rigging.has(p)){
        if(p.kind==='pulley'||p.kind==='tackle'||tapeLink(p,this.byId)||towIndex(p,this.machine.parts)>=0||routedEye(p,this.machine.parts))this.wire.seatCable(p)
        if(p.kind==='drum')this.wire.seatDrum(p)
      }
      if(this.marbles.length&&(p.kind==='drum'||p.kind==='tackle'))this.wire.seatLine(p,this.marbles)
    }
    for(const p of this.active)if(p.kind==='basket')this.wire.seatBasket(p,this.weights)
    this.toys.settle()
    for(const p of this.active)if(p.kind==='toaster'||p.kind==='ladle')seatJoint(this,p)
    this.kitchen.settle()
    this.clock.settle(t,hits)
    for(const p of this.active){
      if(p.kind==='waterwheel'){
        const {angle,rate}=this.axle(p)
        pinAngle(this,p,angle,rate)
        if(this.marbles.length){
          seatMarbles(this,p,this.marbles)
          seatMarbles(this,p,this.marbles,'base')
        }
      }
      if(this.marbles.length&&(p.kind==='tank'||p.kind==='gutter'||p.kind==='stopcock'||
          p.kind==='drain'||p.kind==='siphon'||p.kind==='sponge'))
        seatMarbles(this,p,this.marbles,'base')
      if(p.kind==='musicbox'){
        seatJoint(this,p,1)
        seatMarbles(this,p,this.marbles,1)
        // A marble can roll straight from the plunger over all seven
        // blades. Seat it on the teeth after they move under the pins.
        const comb=this.orchestra.finishBarrel(p,t,hits)
        seatMarbles(this,p,this.marbles,'base',comb)
      }
      if(p.kind==='pad'||p.kind==='switchtrack'||p.kind==='flap'||p.kind==='doorstop'||p.kind==='spring'||p.kind==='trampoline'){
        seatJoint(this,p)
        seatMarbles(this,p,this.marbles)
      }
      if(p.kind==='pad'||p.kind==='spring'||p.kind==='trampoline'||p.kind==='cam')this.seatWeights(p)
      if(p.kind==='trampoline'||p.kind==='stairs'||p.kind==='pegboard'||p.kind==='flap'||p.kind==='switchtrack'||
        p.kind==='bank'||p.kind==='halfpipe'||p.kind==='funnel'||p.kind==='tube'||
        p.kind==='loop'||p.kind==='spiral'||p.kind==='lid'||p.kind==='ladle'||p.kind==='flywheel')this.guides.seat(p)
      if(p.kind==='mug'&&this.marbles.length)this.kitchen.seatCup(p,this.marbles)
      if(p.kind==='measure'||p.kind==='springscale'||p.kind==='ruler'||p.kind==='pencilcase'||p.kind==='clothespin'||p.kind==='stapler'||
        p.kind==='pen'||p.kind==='cup'||p.kind==='bellows'||p.kind==='bolt'||p.kind==='flag'||
        p.kind==='gong'||p.kind==='triangle'||p.kind==='cymbal')seatJoint(this,p)
      if(p.kind==='measure'||p.kind==='basket'||p.kind==='cup'||p.kind==='bellows'||p.kind==='flag'||p.kind==='confetti')seatMarbles(this,p,this.marbles)
    }
    const end=hits.length
    for(let i=first;i<end;i++) {
      const hit=hits[i]
      if(hit.type!=='impact') continue
      for(const id of [hit.a,hit.b]){
        const p=this.byId.get(id)
        if(!p) continue
        const other=this.byId.get(id===hit.a?hit.b:hit.a)
        if(other && other!==p) this.desk.impact(p,other,hit)
        if(other && other!==p && (p.kind==='confetti'||p.kind==='flag') && hit.impulse>=p.tune!.threshold*.001)
          this.signal(hits,t,p,other,hit.impulse,hit.pos)
      }
    }
  }
}
