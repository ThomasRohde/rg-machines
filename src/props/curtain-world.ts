import type { Hit, Part, V3 } from '../model'
import { cards, flapHeight, fold, liftFloor, scenic, showY, tiltOf, travel } from './curtain-layout'
import { localPoint } from './rig'
import { clamp, type PropWorld } from './world'

const g=9.81,tau=2*Math.PI
const vec=({x,y,z}:{x:number,y:number,z:number}):V3=>[x,y,z]
export class Theatre {
  private parts:Part[]
  private released=new Set<string>()
  private approaching=new Map<string,number>()
  private turns=new Map<string,number>()
  private w:PropWorld
  constructor(w:PropWorld){this.w=w;this.parts=w.active.filter(scenic)}

  private lift(p:Part,t:number,hits:Hit[]){
    const w=this.w,car=w.moving(p),block=w.moving(p,1)
    const v=car.linvel().y,u=block.linvel().y
    const a=car.mass(),b=block.mass(),dt=w.dt
    // Use the relative velocity. Gravity acts equally on both runs of line.
    const drag=(u-v)*.5*p.tune!.brake/(1+p.tune!.brake*dt/(a+b))
    const missing=p.height+.079-(car.translation().y+block.translation().y-2*p.pos[1])
    // Both ends rise under the same tension. Solve for a fixed sum of
    // heights after gravity, allowing a slack rope to go momentarily loose.
    const tension=Math.max(0,(2*g*dt-(v+u+drag*dt/a)+missing*.212/dt)/(dt/a+dt/b))
    w.force(car,0,drag+tension-a*g,0)
    w.force(block,0,tension-b*g,0)
    if(Math.abs(car.translation().y-p.pos[1]-liftFloor(p))>.018)
      w.signal(hits,t,p,undefined,v,vec(car.translation()))
  }
  private transit(p:Part,t:number,hits:Hit[]){
    const w=this.w,b=w.moving(p),v=b.linvel(),k=p.tune!
    const a=tiltOf(p),y=Math.sin(a),x=Math.cos(a)*Math.cos(p.yaw),z=-Math.cos(a)*Math.sin(p.yaw)
    const speed=v.x*x+v.y*y+v.z*z
    const brake=k.brake/(1+k.brake*w.dt/p.mass)
    // A friction brake holds the empty car up to the specified extra load.
    // Once the pawl slips, only the running brake resists the descent.
    const along=(b.translation().y-w.starts.get(p.id+':0')!.pos[1])/y
    if(along>.004 || k.load===0)this.released.add(p.id)
    const hold=this.released.has(p.id)?0:clamp(p.mass*(g*y-speed/w.dt),g*y*(p.mass+k.load*.001),0)
    const f=hold-brake*speed
    w.force(b,x*f,y*f,z*f)
    if(along>Math.min(.036,travel(p)*.052))w.signal(hits,t,p,undefined,speed,vec(b.translation()))
  }
  private leaf(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,body=w.moving(p),d=p.length
    const {rate,angle}=w.axle(p)
    const moment=body.mass()*d*d*.312
    const brake=(s:number)=>s/(1+s*w.dt/moment)
    if(p.kind==='trapdoor'){
      // A load overcomes a latch moment rated at the centre of the hatch.
      const gravity=g*body.mass()*d*4/9
      if(angle<-.067)this.released.add(p.id)
      const latch=this.released.has(p.id)?0:
        clamp(gravity-angle*moment*324-rate*moment*31,0,gravity+g*d*.5*k.trip*.001)
      w.torque(body,p,latch-gravity*Math.cos(angle)-brake(k.brake*.001)*rate)
      if(angle<-.296)w.signal(hits,t,p,undefined,rate)
    }else if(p.kind==='drawbridge'){
      w.torque(body,p,-angle*k.spring-brake(k.drag*.001)*rate)
      if(k.raise>1 && angle<.009)w.signal(hits,t,p,undefined,rate)
    }else{
      w.torque(body,p,-angle*k.spring-rate*brake(.00085))
      const incoming=this.approaching.get(p.id)??0
      if(angle<.001 && incoming<-.12)
        w.signal(hits,t,p,undefined,incoming,localPoint(p,[d*.341,p.height,0]))
      this.approaching.set(p.id,rate)
    }
  }
  private rotate(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,body=w.moving(p),v=body.angvel().y
    const platform=p.kind==='stage'
    const inertia=body.mass()*p.length**2*(platform?.125:.1)
    const turns=(this.turns.get(p.id)??0)+Math.abs(v)*w.dt/tau
    const rpm=k.speed*tau/60
    if(!platform){
      if(!this.turns.has(p.id))w.torque(body,p,rpm*inertia/w.dt)
      const brake=k.drag*.001
      w.torque(body,p,-v*brake/(1+brake*w.dt/inertia))
    }else{
      const target=Math.sign(rpm)*Math.min(Math.abs(rpm),Math.max(0,k.turns-turns)*tau*4)
      w.torque(body,p,clamp((target-v)*inertia*13,-.39,.39))
    }
    this.turns.set(p.id,turns)
    if(turns>.014)w.signal(hits,t,p,undefined,v,vec(body.translation()))
  }
  private draw(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,power=w.power.current(p)
    let opened=0
    for(const i of [0,1]){
      const body=w.moving(p,i),position=body.translation(),v=body.linvel()
      const start=w.starts.get(p.id+':'+i)!.pos
      const x=Math.cos(p.yaw)*(i?1:-1),z=-Math.sin(p.yaw)*(i?1:-1)
      const speed=v.x*x+v.z*z
      const f=(power*k.pull-speed*k.brake)/(1+k.brake*w.dt/body.mass())
      w.force(body,x*f,0,z*f)
      opened+=((position.x-start[0])*x+(position.z-start[2])*z)/fold(p)
    }
    if(opened>.126)w.signal(hits,t,p,undefined,opened*.5)
  }
  private flip(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,a=Math.max(0,w.power.current(p))
    const height=flapHeight(p)
    let released=true,changed=0
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    for(let i=0;i<cards;i++){
      const b=w.moving(p,i),r=b.rotation(),v=b.angvel()
      const speed=v.x*c-v.z*s
      const phase=2*Math.atan2(r.x*Math.cos(p.yaw*.5)-r.z*Math.sin(p.yaw*.5),
        r.w*Math.cos(p.yaw*.5)+r.y*Math.sin(p.yaw*.5))
      const angle=Math.atan2(Math.sin(phase),Math.cos(phase))
      const turn=angle<-.2?angle+tau:angle
      // An over-centre flap falls the rest of the way under gravity.
      // Its pin frees the next pawl after a real quarter turn.
      const lifted=turn>.09
      const target=released?Math.min(k.speed,Math.max(0,Math.PI-turn)*17)*clamp(a*k.ohms/5,0,1):0
      const inertia=p.mass*height*height*.301
      const drive=released && (lifted||target>0)?inertia*(target-speed)*39:
        inertia*(-turn*611-speed*38)-p.mass*g*height*.46*Math.sin(turn)
      const f=clamp(drive,-.09,.09)*w.dt
      b.applyTorqueImpulse({x:c*f,y:0,z:-s*f},true)
      if(turn>2.91)changed++
      released=turn>Math.PI*.5
    }
    if(changed===cards)w.signal(hits,t,p,undefined,changed,localPoint(p,[0,showY(p),0]))
  }
  step(t:number,hits:Hit[]){
    for(const p of this.parts){
      switch(p.kind){
        case 'lift':this.lift(p,t,hits);break
        case 'trolley':this.transit(p,t,hits);break
        case 'clapper':case 'trapdoor':case 'drawbridge':this.leaf(p,t,hits);break
        case 'stage':case 'disco':this.rotate(p,t,hits);break
        case 'curtains':this.draw(p,t,hits);break
        case 'sign':this.flip(p,t,hits);break
      }
    }
  }
}
