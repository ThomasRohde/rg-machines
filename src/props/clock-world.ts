import type R from '@dimforge/rapier3d-deterministic-compat'
import type { BodySpec, Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import { intermittent,clickAngle } from './indexing'
import { axialTool,eccentric } from './rotary'
import { toothed } from './teeth'
import { localPoint } from './rig'
import { clamp } from './world'
import { axisKey, clocked, driveAxis, gearing, quarter, rimInertia, slider, tau } from './gearing'

interface Motion {
  body:R.RigidBody
  axis:V3
  slide:boolean
  handStart?:boolean
  pos:number
  speed:number
  before:number
  inertia:number
}
type Joint={a:Motion,b:Motion,ratio:number,bias:number}

/** Inertia about the actual shaft including offsets of the weights and
 * the rotating tray. The same relative masses go into the contacts. */
export function shaftMass(p:Part,spec:BodySpec,i:number) {
  if(spec.guide)return p.mass
  // Effective inertia includes the hidden winding barrel and governor.
  if(p.kind==='clockmotor')return p.mass*(p.length*.881)**2/8
  if(p.kind==='flywheel')return rimInertia(p)[1]
  const up=driveAxis(p,i)[1]!==0
  let sum=0,moment=0
  for(const s of spec.shapes){
    const m=s.fraction??1
    const [x,y,z]=s.pos
    const [a,b,c]=s.size
    const local=s.type==='cylinder'?a*a/8:s.type==='sphere'?a*a/10:(a*a+(up?c*c:b*b))/12
    moment+=m*(x*x+(up?z*z:y*y)+local)
    sum+=m
  }
  return p.mass*moment/sum
}

export class ClockWorld {
  private parts:Part[]
  private w:PropWorld
  private motion=new Map<string,Motion>()
  private approach=new Map<string,number>()
  private locks=new Map<string,number>()
  private armed=new Set<string>()
  private taps=new Map<string,number>()
  private count=new Map<string,number>()
  constructor(w:PropWorld){this.w=w;this.parts=w.active.filter(clocked)}
  private sample(p:Part,i=0){
    const w=this.w,id=p.id+':'+i
    let m=this.motion.get(id)
    const spec=w.starts.get(id)!
    if(!m){
      const axis=spec.hinge?.axis??(p.kind==='cam'?[0,1,0]:[Math.cos(p.yaw),0,-Math.sin(p.yaw)])
      m={body:w.moving(p,i),axis,slide:!!spec.guide,pos:0,speed:0,before:0,inertia:shaftMass(p,spec,i)}
      this.motion.set(id,m)
    }
    const b=m.body,v=m.slide?b.linvel():b.angvel(),[x,y,z]=m.axis
    m.before=m.speed=x*v.x+y*v.y+z*v.z
    if(m.slide){
      const t=b.translation(),[a,d,c]=spec.pos
      m.pos=x*(t.x-a)+y*(t.y-d)+z*(t.z-c)
    }else{
      const q=b.rotation(),s=Math.sin(p.yaw*.5),c=Math.cos(p.yaw*.5)
      const phase=2*Math.atan2(y?q.y*c-q.w*s:q.z*c+q.x*s,q.w*c+q.y*s)
      m.pos+=Math.atan2(Math.sin(phase-m.pos),Math.cos(phase-m.pos))
    }
    return m
  }
  /** Seat both bearings at the recorded instant. Integration alone lets
   * the pinion creep by half a tooth against the rack's hard stops. A
   * contact on either wheel still changes the angular momentum of both. */
  settle(t:number,hits:Hit[]){
    for(const p of this.parts){
      if(!toothed(p)&&!axialTool(p)&&!intermittent(p))continue
      const a=this.sample(p)
      const pin=(m:Motion,i:number,angle:number)=>{
        const [x,y,z]=this.w.starts.get(p.id+':'+i)!.pos
        const c=Math.cos(p.yaw/2),s=Math.sin(p.yaw/2),u=Math.sin(angle/2),v=Math.cos(angle/2)
        m.body.setTranslation({x,y,z},false)
        m.body.setRotation(m.axis[1]?{x:0,y:s*v+c*u,z:0,w:c*v-s*u}:{x:s*u,y:s*v,z:c*u,w:c*v},false)
        m.pos=angle
      }
      if(axialTool(p))pin(a,0,a.pos)
      if(p.kind==='flywheel')continue
      const b=this.sample(p,1)
      if(intermittent(p)){
        const k=p.tune!
        const turn=(m:Motion,speed:number)=>{
          const [x,y,z]=m.axis
          m.body.setLinvel({x:0,y:0,z:0},false)
          m.body.setAngvel({x:x*speed,y:y*speed,z:z*speed},false)
        }
        pin(a,0,a.pos)
        turn(a,a.speed)
        if(p.kind==='geneva'){
          const {position,ratio}=quarter(a.pos,k.slots)
          if(k.engaged){
            const v=(a.inertia*a.speed+ratio*b.inertia*b.speed)/(a.inertia+ratio**2*b.inertia)
            turn(a,v)
            turn(b,v*ratio)
            const index=Math.round(position*k.slots/tau)
            if(ratio===0&&index!==(this.count.get(p.id)??0)){
              this.count.set(p.id,index)
              this.w.signal(hits,t,p,undefined,Math.max(.01,Math.abs(v)),
                this.w.starts.get(p.id+':1')!.pos,true)
            }
          }
          pin(b,1,k.engaged?position:b.pos)
        }else if(p.kind==='ratchet'){
          if(k.engaged){
            const pitch=tau/k.teeth,last=this.locks.get(p.id)??0
            const floor=Math.max(last,Math.floor(a.pos/pitch)*pitch)
            if(floor>last){
              this.locks.set(p.id,floor)
              const contact=localPoint(p,[.197*p.length,p.height+.392*p.length,0])
              this.w.signal(hits,t,p,undefined,Math.abs(a.speed),contact,true)
            }
            if(a.pos<=floor){
              pin(a,0,floor)
              turn(a,Math.max(0,a.speed))
            }
          }
          pin(b,1,k.engaged?clickAngle(a.pos*k.teeth/tau):0)
          turn(b,0)
        }else{
          const pitch=Math.PI/k.teeth,n=this.count.get(p.id)??0
          const limit=this.locks.get(p.id)??pitch
          // Hold a landed pin against the pallet, including between ticks.
          const phase=clamp(a.pos,n*pitch,limit)
          pin(a,0,phase)
          if(n*pitch>=limit-.000001||phase<=0&&a.speed<0)turn(a,0)
          pin(b,1,clamp(b.pos,-.29,.29))
          if(Math.abs(b.pos)>.29&&b.pos*b.speed>0)turn(b,0)
        }
        continue
      }
      if(p.kind==='cam'||p.kind==='crank'){
        // A pin in a solid rod cannot lag the wheel. The rolling
        // contact is unilateral: on a fast fall the tip can lift off.
        const [x,y,z]=this.w.starts.get(p.id+':1')!.pos
        const [u,v,w]=b.axis,d=p.length
        let travel,speed
        if(p.kind==='cam'){
          const {low,stop,yoke,ratio}=eccentric(p,a.pos)
          travel=clamp(b.pos,yoke-low,stop-low)
          speed=b.pos>=stop-low?Math.min(0,b.speed):
            b.pos<=yoke-low?Math.max(b.speed,ratio*a.speed):b.speed
        }else{
          const guide=slider(a.pos,d*.5,d*p.tune!.rod)
          travel=guide.position
          speed=a.speed*guide.ratio
        }
        b.body.setTranslation({x:x+travel*u,y:y+travel*v,z:z+travel*w},false)
        b.body.setRotation({x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)},false)
        b.body.setAngvel({x:0,y:0,z:0},false)
        b.body.setLinvel({x:speed*u,y:speed*v,z:speed*w},false)
      }else if(p.kind==='rack'){
        const [x,y,z]=this.w.starts.get(p.id+':1')!.pos
        const [u,,v]=b.axis,max=p.tune!.run*.0005
        const d=clamp(b.pos,-max,max)
        b.body.setTranslation({x:x+d*u,y,z:z+d*v},false)
        b.body.setRotation({x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)},false)
        b.body.setAngvel({x:0,y:0,z:0},false)
        if(b.pos>=max&&b.speed>0||b.pos<=-max&&b.speed<0){
          b.body.setLinvel({x:0,y:0,z:0},false)
          a.body.setAngvel({x:0,y:0,z:0},false)
        }
        pin(a,0,d*2/p.length)
      }else if(p.tune!.engaged){
        const {ratio}=gearing(p)
        const angle=(a.inertia*a.pos+ratio*b.inertia*b.pos)/(a.inertia+ratio**2*b.inertia)
        pin(a,0,angle)
        pin(b,1,angle*ratio)
      }
    }
  }
  step(t:number,hits:Hit[]){
    if(!this.parts.length)return
    const w=this.w,dt=w.dt
    const joints:Joint[]=[],stops:(()=>void)[]=[]
    const join=(a:Motion,b:Motion,ratio=1,pos=a.pos)=>{
      const limit=b.slide?.54:6
      joints.push({a,b,ratio,bias:clamp((pos-b.pos)*.137/dt,-limit,limit)})
    }
    for(const p of this.parts){
      this.sample(p)
      if(p.kind!=='clockmotor'&&p.kind!=='flywheel'&&p.kind!=='motor')this.sample(p,1)
    }
    for(const p of this.parts){
      const a=this.motion.get(p.id+':0')!,b=this.motion.get(p.id+':1')!
      const k=p.tune!,d=p.length,r=d*.5
      const start=w.starts.get(p.id+':0')!.pos
      const link=p.ends?.[0]
      if(link){
        const src=w.byId.get(link.part)!
        join(this.motion.get(src.id+':'+axisKey(src))!,a)
      }
      switch(p.kind){
        case 'clockmotor':{
          // The winding spring never adds a new turn. A slipping clutch
          // only delivers work in the direction in which it was wound.
          const sign=Math.sign(k.wind)
          const stroke=Math.max(0,Math.abs(k.wind)*tau-sign*a.pos)
          const push=Math.min(.36,k.stiffness*stroke)
          a.speed=(a.before+sign*dt*push/a.inertia)/(1+dt*k.brake*.001/a.inertia)
          a.speed=clamp(a.speed,-38,38)
          if(sign && stroke<.35)w.signal(hits,t,p,undefined,Math.abs(a.speed),start)
          break
        }
        case 'flywheel':
          if(!this.count.has(p.id)){
            a.speed+=k.spin*tau/60
            a.handStart=!!k.spin
            this.count.set(p.id,1)
          }
          if(Math.abs(a.before)>.16)w.signal(hits,t,p,undefined,a.before,start)
          break
        case 'bevel':case 'spur':{
          const ratio=gearing(p).ratio
          if(k.engaged)join(a,b,ratio,a.pos*ratio)
          if(Math.abs(b.speed)>.12)w.signal(hits,t,p,undefined,b.speed,start)
          break
        }
        case 'geneva':{
          if(!k.engaged)break
          const want=quarter(a.pos,k.slots)
          join(a,b,want.ratio,want.position)
          break
        }
        case 'rack':{
          const limit=k.run*.0005
          join(a,b,r,a.pos*r)
          stops.push(()=>{b.speed=clamp(b.speed,(-limit-b.pos)/dt,(limit-b.pos)/dt)})
          if(Math.abs(b.pos)>.003)w.signal(hits,t,p,undefined,b.speed,start)
          break
        }
        case 'crank':{
          const {position,ratio}=slider(a.pos,r,d*k.rod)
          join(a,b,ratio,position)
          if(b.pos>d*.31)w.signal(hits,t,p,undefined,b.speed,start)
          break
        }
        case 'cam':{
          // The contact is between two parallel cylinders. Solve the
          // normal analytically in the bearing frame. An off-centre
          // polygon contact can lock this roller when the frame is yawed.
          const {x,y,yoke,low,ratio}=eccentric(p,a.pos)
          const gap=low+b.pos-yoke
          const closing=ratio*a.before-b.before
          if(closing>.105&&gap<=closing*dt&&t-(this.taps.get(p.id)??-1)>.052){
            const pos=localPoint(p,[x*.074/.574,p.height+yoke-(yoke-y)*.074/.574,0])
            hits.push({type:'impact',t,a:p.id,b:p.id,pos,impulse:closing/(1/b.inertia+ratio**2/a.inertia)})
            this.taps.set(p.id,t)
          }
          // Only a compressive impulse can pass through the tip. Include
          // gravity from the coming step. The follower is free to coast
          // above the retreating cam and the load resists the drive.
          stops.push(()=>{
            const next=eccentric(p,a.pos+a.speed*dt)
            // Integrate gravity over the interval, allowing for the
            // solver substeps instead of pre-lifting by a full tick.
            const speed=(next.yoke-low-b.pos)/dt+9.81*dt*.5625
            const slope=(ratio+next.ratio)*.5
            const impulse=Math.max(0,speed-b.speed)/(1/b.inertia+slope*slope/a.inertia)
            b.speed+=impulse/b.inertia
            a.speed-=slope*impulse/a.inertia
          })
          if(b.pos>d*.004*k.lift)w.signal(hits,t,p,undefined,b.speed,start)
          break
        }
        case 'ratchet':{
          if(!k.engaged)break
          const pitch=tau/k.teeth
          const locked=this.locks.get(p.id)??0
          stops.push(()=>{a.speed=Math.max(a.speed,(locked-a.pos)*.29/dt)})
          b.speed=(clickAngle((a.pos+a.speed*dt)/pitch)-b.pos)/dt
          break
        }
        case 'escapement':{
          const pitch=Math.PI/k.teeth,n=this.count.get(p.id)??0
          let stop=this.locks.get(p.id)??pitch
          // The wheel travels one half tooth, then rests against a pallet.
          // Its lost kinetic energy gives the pendulum an alternating kick.
          const side=n%2===0?1:-1
          // The final solver step can be an arbitrarily small fraction
          // of a tooth. Use the incident speed before the stop clipped it.
          const incident=Math.max(this.approach.get(p.id)??0,a.before)
          this.approach.set(p.id,incident)
          if(a.pos>=stop-.00001 && incident>.002 && stop>n*pitch+.001){
            // The pallet gives up the impulse once the bob is already
            // travelling at the design swing. Avoid hammering the stops.
            const capacity=Math.max(0,.172*Math.sqrt(9.81/(k.swing*.001))-side*b.speed)
            const transfer=Math.min(capacity,incident*Math.sqrt(a.inertia/b.inertia)*.84)
            this.approach.delete(p.id)
            b.speed+=side*transfer
            a.speed=0
            this.count.set(p.id,n+1)
            w.signal(hits,t,p,undefined,incident,start,true)
          }
          if(n>0 && stop<=n*pitch+.001){
            if(side*b.pos<-.005)this.armed.add(p.id)
            const release=side>0?-.001:.023
            if(this.armed.has(p.id) && side*b.pos>=release && side*b.speed>.005) {
              stop=(n+1)*pitch
              this.locks.set(p.id,stop)
              this.armed.delete(p.id)
            }
          }
          stops.push(()=>{a.speed=clamp(a.speed,-Math.max(0,a.pos)*.11/dt,(stop-a.pos)/dt)})
          break
        }
      }
    }
    // Project relative speeds in shaft coordinates. Each row moves both
    // shafts, so an arrested load also brakes the upstream winding barrel.
    for(let i=0;i<12;i++){
      for(const {a,b,ratio,bias} of joints){
        if(t<=dt&&(a.handStart||b.handStart))a.handStart=b.handStart=true
        const impulse=(a.speed*ratio-b.speed+bias)/(1/b.inertia+ratio**2/a.inertia)
        a.speed-=ratio*impulse/a.inertia
        b.speed+=impulse/b.inertia
      }
      for(const apply of stops)apply()
    }
    // The full initial momentum is shared with coupled shafts. The
    // per-step correction limit otherwise caps a hand start at 143 rpm.
    for(const {axis:[x,y,z],body,speed,before,slide,inertia,handStart} of this.motion.values()){
      const cap=slide?1.5:t<=dt&&handStart?22:15
      const j=clamp(speed-before,-cap,cap)*inertia
      if(Math.abs(j)<1e-12)continue
      if(slide)body.applyImpulse({x:x*j,y:y*j,z:z*j},true)
      else body.applyTorqueImpulse({x:x*j,y:y*j,z:z*j},true)
    }
  }
}
