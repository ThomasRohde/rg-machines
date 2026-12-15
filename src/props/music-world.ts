import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import { clamp } from './world'
import { music } from './music'
import { barrel, clapper, fork, keys, pins, thumb } from './music-layout'
import { localPoint } from './rig'
import { Jingles,jingle,stations } from './percussion'
import { cushion } from './resonators'

const tau=Math.PI*2
const span=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
type Seed={v:V3,pos:V3,prev:V3,carrier:V3}

export class Orchestra {
  private w:PropWorld
  private instruments:Part[]
  private pressed=new Set<string>()
  private last=new Map<string,number>()
  private spinning=new Map<string,number>()
  private seeds=new Map<string,Seed>()
  private jingles=new Map<string,Jingles>()
  private rattles:Part[]
  constructor(w:PropWorld){
    this.w=w
    this.instruments=w.active.filter(p=>Object.hasOwn(music,p.kind))
    this.rattles=this.instruments.filter(p=>p.kind==='tambourine'||p.kind==='maraca')
  }
  private sound(p:Part,t:number,hits:Hit[],volume:number,local:V3,note?:number,by?:Part){
    const id=p.id+':'+(note??'sound')
    if(t-(this.last.get(id)??-1)<.052)return
    this.w.signal(hits,t,p,by,volume,localPoint(p,local),true)
    if(note!==undefined)hits[hits.length-1].note=note
    this.last.set(id,t)
  }
  /** Strike the playing surface once. Bearing loads, recovery under
   * spring torque and knocks to a wooden upright carry no note. */
  impact(p:Part,other:Part|undefined,hit:Hit,hits:Hit[]){
    if(!other||other===p)return
    if(p.kind==='singingbowl'&&hit.pos[1]<p.pos[1]+cushion(p))return
    const speed=hit.impulse/Math.min(other.mass,p.mass)
    if(speed<.12||hit.t-(this.last.get(p.id)??-1)<.052)return
    this.w.signal(hits,hit.t,p,other,speed,hit.pos,true)
    this.last.set(p.id,hit.t)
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
  /** Sample the same Float32 transforms that are written to the take.
   * In free fall, gravity and the acceleration of the carrier cancel. */
  rattle(t:number,hits:Hit[]){
    const w=this.w,dt=w.dt
    for(const p of this.rattles){
      const b=w.moving(p),start=w.starts.get(p.id+':0')!
      let speed=0,at:V3
      if(p.kind==='tambourine'){
        let pairs=this.jingles.get(p.id)
        if(!pairs){
          pairs=new Jingles(p)
          const [x,y,z]=start.pos.map(Math.fround),[u,v,r,s]=start.rot.map(Math.fround)
          pairs.advance({x,y,z},{x:u,y:v,z:r,w:s},dt)
          this.jingles.set(p.id,pairs)
        }
        const strike=pairs.advance(b.translation(),b.rotation(),dt)
        speed=strike.speed
        at=strike.where
        const {depth}=jingle(p),first=b.numColliders()-2*stations
        for(let i=0;i<stations;i++){
          const [x,,z]=pairs.offsets[i]
          for(let j=0;j<2;j++){
            const y=pairs.positions[2*i+j]+(j?1:-1)*depth*.12
            b.collider(first+j*stations+i).setTranslationWrtParent({x,y,z})
          }
        }
      }else{
        // Follow the centre of the gourd, including acceleration when
        // the stick is struck. Travel is measured along the grain path.
        const gourd=start.shapes.findIndex(s=>s.tag==='gourd')
        const c=b.collider(gourd).translation()
        at=[c.x,c.y,c.z]
        const radius=p.tune!.grain*.0005
        let seed=this.seeds.get(p.id)
        if(!seed){
          const a=localPoint(p,start.shapes[gourd].pos)
          a[1]+=start.pos[1]-p.pos[1]
          seed={v:[0,0,0],pos:[0,-radius,0],prev:a,carrier:[0,0,0]}
          this.seeds.set(p.id,seed)
        }
        const {v,pos,prev,carrier}=seed
        for(let j=0;j<3;j++){
          const rate=(at[j]-prev[j])/dt
          v[j]+=carrier[j]-rate-(j===1?9.81*dt:0)
          carrier[j]=rate
          prev[j]=at[j]
          pos[j]+=v[j]*dt
        }
        const r=Math.hypot(...pos)
        if(r>=radius){
          speed=(pos[0]*v[0]+pos[1]*v[1]+pos[2]*v[2])/r
          for(let j=0;j<3;j++){
            const n=pos[j]/r
            pos[j]=n*radius
            v[j]=.87*(v[j]-n*speed)-.39*n*speed
          }
        }
      }
      if(speed>.236&&t-(this.last.get(p.id)??-1)>.046){
        w.signal(hits,t,p,undefined,speed,at,true)
        this.last.set(p.id,t)
      }
    }
  }
  step(t:number,hits:Hit[]){
    const w=this.w
    for(const p of this.instruments){
      const d=p.length,k=p.tune!
      switch(p.kind){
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
        case 'cymbal':{
          const {angle,rate}=w.axle(p)
          w.torque(w.moving(p),p,-k.tilt*.001*angle-p.mass*d*d*.39*rate)
          break
        }
      }
    }
  }
}
