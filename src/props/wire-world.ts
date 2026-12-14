import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import type R from '@dimforge/rapier3d-deterministic-compat'
import { clamp } from './world'
import { cable } from './cables'
import { dot } from './skin'
import { wheel } from './wire-layout'

const point=({x,y,z}:R.Vector):V3=>[x,y,z]
export class WireWorld {
  private w:PropWorld
  private angle=new Map<string,number>()
  private compressed=new Set<string>()
  constructor(w:PropWorld) {this.w=w}
  private cord(p:Part,t:number,hits:Hit[],spin?:{rate:number;angle:number}){
    const w=this.w,dt=w.dt
    const [a,b]=p.ends!
    if(!a || (!spin&&!b))return
    const first=w.attach(a),last=b?w.attach(b):undefined
    const path=cable(p,point(first.at),point(last?.at??first.at))
    const r=spin?wheel(p):0
    const paid=p.length+r*(spin?.angle??0)
    if(path.length<=paid)return
    const inverse=(v:V3,body?:R.RigidBody)=>!body||body.isFixed()?0:dot(v,v)/body.mass()
    const speed=dot(path.a,point(first.velocity))+(last?dot(path.b,point(last.velocity)):0)-r*(spin?.rate??0)
    const inertia=inverse(path.a,first.body)+inverse(path.b,last?.body)+(spin?2/p.mass:0)
    if(!inertia)return
    // Unilateral velocity constraint. The small error term takes up any residual
    // stretch. Both ends see the same impulse multiplied by their own path gradient.
    const j=clamp((speed+Math.min(1.25,(path.length-paid)*.146/dt))*.82/inertia,0,60*dt)
    if(!j)return
    const apply=(e:typeof first,v:V3)=>{
      if(!e.body.isFixed())e.body.applyImpulseAtPoint({x:-v[0]*j,y:-v[1]*j,z:-v[2]*j},e.at,true)
    }
    apply(first,path.a)
    if(last)apply(last,path.b)
    if(spin)w.torque(w.moving(p),p,r*j/dt)
    else if(j/dt>.027)w.signal(hits,t,p,w.byId.get(a.part),j/dt,point(first.at))
  }
  step(p:Part,t:number,hits:Hit[]){
    const w=this.w,m=p.mass,k=p.tune!,h=p.height,l=p.length
    if(p.kind==='cord'||p.kind==='tackle'||p.kind==='pulley'){this.cord(p,t,hits);return}
    const body=w.moving(p),q=body.translation(),at=point(q),vel=body.linvel()
    const start=w.starts.get(p.id+':0')!.pos
    const dy=q.y-start[1]
    switch(p.kind){
      case 'drum':{
        const {angle,rate}=w.axle(p)
        const last=this.angle.get(p.id)??0
        const spun=last+Math.atan2(Math.sin(angle-last),Math.cos(angle-last))
        this.angle.set(p.id,spun)
        const r=wheel(p)
        const desired=Math.max(-k.wind*2*Math.PI,-l/r+.15)
        const torque=(desired-spun)*k.spring-rate*.71*r*Math.sqrt(m*k.spring)
        w.torque(body,p,clamp(torque,-1,1))
        this.cord(p,t,hits,{rate,angle:spun})
        if(Math.abs(spun)>.27)w.signal(hits,t,p,undefined,Math.abs(rate),at)
        break
      }
      case 'basket':if(dy<-h*.45)w.signal(hits,t,p,undefined,vel.y,at);break
      case 'measure':{
        const x=Math.cos(p.yaw),z=-Math.sin(p.yaw)
        const travel=(q.x-start[0])*x+(q.z-start[2])*z
        const force=-k.pull-(vel.x*x+vel.z*z)*Math.sqrt(m*k.pull/l)*.53
        w.force(body,force*x,0,force*z)
        if(travel<=-l*.963)w.signal(hits,t,p,undefined,Math.hypot(vel.x,vel.z),at)
        break
      }
      case 'doorstop':{
        const {angle,rate}=w.axle(p)
        const spring=k.spring
        w.torque(body,p,-spring*angle-rate*h*.079*Math.sqrt(spring*m))
        if(Math.abs(angle)>.091) w.signal(hits,t,p,undefined,Math.abs(rate),at)
        break
      }
      case 'spring':case 'trampoline':case 'springscale':{
        const cap=p.kind==='spring',mat=p.kind==='trampoline'
        const rest=cap?k.preload*h*.01:0
        const rate=Math.min(k.rate,.42*m/(w.dt**2))
        const force=m*9.81+(rest-dy)*rate-vel.y*(mat?.057:cap?.14:.64)*Math.sqrt(rate*m)
        w.force(body,0,force,0)
        if(mat && dy<-.015*h)this.compressed.add(p.id)
        if(mat?this.compressed.has(p.id)&&vel.y>.04:cap?dy>.04*h:dy<-.014*h)
          w.signal(hits,t,p,undefined,mat?vel.y:rate*Math.abs(dy),at)
      }
    }
  }
}
