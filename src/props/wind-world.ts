import type R from '@dimforge/rapier3d-deterministic-compat'
import type { Hit, Part, V3 } from '../model'
import { clamp, type PropWorld, worldEye } from './world'
import { rotated } from './anchors'
import { localPoint } from './rig'
import { nozzle,throat } from './wish-layout'
import { balloonVolume, bladeCount, sailDims } from './wind-layout'

const rho=1.2
const xyz=({x,y,z}:R.Vector):V3=>[x,y,z]
const radians=Math.PI/180
const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const heading=(b:R.RigidBody)=>{
  const q=b.rotation()
  return 2*Math.atan2(q.y,q.w)
}
const span=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const axis=(a:number):V3=>[Math.cos(a),0,-Math.sin(a)]
const offset=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const pos=(b:R.RigidBody,local:V3)=>xyz(worldEye(b,local))
interface Jet {source:Part, origin:V3, yaw:number, speed:number, radius:number, travel:number}

/** A free jet broadens with distance. Pass its core through the actual
 * shutter aperture, turning it along the moving vanes. Only the strongest
 * stream at the receiver is used, including the original bellows profile. */
export class WindWorld {
  private w:PropWorld
  private fans:Part[]
  private gates:Part[]
  private receivers:Part[]
  private energy=new Map<string,number>()
  private started=new Set<string>()
  private jets:Jet[]=[]
  constructor(w:PropWorld){
    this.w=w
    this.fans=w.active.filter(p=>p.kind==='fan')
    this.gates=w.active.filter(p=>p.kind==='shutter')
    this.receivers=w.active.filter(p=>['whistle','windsock','vane','sailcart','pingpong','balloon','parachute','glider'].includes(p.kind))
  }
  private transit({source,origin,yaw,speed,radius,travel}:Jet,at:V3) {
    const pump=source.kind==='bellows',spread=pump?.25:.143
    const max=pump?1.1:source.length*11
    const remaining=new Set(this.gates)
    while(remaining.size){
      const dir=axis(yaw)
      let nearest:Part|undefined,slat=0
      let length=Math.min(max-travel,dot(offset(at,origin),dir))
      for(const gate of remaining){
        const normal=axis(gate.yaw)
        const cosine=dot(normal,dir)
        if(Math.abs(cosine)<.21)continue
        const reach=dot(offset(gate.pos,origin),normal)/cosine
        if(reach<=0 || reach>=length)continue
        const y=origin[1]+(pump?.12*reach:0)-gate.pos[1]
        const side=dot([origin[0]+dir[0]*reach-gate.pos[0],0,origin[2]+dir[2]*reach-gate.pos[2]],axis(gate.yaw-Math.PI/2))
        if(y<gate.height*.061||y>gate.height*.939||Math.abs(side)>gate.length*.5)continue
        nearest=gate
        // A load can hold a single louvre shut. Use the actual blade
        // crossed by the jet, even if its neighbours have fully opened.
        slat=clamp(Math.floor((side/gate.length+.5)*bladeCount),0,bladeCount-1)
        length=reach
      }
      if(!nearest)break
      const angle=span(heading(this.w.moving(nearest,slat))-nearest.yaw)
      if(angle<.061)return {wind:0,yaw}
      const outward=dot(dir,axis(nearest.yaw))>0?0:Math.PI
      yaw=nearest.yaw+angle-Math.PI*.5+outward
      speed*=.94*Math.sin(angle)
      origin=[origin[0]+length*dir[0],origin[1]+(pump?.12*length:0),origin[2]+length*dir[2]]
      travel+=length
      remaining.delete(nearest)
    }
    const [x,y,z]=offset(at,origin)
    const c=Math.cos(yaw),s=Math.sin(yaw)
    const reach=x*c-z*s
    if(reach<0 || reach+travel>max)return {wind:0,yaw}
    const r=radius+spread*(reach+travel)
    const dist=Math.hypot(x*s+z*c,y-(pump?reach*.12:0))
    if(dist>r)return {wind:0,yaw}
    const fall=pump?Math.min(1,source.height*.44/(r+.005)):radius/r
    return {wind:speed*fall*(1-(dist/r)**2),yaw}
  }
  at(at:V3){
    let wind=0,yaw=0,source:Part|undefined
    const w=this.w
    const base=this.jets.length
    for(const pump of w.pumps){
      const flow=-w.moving(pump).linvel().y
      if(flow<=.001) continue
      const area=pump.length*pump.width,radius=throat(pump)
      const speed=Math.min(35,flow*area*.55/(Math.PI*radius**2))
      this.jets.push({source:pump,origin:localPoint(pump,nozzle(pump)),yaw:pump.yaw,radius,speed,travel:0})
    }
    for(const jet of this.jets){
      const stream=this.transit(jet,at)
      if(stream.wind>wind){wind=stream.wind;yaw=stream.yaw;source=jet.source}
    }
    this.jets.length=base
    return {wind,yaw,source}
  }
  private spin(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,b=w.moving(p),d=p.length
    const dir=axis(p.yaw),rate=dot(xyz(b.angvel()),dir),target=k.speed*Math.PI/30
    const j=p.mass*d*d/8,remaining=this.energy.get(p.id)??k.energy
    const speed=Math.max(0,rate*d*.273)
    const torque=.5*rho*Math.PI*(d*.5)**2*speed**3/Math.max(1,rate)
    const loss=Math.min(torque,Math.abs(rate)*j*.65/w.dt)
    // Debit electrical work before applying it, including acceleration
    // from rest. A depleted motor leaves the blades free to coast.
    const request=clamp(j*16*(target-rate),0,.237)
    const charge=request*w.dt*(Math.max(0,rate)+request*w.dt/(2*j))/.79
    const scale=charge>0?Math.min(1,remaining/charge):0
    this.energy.set(p.id,Math.max(0,remaining-charge*scale))
    w.torque(b,p,request*scale-loss)
    const origin=localPoint(p,[d*.132,p.height,0])
    if(speed>.2){
      this.jets.push({source:p,origin,yaw:p.yaw,speed,radius:d*.52,travel:0})
      w.signal(hits,t,p,undefined,speed,origin)
    }
  }
  private turn(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,pitch=p.length/bladeCount,j=p.mass*pitch**2/12
    const spring=Math.min(k.spring*.001,1600*j)
    for(let i=0;i<bladeCount;i++){
      const b=w.moving(p,i),a=span(heading(b)-p.yaw),rate=b.angvel().y
      const torque=spring*(k.opening*radians-a)-1.76*Math.sqrt(spring*j)*rate
      b.applyTorqueImpulse({x:0,y:torque*w.dt,z:0},true)
      if(a>.38&&!w.fired.has(p.id))w.signal(hits,t,p,undefined,Math.abs(rate),xyz(b.translation()))
    }
  }
  step(t:number,hits:Hit[]){
    this.jets.length=0
    for(const p of this.fans)this.spin(p,t,hits)
    for(const p of this.gates)this.turn(p,t,hits)
    for(const p of this.receivers)this.catch(p,t,hits)
  }
  private catch(p:Part,t:number,hits:Hit[]){
    const w=this.w,d=p.length,k=p.tune!
    if(p.kind==='whistle'){
      const at=localPoint(p,[-d*.5,p.height,0]),air=this.at(at)
      const breath=air.wind*Math.cos(air.yaw-p.yaw)
      if(breath>k.threshold)w.signal(hits,t,p,air.source,breath,at)
      return
    }
    const b=w.moving(p),x=xyz(b.translation()),v=xyz(b.linvel())
    const signal=(power:number,source?:Part,at=x)=>w.signal(hits,t,p,source,power,at)
    if(p.kind==='windsock'){
      const {angle,rate}=w.axle(p)
      const mid=pos(b,[d*.45,0,0]),air=this.at(mid)
      const flow=air.wind*Math.cos(air.yaw-p.yaw)
      const cross=-Math.sin(angle)*flow-d*.54*rate
      const pressure=.5*rho*p.width*d*.8*cross*Math.abs(cross)
      const torque=d*.46*pressure+p.width**2*rho*flow*Math.abs(flow)*.05*d
      w.torque(b,p,clamp(torque,-p.mass*d*38,p.mass*d*38))
      if(flow>1.3 && angle>-.77 && rate>.16)signal(flow,air.source,mid)
      return
    }
    if(p.kind==='vane'){
      const air=this.at(x)
      const deflection=span(air.yaw-heading(b))
      // Solve quadratic air pressure and bearing drag at the end of
      // the step. Explicit drag could reverse a light arrow every tick.
      const centre=b.worldCom()
      const inertia=1/b.effectiveWorldInvInertia().m22+b.mass()*((centre.x-x[0])**2+(centre.z-x[2])**2)
      const h=w.dt/inertia,arm=.37*d,pressure=.5*rho*d**3*.035,drag=k.bearing*1e-6
      const rate=b.angvel().y,loss=1+h*drag
      const free=air.wind*Math.sin(deflection)-arm*rate/loss
      const across=2*free/(1+Math.sqrt(1+4*arm*h*pressure*Math.abs(free)/loss))
      const torque=(pressure*across*Math.abs(across)-rate*drag)/loss
      w.torque(b,p,clamp(torque,-p.mass*d*8,p.mass*d*8))
      if(Math.abs(span(heading(b)-p.yaw))>.21)signal(air.wind,air.source)
      return
    }
    const force=(f:V3,at?:V3)=>{
      const h=Math.min(w.dt,b.mass()*.42/(Math.hypot(...f)||1))
      const j={x:f[0]*h,y:f[1]*h,z:f[2]*h}
      if(at)b.applyImpulseAtPoint(j,{x:at[0],y:at[1],z:at[2]},true)
      else b.applyImpulse(j,true)
    }
    const q=b.rotation()
    const toWorld=(a:V3)=>rotated(a,[q.x,q.y,q.z,q.w])
    if(p.kind==='sailcart'){
      const {top,bottom,span}=sailDims(p)
      if(!span)return
      const centre=pos(b,[d*.052,(top+bottom)*.5,0])
      const normal=toWorld([1,0,0]),air=this.at(centre)
      const flow=air.wind*dot(axis(air.yaw),normal)-dot(v,normal)
      const drag=.5*rho*1.23*span*(top-bottom)*flow*Math.abs(flow)
      force([drag*normal[0],drag*normal[1],drag*normal[2]],centre)
      if(dot(v,normal)>.071&&air.wind>.2)signal(flow,air.source,centre)
      return
    }
    if(p.kind==='parachute'){
      const centre=pos(b,[0,p.height+d*.12,0]),air=this.at(centre)
      const relative=offset([air.wind*Math.cos(air.yaw),0,-air.wind*Math.sin(air.yaw)],
        xyz(b.velocityAtPoint({x:centre[0],y:centre[1],z:centre[2]})))
      const normal=toWorld([0,1,0]),incoming=dot(relative,normal)
      const area=Math.PI*(d*.5)**2*(1-k.vent*.01)
      const drag=.5*rho*area*(incoming>0?1.52:.58)*incoming*Math.abs(incoming)
      const side=.5*rho*.24*area*Math.hypot(...relative)
      force(normal.map((n,i)=>n*drag+side*(relative[i]-n*incoming)) as V3,centre)
      if(incoming>.22 && v[1]<-.15)signal(incoming,air.source,centre)
      return
    }
    const air=this.at(x),relative=offset([air.wind*Math.cos(air.yaw),0,-air.wind*Math.sin(air.yaw)],v)
    const speed=Math.hypot(...relative)
    if(p.kind==='glider'){
      const forward=toWorld([1,0,0]),up=toWorld([0,1,0])
      if(!this.started.has(p.id)){
        this.started.add(p.id)
        const u=p.mass*k.start
        b.applyImpulse({x:forward[0]*u,y:forward[1]*u,z:forward[2]*u},true)
        return
      }
      const chord=-dot(forward,relative),a=Math.atan2(dot(up,relative),chord)
      const angle=a+k.trim*radians
      const dynamic=.5*rho*d*p.width*.392*speed
      const lift=dynamic*1.44*Math.sin(2*angle),drag=dynamic*(.106+.71*Math.sin(angle)**2)
      const rise=dot(up,relative)
      force(relative.map((n,i)=>drag*n+lift*(chord*up[i]+rise*forward[i])) as V3)
      const arm=toWorld([0,0,1])
      const pitch=clamp(-dynamic*d*speed*.14*Math.sin(a)-dot(xyz(b.angvel()),arm)*p.mass*.069,-.01,.01)
      b.applyTorqueImpulse({x:arm[0]*pitch*w.dt,y:arm[1]*pitch*w.dt,z:arm[2]*pitch*w.dt},true)
      if(chord>.8&&lift>0)signal(chord,air.source)
      return
    }
    const gas=p.kind==='balloon'
    const drag=.5*rho*(gas?.483:.47)*Math.PI*(d*.5)**2*speed
    const lift=gas?rho*9.81*balloonVolume(p):0
    force([drag*relative[0],drag*relative[1]+lift,drag*relative[2]])
    if(gas?v[1]>.11:air.wind>1&&Math.hypot(...v)>.14)signal(Math.hypot(...v),air.source)
  }
}
