import type { Hit, Part } from '../model'
import type { PropWorld } from './world'
import { clamp, worldEye } from './world'
import { flange, drumRadius, isToy, reelHeight, sense, startAngle, steps, topStock, toyTilt } from './toy-layout'
import { localPoint } from './rig'
import { workshopSurfaces } from '../physics/surfaces'

const pi=Math.PI,tau=2*pi
const xyz=({x,y,z}:{x:number,y:number,z:number}):[number,number,number]=>[x,y,z]

/** The fast-spinning tip travels on a long arm from the centre of mass.
 * A velocity solve alone can leave it embedded after the angular step.
 * Project the lowest point of each circle onto the horizontal bed it
 * crossed. The physics step still supplies all friction, spin and rebound.
 * Keep the previous height so a piece below a shelf never snaps up to it. */
function topConstraint(w:PropWorld,p:Part){
  const {body,handle,rings,pivot}=topStock(p)
  const screw=p.length*.053
  const circles=[...body,...handle,...rings,[0,0,pivot],[screw,p.height*.964+screw*.41]]
  const levels=workshopSurfaces(w.machine.space).map(({pos,size})=>({
    x:pos[0],z:pos[2],y:pos[1]+size[1]/2,c:1,s:0,u:size[0]/2,v:size[2]/2,
  }))
  for(const a of w.machine.parts)if(a.kind==='support')levels.push({
    x:a.pos[0],z:a.pos[2],y:a.pos[1]+a.height,c:Math.cos(a.yaw),s:Math.sin(a.yaw),
    u:a.length/2,v:a.width/2,
  })
  const heights=new Float64Array(circles.length).fill(p.pos[1])
  return ()=>{
    const b=w.moving(p),q=b.rotation(),at=b.translation()
    // Rotation of the local spindle axis and the lowest radial direction.
    const x=2*(q.x*q.y-q.w*q.z),y=1-2*(q.x*q.x+q.z*q.z),z=2*(q.y*q.z+q.w*q.x)
    const horizontal=Math.hypot(x,z),scale=horizontal>1e-8?y/horizontal:0
    let rise=0
    for(let i=0;i<circles.length;i++){
      const [radius,h,t=0]=circles[i]
      const a=at.x+x*(h+scale*radius),c=at.z+z*(h+scale*radius)
      const low=at.y+y*h-horizontal*radius-t
      for(const bed of levels){
        if(low+rise>=bed.y || heights[i]<bed.y-.00004)continue
        const dx=a-bed.x,dz=c-bed.z
        if(Math.abs(bed.c*dx-bed.s*dz)<=bed.u && Math.abs(bed.s*dx+bed.c*dz)<=bed.v)
          rise=bed.y-low
      }
      heights[i]=low
    }
    if(rise>1e-6){
      for(let i=0;i<heights.length;i++)heights[i]+=rise
      b.setTranslation({x:at.x,y:at.y+rise,z:at.z},false)
    }
  }
}

export class ToyWorld {
  private objects:Part[]
  private rails:Part[]
  private w:PropWorld
  private train=new Map<string,number>()
  private reels=new Map<string,{paid:number,sign:number}>()
  private falls=new Map<string,Set<number>>()
  private tops:(()=>void)[]
  private first=true
  constructor(w:PropWorld){
    this.w=w
    this.objects=w.active.filter(isToy)
    this.rails=w.active.filter(p=>p.kind==='railway')
    this.tops=this.objects.filter(p=>p.kind==='top').map(p=>topConstraint(w,p))
  }
  settle(){
    for(const solve of this.tops)solve()
  }

  private torque(p:Part,i:number,amount:number){
    const j=amount*this.w.dt
    this.w.moving(p,i).applyTorqueImpulse({x:j*Math.sin(p.yaw),y:0,z:j*Math.cos(p.yaw)},true)
  }

