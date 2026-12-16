import type { Hit, Part, WaterTrace } from '../model'
import type { PropWorld } from './world'
import { clamp } from './world'
import { localPoint } from './rig'
import { below, canHead, canRadius, capacity, initial, inlet, millInertia, ml, outlet,
  port, ride, suction, tankDepth, tankFloor, waterHz, wet } from './water-layout'

const g=9.81,tau=Math.PI*2,rho=1000
/** Submerged volume of a circular float. Integrate the circular segment
 * cut by the water plane along the tilted axis. Use the two limiting
 * orientations explicitly to avoid cancellation at either end. */
export function immersed(p:Part,dy:number,vertical:number){
  const c=Math.min(1,Math.abs(vertical)),h=p.height,r=p.length*.5
  const spread=r*Math.sqrt(1-c*c),rise=c*h*.5,area=Math.PI*r*r
  if(dy<=-rise-spread)return 0
  if(dy>=rise+spread)return h*area
  if(spread<1e-8)return area*clamp(dy+.5*h,0,h)
  if(c<1e-6){
    const u=clamp(dy/spread,-1,1)
    return h*area*(.5+(Math.asin(u)+u*Math.sqrt(1-u*u))/Math.PI)
  }
  const primitive=(u:number)=>u<=-1?0:u>=1?u:
    u*(.5+Math.asin(u)/Math.PI)+(2+u*u)*Math.sqrt(1-u*u)/(3*Math.PI)
  return area*clamp(spread*(primitive((dy+rise)/spread)-primitive((dy-rise)/spread))/c,0,h)
}

type Column={
  p:Part,cap:number,volume:number,displaced:number,
  travel?:Float64Array,input?:Column,target?:Column,x:number,speed:number,jet:Float64Array,index:number,
  turns:number,prime:boolean,flights:{end:number,q:number}[],
  out:number,lost:number,stream:number[],
}
const bottom=(n:Column)=>n.p.pos[1]+tankFloor(n.p)
const level=(n:Column)=>bottom(n)+tankDepth(n.p)*(n.volume+n.displaced)/n.cap

/** Each vertical stream has a finite travel time. All arrivals happen
 * before extraction, including when a receiver precedes its source. */
export class WaterWorld {
  private nodes:Column[]=[]
  private tanks:Column[]=[]
  private floats:Part[]
  private trace:WaterTrace={initial:0,held:0,absorbed:0,flying:0,drained:0,spilled:0,levels:[]}
  private w:PropWorld
  private tick=0
  private interval:number
  constructor(w:PropWorld){
    this.w=w
    this.interval=Math.round(1/(w.dt*waterHz))
    this.floats=w.active.filter(p=>p.kind==='cork')
    const parts=w.active.filter(wet)
    for(const p of parts){
      const cap=capacity(p),volume=initial(p),stream=[Math.round(volume/cap*10000),0,0]
      const node:Column={p,cap,volume,displaced:0,stream,flights:[],x:0,speed:0,turns:0,prime:p.tune!.prime===1,
        jet:new Float64Array(0),index:0,out:0,lost:0}
      if(p.kind==='gutter')node.travel=new Float64Array(Math.ceil(ride(p)/w.dt)+1)
      this.nodes.push(node)
      if(p.kind==='tank')this.tanks.push(node)
      this.trace.initial+=volume
      this.trace.levels.push({id:p.id,rows:stream})
    }
    for(const node of this.nodes){
      const p=node.p
      const {to,fall,arm}=outlet(parts,p)
      const seconds=Math.sqrt(2*fall/g)
      node.jet=new Float64Array(Math.max(1,Math.round(seconds/w.dt)))
      node.target=this.nodes.find(n=>n.p===to)
      node.x=arm
      node.speed=g*seconds
      if(p.kind==='siphon'||p.kind==='screw'){
        const source=inlet(parts,p)
        node.input=this.tanks.find(n=>n.p===source)
      }
    }
  }
  finish(){
    if(!this.nodes.length)return
    const result={...this.trace}
    for(const n of this.nodes){
      if(n.p.kind==='sponge')result.absorbed+=n.volume
      else result.held+=n.volume
      for(const drop of n.jet)result.flying+=drop
    }
    return result
  }
  private arrival(source:Column,t:number,hits:Hit[]){
    const q=source.jet[source.index]
    if(q<=0)return
    source.jet[source.index]=0
    const into=source.target
    if(!into){this.trace.spilled+=q;return}
    const p=into.p
    if(into.travel){
      const seconds=ride(p)*Math.max(0,.5-source.x/p.length)
      const lag=Math.max(1,Math.round(seconds/this.w.dt))
      const add=Math.min(q,Math.max(0,into.cap-into.volume))
      into.travel[(this.tick+lag)%into.travel.length]+=add
      into.volume+=add
      this.trace.spilled+=q-add
      into.lost+=q-add
    }else into.volume+=q
    if(p.kind==='waterwheel'){
      const w=this.w,arm=source.x
      // Only the momentum relative to the arriving paddle can do work.
      const speed=Math.max(0,source.speed+w.axle(p).rate*arm)
      w.torque(w.moving(p),p,-.72*rho*q*speed*arm/w.dt)
    }
    if(p.kind==='sponge' && into.volume>=into.cap)
      this.w.signal(hits,t,p,source.p,into.cap)
  }

