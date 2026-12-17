import type { Hit, Part, V3 } from '../model'
import { cards, flapHeight, scenic, showY } from './curtain-layout'
import { localPoint } from './rig'
import { clamp, type PropWorld } from './world'

const tau=2*Math.PI,g=9.81
const vec=({x,y,z}:{x:number,y:number,z:number}):V3=>[x,y,z]
export class Theatre {
  private parts:Part[]
  private approaching=new Map<string,number>()
  private turns=new Map<string,number>()
  private w:PropWorld
  constructor(w:PropWorld){this.w=w;this.parts=w.active.filter(scenic)}

  private leaf(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,body=w.moving(p),d=p.length
    const {rate,angle}=w.axle(p)
    const moment=body.mass()*d*d*.312
    const brake=(s:number)=>s/(1+s*w.dt/moment)
    w.torque(body,p,-angle*k.spring-rate*brake(.00085))
    const incoming=this.approaching.get(p.id)??0
    if(angle<.001 && incoming<-.12)
      w.signal(hits,t,p,undefined,incoming,localPoint(p,[d*.341,p.height,0]))
    this.approaching.set(p.id,rate)
  }
  private rotate(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,body=w.moving(p),v=body.angvel().y
    const inertia=body.mass()*p.length**2*.1
    const turns=(this.turns.get(p.id)??0)+Math.abs(v)*w.dt/tau
    const rpm=k.speed*tau/60
    if(!this.turns.has(p.id))w.torque(body,p,rpm*inertia/w.dt)
    const brake=k.drag*.001
    w.torque(body,p,-v*brake/(1+brake*w.dt/inertia))
    this.turns.set(p.id,turns)
    if(turns>.014)w.signal(hits,t,p,undefined,v,vec(body.translation()))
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
        case 'clapper':this.leaf(p,t,hits);break
        case 'disco':this.rotate(p,t,hits);break
        case 'sign':this.flip(p,t,hits);break
      }
    }
  }
}