  private run(p:Part,t:number,hits:Hit[]){
    const w=this.w,body=w.moving(p),k=p.tune!
    const q=body.rotation()
    // The local axle follows the chassis on curves and under roll.
    const axis={x:2*(q.x*q.z+q.y*q.w),y:2*(q.y*q.z-q.x*q.w),z:1-2*(q.x*q.x+q.y*q.y)}
    const torque=(i:number,u:number)=>{
      const j=u*w.dt
      w.moving(p,i).applyTorqueImpulse({x:axis.x*j,y:axis.y*j,z:axis.z*j},true)
    }
    const spin=(i:number)=>{
      const a=w.moving(p,i).angvel()
      return axis.x*a.x+axis.y*a.y+axis.z*a.z
    }
    let seated=0
    for(const i of [1,2]){
      const axle=w.moving(p,i)
      const duck=p.kind==='duck'
      const {x,y,z}=duck?worldEye(axle,[0,i===1?k.offset*.001:0,0]):axle.translation()
      for(const rail of this.rails){
        const seat=flange(rail,x,duck?y+.0035:y,z)
        if(!seat)continue
        const sn=Math.sin(seat.yaw),cs=Math.cos(seat.yaw)
        if(sn*axis.x+cs*axis.z<.92)continue
        // Rail flanges constrain only lateral slip, never forward travel.
        // Leave the guide once the axle climbs or runs beyond either end.
        const v=axle.linvel(),speed=v.x*sn+v.z*cs
        const force=clamp(-p.mass*.253*(14700*seat.offset+117*speed),-1.6,1.6)
        w.force(axle,sn*force,0,cs*force)
        seated++
        break
      }
    }
    if(p.kind==='duck')return
    const used=this.train.get(p.id)??0
    const rate=spin(0)-(spin(1)+spin(2))*.5
    const next=used+Math.max(0,rate)*w.dt/tau
    this.train.set(p.id,next)
    if(seated<2)return
    if(rate>.653 && (!w.fired.has(p.id) || Math.floor(next)>Math.floor(used)))
      w.signal(hits,t,p,undefined,Math.max(0,rate),xyz(body.translation()),true)
    const limit=k.drive*.001
    const target=Math.min(tau*k.speed/60,Math.max(0,k.wind-next)*tau*4.73)
    const moment=clamp((target-rate)*p.mass*.013,-limit,limit)
    torque(1,-moment*.5)
    torque(2,-moment*.5)
    torque(0,moment)
  }

  private reel(p:Part,t:number,hits:Hit[]){
    const w=this.w,b=w.moving(p),k=p.tune!
    const reel=this.reels.get(p.id)??{paid:0,sign:-1}
    const axle=k.axle*.001,drop=k.drop*.001
    const {rate}=w.axle(p)
    reel.paid+=reel.sign*rate*axle*w.dt
    if(reel.paid>=drop){
      reel.sign=-reel.sign
      reel.paid=drop-(reel.paid-drop)
      const spin=b.angvel(),f=Math.sqrt(1-k.loss*.01)
      b.setAngvel({x:spin.x*f,y:spin.y*f,z:spin.z*f},true)
    }
    reel.paid=Math.max(0,reel.paid)
    this.reels.set(p.id,reel)
    const {x,y,z}=b.translation(),v=b.linvel()
    const dx=p.pos[0]-x,dy=p.pos[1]+p.height-y,dz=p.pos[2]-z
    const d=Math.max(1e-6,Math.hypot(dx,dy,dz))
    const speed=-(v.x*dx+v.y*dy+v.z*dz)/d
    const stretch=d-(p.height-reelHeight(p))-reel.paid
    if(stretch>0){
      const tension=p.mass*clamp(stretch*18600+(speed-reel.sign*rate*axle)*179,0,280)
      w.force(b,tension*dx/d,tension*dy/d,tension*dz/d)
      this.torque(p,0,reel.sign*axle*tension)
    }
    if(v.y>.083 && reel.sign>0)w.signal(hits,t,p,undefined,v.y,[x,y,z])
  }

