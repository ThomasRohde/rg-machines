import type { Eyelet, Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import type R from '@dimforge/rapier3d-deterministic-compat'
import { clamp } from './world'
import { rotated } from './anchors'
import { workSurfaceHeight } from '../physics/surfaces'
import { localPoint,sides } from './rig'
import { crossing } from './curtain-layout'
import { pinAngle } from './stops'
import { millInertia } from './water-layout'
import { cable,drumRoute,routedEye,tackleRoute,towIndex } from './cables'
import { add,cross,diff,dot,times } from './skin'
import { basketStock,blockShank,cordRadius,drumInertia,drumStops,looseCable,stopStock,tapeLink,wheel } from './wire-layout'

const point=({x,y,z}:R.Vector):V3=>[x,y,z]
export class WireWorld {
  private w:PropWorld
  private angle=new Map<string,number>()
  private compressed=new Set<string>()
  constructor(w:PropWorld) {this.w=w}
  private cordAxes(p:Part):[V3?,V3?]{
    const tie=routedEye(p,this.w.machine.parts)
    if(!tie)return []
    const up=(i:number)=>{
      const e=p.ends![i]!
      const q=this.w.bodies.get(e.part+':'+e.body)!.rotation()
      return rotated([0,1,0],[q.x,q.y,q.z,q.w])
    }
    return [up(tie.index),up(1-tie.index)]
  }
  /** A sharp impact on one end occurs after the velocity solve. Distribute
   * the remaining extension between free loads, never moving a joint or a
   * fixed attachment off its guide. Leave a small elastic allowance. */
  seatCable(p:Part,contacts?:(p:Part)=>boolean,pass=0){
    const [a,b]=p.ends!
    if(!a||!b)return
    const w=this.w,first=w.attach(a),last=w.attach(b)
    const free=(end:typeof a)=>w.starts.get(end.part+':'+end.body)?.motion==='dynamic'
    if(!free(a)&&!free(b))return
    const path=cable(p,point(first.at),point(last.at),0,w.machine.parts,...this.cordAxes(p))
    const extra=path.length-p.length-.00025
    // Take up a short line under tension, without teleporting an initially
    // submerged float or its load through the lip of the tank.
    if(extra<=0||path.run&&extra>.008)return
    const m=free(a)?1/first.body.mass():0,n=free(b)?1/last.body.mass():0
    const mobility=p.kind==='tackle'?m*dot(path.a,path.a)+n*dot(path.b,path.b):m+n
    if(mobility<=1e-8)return
    const scale=Math.min(extra,.012)/mobility
    const move=(body:R.RigidBody,axis:V3,k:number)=>{
      if(!k)return
      const u=body.translation()
      body.setTranslation({x:u.x-k*axis[0],y:u.y-k*axis[1],z:u.z-k*axis[2]},true)
    }
    move(first.body,path.a,scale*m)
    move(last.body,path.b,scale*n)
    // A thick cord can change tangents as the button rolls under
    // the platter. Reseat just its load and measure the new route
    // before applying a second pull. Stop if the line cannot move.
    if(pass<4&&contacts&&extra>1e-6&&path.run&&routedEye(p,w.machine.parts)?.owner.kind==='stage'){
      contacts(p)
      this.seatCable(p,contacts,pass+1)
    }
  }
  /** A slack external line can catch two moving cars after the step's
   * impulse solve. Shorten it along the available slide axes, sharing
   * the correction by inverse mass. A car already against the stop
   * cannot take up any more of that leg. */
  seatRigging(p:Part,bottomed=false,pass=0){
    const w=this.w,[a,b]=p.ends!,drum=p.kind==='drum'
    if(!a||!drum&&!b)return false
    const spin=drum?this.angle.get(p.id)??0:0
    const first=w.attach(a),last=b&&w.attach(b)
    const path=cable(p,point(first.at),point(last?.at??first.at),spin,w.machine.parts,...this.cordAxes(p))
    const extra=path.length-p.length-spin*wheel(p)-.00025
    if(extra<=0)return false
    const leg=(eye:Eyelet,body:R.RigidBody,gradient:V3)=>{
      const start=w.starts.get(eye.part+':'+eye.body)!
      const host=w.byId.get(eye.part)!
      if(start.hinge&&(crossing(host)||host.kind==='clapper')){
        const {axis,anchor,limits}=start.hinge
        const {angle,rate}=w.axle(host)
        const q=dot(cross(axis,diff(point(w.attach(eye).at),anchor)),gradient)
        const room=q<0?limits![1]-angle:angle-limits![0]
        if(Math.abs(q)<.0001||room<=0)return
        const weight=q*body.effectiveWorldInvInertia().m33
        return {mobility:q*weight,take:(k:number)=>{
          const turn=Math.min(Math.abs(k*weight),room,.012/host.length)*Math.sign(q)
          pinAngle(w,host,angle-turn,bottomed&&rate*q>0?0:rate)
        }}
      }
      if(!start.guide)return
      const scale=host.kind==='springscale'||host.kind==='measure'
      if(!scale&&host.kind!=='lift'&&host.kind!=='trolley'&&host.kind!=='curtains')return
      const axis=rotated(start.guide.axis,start.rot)
      const u=point(body.translation()),q=dot(axis,gradient)
      const pos=dot(axis,diff(u,start.pos)),[lo,hi]=start.guide.limits
      const room=q<0?hi-pos:pos-lo
      if(Math.abs(q)<.001)return
      if(room<2e-7){
        if(scale)bottomed=true
        return
      }
      if(scale)return
      const weight=q/body.mass(),mobility=q*weight
      return {mobility,take:(k:number)=>{
        const d=Math.min(Math.abs(k*weight),room,.012)*Math.sign(q)
        const [x,y,z]=add(u,axis,-d)
        body.setTranslation({x,y,z},true)
        // The dial or tape hook has reached its mechanical stop.
        // Transfer its reaction to the carriage, retaining rebound.
        if(bottomed&&dot(point(body.linvel()),axis)*q>0)body.setLinvel({x:0,y:0,z:0},true)
      }}
    }
    const l=leg(a,first.body,path.a),r=b&&last&&leg(b,last.body,path.b)
    const mobility=(l?.mobility??0)+(r?.mobility??0)
    if(!mobility)return false
    const k=extra/mobility
    l?.take(k)
    r?.take(k)
    // Refine after a large change of angle at a hard stop, without
    // trying to satisfy an arbitrarily short line in a single tick.
    if(bottomed&&pass<2&&extra>1e-6)this.seatRigging(p,bottomed,pass+1)
    return true
  }
  /** Keep the coil on the barrel, without aliasing a rotation between
   * preview samples. Only stop outward velocity at a travel stop. */
  seatDrum(p:Part){
    const w=this.w,body=w.moving(p),last=this.angle.get(p.id)??0
    const {angle,rate}=w.axle(p)
    const [lo,hi]=drumStops(p)
    const current=last+Math.atan2(Math.sin(angle-last),Math.cos(angle-last))
    const spin=clamp(current,lo,hi)
    const speed=(current>=hi&&rate>0||current<=lo&&rate<0)?0:rate
    const s=Math.sin(p.yaw*.5),c=Math.cos(p.yaw*.5),u=Math.sin(spin*.5),v=Math.cos(spin*.5)
    body.setRotation({x:s*u,y:s*v,z:c*u,w:c*v},false)
    body.setAngvel({x:Math.sin(p.yaw)*speed,y:0,z:Math.cos(p.yaw)*speed},false)
    const [x,y,z]=w.starts.get(p.id+':0')!.pos
    body.setTranslation({x,y,z},false)
    body.setLinvel({x:0,y:0,z:0},false)
    this.angle.set(p.id,spin)
    const end=p.ends![0]
    if(!end||w.starts.get(end.part+':'+end.body)?.motion!=='dynamic')return
    const first=w.attach(end),eye=point(first.at)
    const path=cable(p,eye,eye,spin)
    const extra=path.length-p.length-wheel(p)*spin-.00025
    if(extra<=0)return
    const a=first.body.translation(),d=Math.min(.012,extra)
    first.body.setTranslation({x:a.x-path.a[0]*d,y:a.y-path.a[1]*d,z:a.z-path.a[2]*d},true)
  }
  /** A marble rolling off a sheave can strike the taut return before
   * leaving the block. Resolve the closest point of the running line,
   * without treating an unloaded, hanging bight as a rigid rod. */
  seatLine(p:Part,marbles:Part[]){
    const w=this.w,ends=p.ends!,origin=p.pos
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const at=(i:number):V3=>{
      const end=ends[i]
      if(!end)return looseCable(p,i)
      const [x,y,z]=diff(point(w.attach(end).at),origin)
      return [c*x-s*z,y,s*x+c*z]
    }
    const r=cordRadius(p)
    const spans:[V3,V3][]=[]
    const wheels=[localPoint(p,[0,p.height,0])]
    if(p.kind==='drum'){
      const spin=this.angle.get(p.id)??0
      const a=ends[0]?at(0):looseCable(p,0,spin)
      const route=drumRoute(p,a,spin)
      if(route.length>=p.length+spin*wheel(p)-.00025)spans.push([route.start,a])
    }else{
      const load=ends[1]?w.byId.get(ends[1].part):undefined
      const a=at(0),route=tackleRoute(p,a,at(1),blockShank(p,load))
      wheels.push(localPoint(p,route.lower))
      if(route.length>=p.length-.00025)spans.push([route.left.exit,a],[route.from,route.to],[route.last,route.peg])
    }
    const runs=spans.map(([u,v])=>{
      const start=localPoint(p,u),axis=diff(localPoint(p,v),start)
      return [start,axis,dot(axis,axis)] as const
    })
    for(const m of marbles){
      if(ends.some(e=>e?.part===m.id))continue
      const body=w.moving(m)
      let pos=point(body.translation())
      // If the ball is wedged between the line and rim, projecting
      // either contact alone can push it back into the other surface.
      for(let j=0;j<5;j++){
        let moved=false
        for(const [start,axis,d] of runs){
          if(!d)continue
          const q=diff(pos,start)
          const offset=diff(q,times(axis,clamp(dot(q,axis)/d,0,1)))
          const gap=Math.hypot(...offset),limit=m.length*.5+r
          if(gap>=limit||gap<1e-8)continue
          const normal=times(offset,1/gap)
          pos=add(pos,normal,limit-gap)
          moved=true
          const speed=dot(point(body.linvel()),normal)
          if(speed<0){
            const [x,y,z]=times(normal,-speed*body.mass()*1.04)
            body.applyImpulse({x,y,z},true)
          }
        }
        for(const centre of wheels){
          const [u,v,w]=diff(pos,centre),x=c*u-s*w,z=s*u+c*w
          const reach=Math.hypot(x,v)
          if(reach>p.width*.5+m.length*.5||reach<1e-9)continue
          const bore=p.kind==='drum'?.232*p.width:1.32*r
          const end=(p.kind==='drum'?.313:.129)*p.width
          const dz=Math.abs(z)-clamp(Math.abs(z),bore,end)
          const dr=Math.max(0,reach-p.width*.5)
          const gap=Math.hypot(dr,dz),over=m.length*.5-.00004-gap
          if(over<=0||gap<1e-8)continue
          const dx=dr*x/reach,dy=dr*v/reach,axial=z<0?-dz:dz
          pos=add(pos,[c*dx+s*axial,dy,c*axial-s*dx],over/gap)
          moved=true
        }
        if(!moved)break
        body.setTranslation({x:pos[0],y:pos[1],z:pos[2]},true)
      }
    }
  }
  /** Lowest point of the turned cylinders, including a tilted load. */
  private bottom(load:Part,axis:V3){
    const radial=Math.hypot(axis[0],axis[2])
    let bottom=Infinity
    for(const {pos,size} of this.w.starts.get(load.id+':0')!.shapes)
      bottom=Math.min(bottom,axis[1]*pos[1]-.5*(Math.abs(axis[1])*size[1]+radial*size[0]))
    return bottom
  }
  seatPlate(p:Part,weights:Part[]){
    const cam=p.kind==='cam',car=p.kind==='lift'||p.kind==='trolley'
    const u=this.w.moving(p,cam?1:0).translation()
    const top=u.y+(car?this.w.starts.get(p.id+':0')!.shapes[0].size[1]*.5:
      p.kind==='pad'?.006:cam?.8735*p.length:p.kind==='spring'?.049*p.height:.013*p.length)
    for(const load of weights){
      const body=this.w.moving(load),a=body.translation()
      const d=Math.hypot(a.x-u.x,a.z-u.z)
      const reach=.5*Math.hypot(load.height,load.length)
      if(a.y<=top||a.y>top+reach)continue
      if(car||cam||p.kind==='pad'){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        const x=(a.x-u.x)*c-(a.z-u.z)*s,z=(a.x-u.x)*s+(a.z-u.z)*c
        if(car){
          if(Math.abs(x)>(p.kind==='lift'?p.length*.5:p.width*.615)||Math.abs(z)>p.width*.5)continue
        }else if(Math.abs(x)>(cam?.302:.4495)*p.length||Math.abs(z)>(cam?.26*p.length:.029))continue
      }else if(d+reach>p.length*.5)continue
      const {x,y,z,w}=body.rotation()
      const rise=top-a.y-this.bottom(load,rotated([0,1,0],[x,y,z,w]))-.00004
      if(rise>0)body.setTranslation({x:a.x,y:a.y+rise,z:a.z},true)
    }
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
      const bottom=origin[1]+this.bottom(load,axis)
      const rise=base-p.height*.5-bottom-.00004
      if(rise>0){
        const [x,y,z]=rotated([0,rise,0],pose)
        mass.setTranslation({x:a.x+x,y:a.y+y,z:a.z+z},true)
      }
    }
  }
  private cord(p:Part,t:number,hits:Hit[],dt:number|undefined,spin?:{rate:number;angle:number}){
    const w=this.w,guide=dt!==undefined
    dt??=w.dt
    const [a,b]=p.ends!
    if(!a || (!spin&&!b))return
    const first=w.attach(a),last=b?w.attach(b):undefined
    const path=cable(p,point(first.at),point(last?.at??first.at),spin?.angle,w.machine.parts,...this.cordAxes(p))
    const r=spin?wheel(p):0
    const paid=p.length+r*(spin?.angle??0)
    const wheelLoad=guide||!!path.run||p.kind!=='cord'||tapeLink(p,w.byId)||towIndex(p,w.machine.parts)>=0
    if(!wheelLoad&&path.length<=paid)return
    const inverse=(v:V3,end:typeof first|undefined,free:boolean)=>{
      if(!end||end.body.isFixed())return 0
      const {body,at}=end
      const eye=end===first?a:b,host=eye&&w.byId.get(eye.part)
      if(host&&eye?.body==='0'&&(crossing(host)||host.kind==='clapper'||host.kind==='stage'||path.run&&host.kind==='waterwheel')){
        const {axis,anchor}=w.starts.get(host.id+':0')!.hinge!
        const arm=cross(axis,diff(point(at),anchor))
        const r=dot(v,arm)
        if(host.kind==='stage')return r*r*body.effectiveWorldInvInertia().m22
        return crossing(host)||host.kind==='clapper'?r*r*body.effectiveWorldInvInertia().m33:r*r/millInertia(host)
      }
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
    // A sliding tab pulling another guide can only accelerate each
    // carriage along its axis. Using the full inverse masses here adds
    // stretch and changes the reading of a diagonally suspended scale.
    if(guide){
      const along=(end:typeof a,gradient:V3)=>{
        const start=w.starts.get(end.part+':'+end.body)!
        if(!start.guide)return gradient
        const axis=rotated(start.guide.axis,start.rot)
        return times(axis,dot(axis,gradient))
      }
      path.a=along(a,path.a)
      if(b)path.b=along(b,path.b)
    }else if(p.kind==='cord'&&wheelLoad&&b&&!free(a)&&!free(b)){
      const u=w.starts.get(a.part+':'+a.body)!,v=w.starts.get(b.part+':'+b.body)!
      if(u.guide&&v.guide){
        const x=rotated(u.guide.axis,u.rot),y=rotated(v.guide.axis,v.rot)
        path.a=times(x,dot(path.a,x))
        path.b=times(y,dot(path.b,y))
      }
    }
    const inertia=inverse(path.a,first,free(a))+inverse(path.b,last,free(b))+(spin?r*r/drumInertia(p):0)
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
    if(spin)w.torque(w.moving(p),p,r*j/w.dt)
    else if(j/dt>.027)w.signal(hits,t,p,w.byId.get(a.part),j/dt,point(first.at))
  }
  step(p:Part,t:number,hits:Hit[],dt?:number){
    const w=this.w,m=p.mass,k=p.tune!,h=p.height,l=p.length
    if(p.kind==='cord'||p.kind==='tackle'||p.kind==='pulley'){this.cord(p,t,hits,dt);return}
    const body=w.moving(p),q=body.translation(),at=point(q),vel=body.linvel()
    const start=w.starts.get(p.id+':0')!.pos
    const dy=q.y-start[1]
    switch(p.kind){
      case 'drum':{
        const spun=this.angle.get(p.id)??0
        const {rate}=w.axle(p),r=wheel(p),inertia=drumInertia(p)
        const desired=Math.max(-k.wind*2*Math.PI,drumStops(p)[0])
        const torque=(desired-spun)*k.spring-rate*.71*r*Math.sqrt(m*k.spring)
        // The small winding governor limits line speed and slows down
        // progressively near the stop instead of throwing the load.
        const limit=Math.min(105,1.42/r)
        const wind=Math.min(limit,Math.sqrt(Math.max(0,spun-desired)*12/r))
        const next=clamp(rate+clamp(torque,-1,1)*(dt??w.dt)/inertia,-wind,limit)
        w.torque(body,p,(next-rate)*inertia/w.dt)
        this.cord(p,t,hits,dt,{rate:w.axle(p).rate,angle:spun})
        if(Math.abs(spun)>.27)w.signal(hits,t,p,undefined,Math.abs(rate),at)
        break
      }
      case 'basket':if(dy<-h*.45)w.signal(hits,t,p,undefined,vel.y,at);break
      case 'measure':{
        const x=Math.cos(p.yaw),z=-Math.sin(p.yaw)
        const travel=(q.x-start[0])*x+(q.z-start[2])*z
        const speed=vel.x*x+vel.z*z
        const drive=-k.pull-speed*Math.sqrt(m*k.pull/l)*.53
        // At the lightest setting the ungoverned hook can skip an
        // entire obstruction in one frame. Brake just before the mouth.
        const limit=Math.min(2.4,Math.sqrt(Math.max(0,l+travel)*94)+.16)
        const force=Math.max(drive,(-limit-speed)*m/w.dt)
        w.force(body,force*x,0,force*z)
        if(travel<=-l*.963)w.signal(hits,t,p,undefined,Math.hypot(vel.x,vel.z),at)
        break
      }
      case 'doorstop':{
        const {angle,rate}=w.axle(p)
        // Resolve even a short, light peg without reversing through a
        // full cycle between preview samples.
        const {arm}=stopStock(p)
        const spring=Math.min(k.spring,.34*m*arm*arm/(w.dt*w.dt))
        w.torque(body,p,-spring*angle-rate*h*.079*Math.sqrt(spring*m))
        if(Math.abs(angle)>.091) w.signal(hits,t,p,undefined,Math.abs(rate),at)
        break
      }
      case 'spring':case 'trampoline':case 'springscale':{
        const cap=p.kind==='spring',mat=p.kind==='trampoline'
        const rest=cap?k.preload*h*.01:0
        const rate=Math.min(k.rate,.42*m/(w.dt**2))
        const force=(rest-dy)*rate-vel.y*(mat?.057:cap?.14:.64)*Math.sqrt(rate*m)
        w.force(body,0,force,0)
        if(mat && dy<-.015*h)this.compressed.add(p.id)
        if(mat?this.compressed.has(p.id)&&vel.y>.04:cap?dy>.04*h:dy<-.014*h)
          w.signal(hits,t,p,undefined,mat?vel.y:rate*Math.abs(dy),at)
      }
    }
  }
}
