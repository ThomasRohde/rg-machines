import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import { clamp } from './world'
import { music } from './music'
import { barrel, clapper, fork, keys, pins, thumb } from './music-layout'
import { localPoint } from './rig'

const tau=Math.PI*2
const span=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
type Seed={speed:number,pos:number,previous:V3}

export class Orchestra {
  private w:PropWorld
  private instruments:Part[]
  private pressed=new Set<string>()
  private last=new Map<string,number>()
  private spinning=new Map<string,number>()
  private seeds=new Map<string,Seed>()
  constructor(w:PropWorld){
    this.w=w
    this.instruments=w.active.filter(p=>Object.hasOwn(music,p.kind))
  }
  private sound(p:Part,t:number,hits:Hit[],volume:number,local:V3,note?:number,by?:Part){
    const id=p.id+':'+(note??'sound')
    if(t-(this.last.get(id)??-1)<.052)return
    this.w.signal(hits,t,p,by,volume,localPoint(p,local),true)
    if(note!==undefined)hits[hits.length-1].note=note
    this.last.set(id,t)
  }
  impact(p:Part,other:Part|undefined,hit:Hit,hits:Hit[]){
    if(!other || (p.kind!=='singingbowl'&&p.kind!=='cymbal'))return
    const [x,y,z]=hit.pos.map((v,i)=>v-p.pos[i])
    if(Math.hypot(x,z)>p.length*.528)return
    const bowl=p.kind==='singingbowl'
    // A hit directly on the bell of a cymbal may have no turning moment.
    if(bowl ? y<p.height*.175 : y<p.height-p.length*.103)return
    this.sound(p,hit.t,hits,hit.impulse/other.mass,[0,p.height*(bowl?.74:1),0],undefined,other)
  }
  private button(p:Part,i:number,spring:number,ratio:number){
    const w=this.w,body=w.moving(p,i)
    const drop=w.starts.get(p.id+':'+i)!.pos[1]-body.translation().y
    const m=body.mass(),k=Math.min(spring,.53*m/w.dt**2)
    w.force(body,0,m*9.81+k*drop-2*Math.sqrt(k*m)*ratio*body.linvel().y,0)
    return drop
  }
  private barrel(p:Part,t:number,hits:Hit[]){
    const w=this.w,b=w.moving(p),k=p.tune!
    if(this.button(p,1,112,.46)>p.height*.037)this.pressed.add(p.id)
    if(k.latch && !this.pressed.has(p.id))return
    const {hub,r,lane}=barrel(p)
    const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
    const q=b.rotation(),speed=b.angvel()
    const phase=2*Math.atan2(q.x*c-q.z*s,q.w*c+q.y*s)
    const previous=this.spinning.get(p.id)??0
    const angle=previous+span(phase-previous)
    const rate=speed.x*Math.cos(p.yaw)-speed.z*Math.sin(p.yaw)
    const j=p.mass*r*r/2
    const remain=Math.max(0,k.turns*tau-angle)
    // A slipping governor limits speed. As spring torque runs out the
    // barrel slows below that limit and comes to rest under bearing drag.
    const limit=k.speed*tau/60
    const impulse=j*clamp((Math.min(remain*7,limit)-rate)*.28,-.43,.43)
    w.torque(b,p,impulse/w.dt)
    this.spinning.set(p.id,angle)
    if(!(angle>previous))return
    let loss=0
    for(const pin of pins){
      const rev=Math.floor(previous/tau-pin.turn)+1
      if(angle<(rev+pin.turn)*tau)continue
      this.sound(p,t,hits,Math.abs(rate),[hub[0]+lane(pin.key),hub[1],hub[2]+r],pin.key)
      loss+=.057
    }
    if(loss)w.torque(b,p,-rate*j*loss/w.dt)
  }
  /** Rattles respond to the relative motion of the loose pieces and
   * their shell. Gravity acts equally on both during a free fall. */
  private shake(p:Part,t:number,hits:Hit[]){
    const w=this.w,b=w.moving(p),jingle=p.kind==='tambourine'
    const v=b.linvel(),q=b.rotation(),dt=w.dt
    const pos=b.translation(),spin=b.angvel()
    const gap=(jingle?p.tune!.gap:p.tune!.grain)*.0005
    const seed=this.seeds.get(p.id)??{speed:0,pos:-gap,previous:[0,0,0]}
    const [x,y,z]=seed.previous
    const dx=x-v.x,dy=y-v.y-9.81*dt,dz=z-v.z
    const normalY=1-2*(q.x*q.x+q.z*q.z)
    const impact=jingle?dx*2*(q.x*q.y-q.w*q.z)+dy*normalY+dz*2*(q.y*q.z+q.w*q.x):
      dy*.762+dx*.574+dz*.294
    seed.speed=clamp(seed.speed+impact,-6,6)
    seed.pos+=seed.speed*dt
    seed.previous=[v.x,v.y,v.z]
    if(Math.abs(seed.pos)>=gap){
      const speed=Math.abs(seed.speed)
      if(speed>.236 && t-(this.last.get(p.id)??-1)>.046){
        w.signal(hits,t,p,undefined,speed,[pos.x,pos.y,pos.z],true)
        this.last.set(p.id,t)
      }
      seed.pos=Math.sign(seed.pos)*gap
      seed.speed*=-.39
    }
    // A spinning shell agitates the loose metal discs at the rim.
    if(jingle && Math.hypot(spin.x,spin.z)>4.5 && t-(this.last.get(p.id)??-1)>.086){
      w.signal(hits,t,p,undefined,p.length*Math.hypot(spin.x,spin.z),[pos.x,pos.y,pos.z],true)
      this.last.set(p.id,t)
    }
    this.seeds.set(p.id,seed)
  }
  step(t:number,hits:Hit[]){
    const w=this.w
    for(const p of this.instruments){
      const d=p.length,h=p.height,k=p.tune!
      switch(p.kind){
        case 'maraca':case 'tambourine':this.shake(p,t,hits);break
        case 'musicbox':this.barrel(p,t,hits);break
        case 'castanets':{
          const {angle,rate}=w.axle(p)
          const mass=p.mass*d*d*.174,r=clapper(p)
          const stiffness=Math.min(.48*mass/w.dt**2,k.spring*.001)
          w.torque(w.moving(p),p,-stiffness*angle-.46*Math.sqrt(mass*stiffness)*rate+
            p.mass*9.81*d*.382)
          if(angle>-.13)this.pressed.delete(p.id)
          if(angle<-.285&&!this.pressed.has(p.id)){
            this.sound(p,t,hits,Math.max(.15,-rate*d),[0,r*2.35,0])
            this.pressed.add(p.id)
          }
          break
        }
        case 'kalimba':
          for(let i=0;i<keys;i++){
            const l=fork(p,i),{angle,rate}=w.axle(p,i),b=w.moving(p,i)
            const arm=l*.5,stiffness=p.mass*l*l*2180
            const torque=9.81*p.mass*arm*Math.cos(angle)-angle*stiffness-rate*16.5*p.mass*l*l
            w.torque(b,p,torque)
            const id=p.id+':'+i
            if(angle<-.021)this.pressed.add(id)
            if(this.pressed.has(id)&&angle>-.018&&rate>.05){
              const [x,y,z]=thumb(p,i)
              this.sound(p,t,hits,rate*l,[x+l,y,z],i)
              this.pressed.delete(id)
            }
          }
          break
        case 'snare':{
          const drop=this.button(p,0,k.rate,.109)
          if(drop<h*.008)this.pressed.delete(p.id)
          if(drop>h*.031&&!this.pressed.has(p.id)){
            const speed=Math.abs(w.moving(p).linvel().y)
            this.sound(p,t,hits,Math.max(speed,.071),[0,h,0])
            this.pressed.add(p.id)
          }
          break
        }
        case 'cymbal':case 'gong':case 'triangle':{
          const {angle,rate}=w.axle(p)
          if(p.kind==='cymbal')w.torque(w.moving(p),p,-k.tilt*.001*angle-p.mass*d*d*.39*rate)
          const speed=rate*d
          const last=this.spinning.get(p.id)??0
          this.spinning.set(p.id,speed)
          if(Math.abs(speed-last)>.042){
            this.sound(p,t,hits,Math.abs(speed-last),[0,h-(p.kind==='cymbal'?0:d*.65),0])
          }
          break
        }
      }
    }
  }
}