  private release(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,d=p.length
    const button=w.moving(p),slide=w.moving(p,2)
    const v=button.linvel(),x=button.translation(),start=w.starts.get(p.id+':0')!.pos
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const travel=(x.x-start[0])*c-(x.z-start[2])*s
    const push=-travel*29-(v.x*c-v.z*s)*.316
    w.force(button,push*c,0,-push*s)
    if(travel>=k.travel*.001)w.signal(hits,t,p,undefined,travel,xyz(x))
    const tripped=w.fired.has(p.id)
    const lid=w.axle(p,1)
    this.torque(p,1,((tripped?-1.814:0)-lid.angle)*.081-lid.rate*.0032)
    const open=tripped && lid.angle<-1.14
    const y=slide.translation().y-p.pos[1],speed=slide.linvel().y
    if(open && k.spring>0){
      const strength=k.spring
      const lift=(d*1.263-y)*strength-speed*.519*Math.sqrt(strength*p.mass)
      w.force(slide,0,lift,0)
    }
    const head=w.axle(p,3)
    const angle=y>d*.717 && open?k.bow*pi/180:0
    this.torque(p,3,.023*(angle-head.angle)-head.rate*.00094)
  }

  private ladder(p:Part,t:number,hits:Hit[]){
    const w=this.w,k=p.tune!,r=drumRadius(p)
    const flipped=this.falls.get(p.id)??new Set<number>()
    this.falls.set(p.id,flipped)
    let previous=0,speed=0
    for(let i=0;i<steps;i++){
      const sign=sense(i),body=w.moving(p,i)
      const tilt=w.axle(p,i)
      let phase=sign*(tilt.angle+startAngle(p,i))
      if(phase<-1)phase+=tau
      const rate=sign*tilt.rate
      // An alternating wrap over the two edge rollers takes up the slack.
      // The reaction on the preceding tile is equal and opposite in work.
      const extension=(previous-phase-.784)*r-k.slack*.001
      if(i && extension>0){
        const pull=r*clamp(extension*89+r*(speed-rate)*.22,0,1.05)
        this.torque(p,i,sign*pull)
        this.torque(p,i-1,sign*pull)
      }
      if(phase>pi*.76 && !flipped.has(i)){
        flipped.add(i)
        w.signal(hits,t,p,undefined,Math.abs(rate),xyz(body.translation()),true)
      }
      previous=phase
      speed=rate
    }
  }

  step(t:number,hits:Hit[]){
    const w=this.w
    for(const p of this.objects){
      const b=w.moving(p),pos=xyz(b.translation())
      switch(p.kind){
        case 'locomotive':this.run(p,t,hits);break
        case 'ladder':this.ladder(p,t,hits);break
        case 'yoyo':this.reel(p,t,hits);break
        case 'jackbox':this.release(p,t,hits);break
        case 'top':{
          if(!this.first || !p.tune!.speed)break
          const spin=p.tune!.speed*tau/60,lean=toyTilt(p)
          const axis=-Math.sin(lean)*spin
          b.setAngvel({x:axis*Math.cos(p.yaw),y:spin*Math.cos(lean),z:-axis*Math.sin(p.yaw)},true)
          w.signal(hits,t,p,undefined,spin,localPoint(p,[0,p.height*.56,0]))
          break
        }
        case 'penguin':case 'horse':{
          const {angle,rate}=w.axle(p)
          if(Math.abs(angle-toyTilt(p))>.125 && Math.abs(rate)>.5)
            w.signal(hits,t,p,undefined,rate,pos)
          break
        }
        case 'cradle':{
          const {angle,rate}=w.axle(p,4)
          if(angle>.028 && rate>.536)
            w.signal(hits,t,p,undefined,rate,xyz(w.moving(p,4).translation()))
          break
        }
        case 'duck':{
          if(this.rails.length)this.run(p,t,hits)
          const {angle,rate}=w.axle(p,1)
          if(p.tune!.offset && Math.abs(rate)>1.77 && Math.abs(angle)>.64)
            w.signal(hits,t,p,undefined,rate,pos)
          break
        }
      }
    }
    this.first=false
  }
}
