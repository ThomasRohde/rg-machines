import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import type R from '@dimforge/rapier3d-deterministic-compat'
import { clamp } from './world'
import { rotated } from './anchors'
import { workSurfaceHeight } from '../physics/surfaces'
import { sides } from './rig'
import { cable } from './cables'
import { cross,diff,dot } from './skin'
import { basketStock,wheel } from './wire-layout'

const point=({x,y,z}:R.Vector):V3=>[x,y,z]
export class WireWorld {
  private w:PropWorld
  private angle=new Map<string,number>()
  private compressed=new Set<string>()
  constructor(w:PropWorld) {this.w=w}
  /** A sharp impact on one end occurs after the velocity solve. Distribute
   * the remaining extension between free loads, never moving a joint or a
   * fixed attachment off its guide. Leave a small elastic allowance. */
  seatCable(p:Part){
    const [a,b]=p.ends!
    if(!a||!b)return
    const w=this.w,first=w.attach(a),last=w.attach(b)
    const free=(end:typeof a)=>w.starts.get(end.part+':'+end.body)?.motion==='dynamic'
    if(!free(a)&&!free(b))return
    const path=cable(p,point(first.at),point(last.at))
    const extra=path.length-p.length-.00025
    if(extra<=0)return
    const m=free(a)?1/first.body.mass():0,n=free(b)?1/last.body.mass():0
    const scale=Math.min(extra,.012)/(m+n)
    const move=(body:R.RigidBody,axis:V3,k:number)=>{
      if(!k)return
      const u=body.translation()
      body.setTranslation({x:u.x-k*axis[0],y:u.y-k*axis[1],z:u.z-k*axis[2]},true)
    }
    move(first.body,path.a,scale*m)
    move(last.body,path.b,scale*n)
  }
  /** Check the four feet against the actual workshop, then the lower
   * support point of each turned weight against the moving floor. */
  seatBasket(p:Part,weights:Part[]){
    const w=this.w,body=w.moving(p),u=body.translation(),q=body.rotation()
    const pose:[number,number,number,number]=[q.x,q.y,q.z,q.w]
    const inv:typeof pose=[-q.x,-q.y,-q.z,q.w]
    const {d,base}=basketStock(p)
    let lift=0
    for(const i of sides)for(const j of sides){
      const [x,y,z]=rotated([i*p.length*.5,-p.height*.5,j*p.width*.5],pose)
      const floor=workSurfaceHeight(w.machine.space,u.x+x,u.z+z)
      if(floor===undefined)continue
      const rise=floor-y-u.y
      if(rise>lift&&rise<base)lift=rise
    }
    if(lift>0){
      u.y+=lift
      body.setTranslation(u,false)
    }
    for(const load of weights){
      const mass=w.moving(load),a=mass.translation()
      const origin=rotated([a.x-u.x,a.y-u.y,a.z-u.z],inv)
      if(Math.abs(origin[0])>p.length*.5-d||Math.abs(origin[2])>p.width*.5-d||
        origin[1]<-.5*p.height||origin[1]>.5*(load.length+load.height+p.height))continue
      const rot=mass.rotation()
      const axis=rotated(rotated([0,1,0],[rot.x,rot.y,rot.z,rot.w]),inv)
      const radial=Math.hypot(axis[0],axis[2])
      let bottom=Infinity
      for(const {pos,size} of w.starts.get(load.id+':0')!.shapes)
        bottom=Math.min(bottom,origin[1]+axis[1]*pos[1]-.5*(Math.abs(axis[1])*size[1]+radial*size[0]))
      const rise=base-p.height*.5-bottom-.00004
      if(rise>0){
        const [x,y,z]=rotated([0,rise,0],pose)
        mass.setTranslation({x:a.x+x,y:a.y+y,z:a.z+z},true)
      }
    }
  }
  private cord(p:Part,t:number,hits:Hit[],spin?:{rate:number;angle:number}){
    const w=this.w,dt=w.dt
    const [a,b]=p.ends!
    if(!a || (!spin&&!b))return
    const first=w.attach(a),last=b?w.attach(b):undefined
    const path=cable(p,point(first.at),point(last?.at??first.at))
    const r=spin?wheel(p):0
    const paid=p.length+r*(spin?.angle??0)
    const wheelLoad=p.kind==='pulley'
    if(!wheelLoad&&path.length<=paid)return
    const inverse=(v:V3,end:typeof first|undefined,free:boolean)=>{
      if(!end||end.body.isFixed())return 0
      const {body,at}=end
      const inv=dot(v,v)/body.mass()
      if(!wheelLoad||!free)return inv
      // The eye on a tilting carrier also yields by rotation. Ignoring
      // this term can pump energy into the cable after a rim impact.
      const [x,y,z]=cross(diff(point(at),point(body.worldCom())),v)
      const m=body.effectiveWorldInvInertia()
      return inv+x*x*m.m11+y*y*m.m22+z*z*m.m33+2*(x*y*m.m12+x*z*m.m13+y*z*m.m23)
    }
    const speed=dot(path.a,point(first.velocity))+(last?dot(path.b,point(last.velocity)):0)-r*(spin?.rate??0)
    const free=(end:typeof b)=>!!end&&w.starts.get(end.part+':'+end.body)?.motion==='dynamic'
    const inertia=inverse(path.a,first,free(a))+inverse(path.b,last,free(b))+(spin?2/p.mass:0)
    if(!inertia)return
    // Unilateral velocity constraint. The small error term takes up any residual
    // stretch. Both ends see the same impulse multiplied by their own path gradient.
    const error=(path.length-paid)/dt
    const bias=wheelLoad?Math.min(1.25,error<0?error:error*.74):Math.min(1.25,error*.146)
    const j=clamp((speed+bias)*(wheelLoad?.96:.82)/inertia,0,60*dt)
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