  private lift(n:Column,turns:number){
    const src=n.input
    if(!src || turns<=0)return 0
    const inletY=localPoint(n.p,suction(n.p))[1]
    const supply=Math.min(src.volume,src.cap*Math.max(0,level(src)-inletY)/tankDepth(src.p))
    const advance=turns*n.cap/3
    // Each pocket must travel three full turns before crossing the crest.
    // Quantise pocket boundaries, keeping the partial last bucket.
    const add=Math.min(advance,supply,Math.max(0,n.cap-n.volume))
    if(add>0){
      const end=Math.ceil(n.turns*24)/24+3
      const last=n.flights.at(-1)
      if(last && last.end===end)last.q+=add
      else n.flights.push({end,q:add})
      src.volume-=add
      n.volume+=add
    }
    let through=0
    while(n.flights.length && n.flights[0].end<=n.turns)through+=n.flights.shift()!.q
    return through
  }
  private siphon(n:Column){
    const src=n.input,p=n.p
    if(!n.prime || !src)return 0
    const inletY=localPoint(p,suction(p))[1],out=localPoint(p,port(p))[1]
    const head=level(src)-out,cover=level(src)-inletY
    if(head<=0 || cover<1e-8){n.prime=false;return 0}
    const area=Math.PI*(p.tune!.bore*.0005)**2
    const q=Math.min(src.volume,src.cap*cover/tankDepth(src.p),.715*area*Math.sqrt(2*g*head)*this.w.dt)
    src.volume-=q
    n.volume+=q
    return q
  }
  private auger(n:Column){
    const w=this.w,p=n.p,b=w.moving(p)
    const spin=b.angvel(),axis=w.starts.get(p.id+':0')!.hinge!.axis
    const v=axis[0]*spin.x+axis[1]*spin.y+axis[2]*spin.z
    const step=Math.max(0,v*w.dt/tau)
    n.turns+=step
    const k=p.tune!,goal=Math.min(k.speed*tau/60,Math.max(0,k.turns-n.turns)*tau*4)
    const inertia=.5*p.mass*(p.width*.163)**2
    const torque=clamp((goal-v)*inertia*.33/w.dt,-.015,.015)
    // The torque budget falls as the flights fill.
    const weight=rho*g*n.volume*p.height/(3*tau)
    const load=Math.min(weight,Math.max(0,v*inertia*.26/w.dt))
    w.torque(b,p,torque-load)
    return this.lift(n,step)
  }
  private tip(n:Column){
    const w=this.w,p=n.p,b=w.moving(p),k=p.tune!
    const {angle,rate}=w.axle(p)
    const arm=p.length*.632,target=-k.lean*Math.PI/180
    // A counterbalanced can. A preloaded torsion spring raises the
    // bottom about the fixed rose. An obstruction can hold the can back.
    const centre=b.worldCom()
    const moment=(centre.x-p.pos[0])*Math.cos(p.yaw)-(centre.z-p.pos[2])*Math.sin(p.yaw)-p.length*.314
    const j=p.mass*arm*arm,spring=Math.min(j*104,.17*j/w.dt**2)
    const gravity=b.mass()*g*moment
    w.torque(b,p,gravity+(target-angle)*spring-rate*1.52*Math.sqrt(j*spring))
    const rise=arm*Math.sin(-angle)+(n.volume/n.cap-.5)*canHead(p)*Math.cos(angle)
      +canRadius(p)*Math.sin(-angle)-p.height*.194*Math.cos(angle)
    return angle<-.055?ml*k.rate*Math.sqrt(clamp(rise/canHead(p),0,1))*w.dt:0
  }
  private release(n:Column,t:number,hits:Hit[]){
    const {p,cap}=n,k=p.tune!,dt=this.w.dt
    let out=0
    switch(p.kind){
      case 'wateringcan':out=this.tip(n);break
      case 'screw':out=this.auger(n);break
      case 'siphon':out=this.siphon(n);break
      case 'tank':out=ml*k.rate*Math.sqrt(Math.min(1,n.volume/cap))*dt;break
      case 'stopcock':out=ml*k.rate*k.open*.01*dt;break
      case 'drain':out=ml*k.rate*dt;break
      case 'sponge':out=Math.max(0,n.volume-cap);break
      case 'waterwheel':{
        const {rate}=this.w.axle(p)
        const inertia=millInertia(p)
        this.w.torque(this.w.moving(p),p,-rate*Math.min(k.drag*.001,inertia*.4/dt))
        if(Math.abs(rate)>.12)this.w.signal(hits,t,p,undefined,Math.abs(rate),localPoint(p,[0,p.height,0]))
        out=cap*dt*Math.abs(rate)/Math.PI
        break
      }
      case 'gutter':{
        const channel=n.travel!,end=this.tick%channel.length
        out=channel[end]
        channel[end]=0
        break
      }
    }
    out=clamp(out,0,n.volume)
    n.volume-=out
    const excess=Math.max(0,n.volume+n.displaced-cap)
    if(excess>0){
      n.volume=Math.max(0,cap-n.displaced)
      n.lost+=excess
      this.trace.spilled+=excess
    }
    if(out>1e-14 && p.kind!=='sponge' && p.kind!=='waterwheel')
      this.w.signal(hits,t,p,n.input?.p,out/dt,localPoint(p,port(p)))
    n.out+=out
    if(p.kind==='drain')this.trace.drained+=out
    else n.jet[n.index]=out
    n.index=(n.index+1)%n.jet.length
  }
  private displace(){
    for(const n of this.tanks){
      n.displaced=0
      if(n.volume<=0)continue
      const corks=this.floats.flatMap(p=>{
        const {x,y,z}=this.w.moving(p).translation()
        if(y<bottom(n)-.001 || !below(n.p,x,z))return []
        const q=this.w.moving(p).rotation()
        return [{p,y,axis:1-2*(q.x*q.x+q.z*q.z)}]
      })
      if(!corks.length)continue
      let lo=n.volume,hi=n.cap
      const occupancy=(amount:number)=>{
        const surface=bottom(n)+tankDepth(n.p)*amount/n.cap
        return corks.reduce((sum,c)=>sum+immersed(c.p,surface-c.y,c.axis),0)
      }
      // The free surface also includes the immersed fraction of the cork.
      for(let i=0;i<16;i++){
        const mid=(lo+hi)*.5
        if(mid<n.volume+occupancy(mid))lo=mid
        else hi=mid
      }
      n.displaced=Math.min(n.cap,occupancy(hi))
    }
  }
  private float(p:Part,t:number,hits:Hit[]){
    const w=this.w,b=w.moving(p),pos=b.translation()
    for(const n of this.tanks){
      if(n.volume<=0||pos.y<bottom(n)-.001 || !below(n.p,pos.x,pos.z))continue
      const q=b.rotation(),v=b.linvel(),area=Math.PI*p.length**2*.25
      const volume=immersed(p,level(n)-pos.y,1-2*(q.x*q.x+q.z*q.z))
      if(!volume)continue
      const fraction=volume/(area*p.height)
      const displaced=Math.min(n.volume,volume),lift=displaced*g*rho
      // A plunger displaces water at speed. The adjustable viscous loss
      // alone would launch a small cork clear of a pre-filled reservoir.
      const limit=.33*b.mass()/w.dt,drag=Math.min(limit,fraction*p.tune!.drag)
      const plunge=Math.min(limit,drag+.55*fraction*rho*area*Math.abs(v.y))
      w.force(b,-drag*v.x,lift-plunge*v.y,-drag*v.z)
      const s=b.angvel()
      const inertia=b.mass()*p.length*p.length*.08
      const restore=Math.min(lift*p.length*.11,inertia*122)*fraction
      const damp=Math.min(inertia/w.dt*.25,1.3*Math.sqrt(restore*inertia))
      b.applyTorqueImpulse({x:w.dt*(-2*(q.w*q.x+q.y*q.z)*restore-s.x*damp),
        y:-damp*s.y*w.dt,z:w.dt*(2*(q.x*q.y-q.w*q.z)*restore-s.z*damp)},true)
      if(pos.y>p.pos[1]+p.height*.5+.002 && v.y>.004)
        w.signal(hits,t,p,n.p,displaced,[pos.x,pos.y,pos.z])
      break
    }
  }
  step(t:number,hits:Hit[]){
    if(!this.nodes.length)return
    for(const n of this.nodes)this.arrival(n,t,hits)
    if(this.floats.length)this.displace()
    for(const n of this.nodes)this.release(n,t,hits)
    for(const p of this.floats)this.float(p,t,hits)
    if(++this.tick%this.interval)return
    for(const n of this.nodes){
      n.stream.push(Math.round((n.volume+n.displaced)/n.cap*10000),Math.round(n.out*waterHz/ml),Math.round(n.lost*waterHz/ml))
      n.lost=n.out=0
    }
  }
}
