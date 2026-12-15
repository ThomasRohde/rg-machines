import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import { clamp } from './world'
import { barrelPhase,pluck,tooth } from './comb'
import { music,scale } from './music'
import { barrel, clack, clapAngle, fork, keys, pins, thumb } from './music-layout'
import { box,localPoint,rotateX } from './rig'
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
    w.force(body,0,k*drop-2*Math.sqrt(k*m)*ratio*body.linvel().y,0)
    return drop
  }
  private driveBarrel(p:Part){
    const w=this.w,b=w.moving(p),k=p.tune!
    if(this.button(p,1,112,.46)>p.height*.037)this.pressed.add(p.id)
    if(k.latch&&!this.pressed.has(p.id))return
    const {r}=barrel(p),speed=b.angvel()
    const angle=this.spinning.get(p.id)??0
    const rate=speed.x*Math.cos(p.yaw)-speed.z*Math.sin(p.yaw)
    const remain=Math.max(0,k.turns*tau-angle)
    // The slipping governor and diminishing spring torque act on the
    // actual cylinder inertia. The bow and pins are counterbalanced.
    const limit=k.speed*tau/60
    const impulse=p.mass*r*r*.5*clamp((Math.min(remain*7,limit)-rate)*.28,-.43,.43)
    w.torque(b,p,impulse/w.dt)
  }
  /** Turn the ratchet and play the pins crossed during this solver step.
   * Position the seven contact surfaces from the same phase and note
   * ages as the workshop and film. No per-tooth recording is needed. */
  finishBarrel(p:Part,t:number,hits:Hit[]){
    const w=this.w,axle=w.moving(p),k=p.tune!,a=barrel(p)
    const {hub,lane,r,drop,nose}=a
    const previous=this.spinning.get(p.id)??0
    const active=k.turns>0&&(!k.latch||this.pressed.has(p.id))
    const turn=barrelPhase(p,axle.rotation())
    const angle=active?clamp(previous+span(turn-previous),previous,k.turns*tau):0
    this.spinning.set(p.id,angle)
    const {axis:[u,,v],anchor:[x,y,z]}=w.starts.get(p.id+':0')!.hinge!
    const velocity=axle.angvel()
    const rate=active&&angle<k.turns*tau?Math.max(0,u*velocity.x+v*velocity.z):0
    const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
    const i=Math.sin(angle*.5),j=Math.cos(angle*.5)
    axle.setTranslation({x,y,z},false)
    axle.setRotation({x:c*i,y:s*j,z:-s*i,w:c*j},false)
    axle.setLinvel({x:0,y:0,z:0},false)
    axle.setAngvel({x:rate*u,y:0,z:rate*v},false)
    const stock=w.starts.get(p.id+':base')!.shapes
    if(!active)return stock
    let loss=0
    if(angle>previous)for(const pin of pins){
      const rev=Math.floor(previous/tau-pin.turn)+1
      if(angle<(rev+pin.turn)*tau)continue
      this.sound(p,t,hits,Math.abs(rate),[hub[0]+lane(pin.key),hub[1]-drop,hub[2]+nose],pin.key)
      loss+=.057
    }
    if(loss)w.torque(axle,p,-rate*p.mass*r*r*.5*loss/w.dt)
    const base=w.bodies.get(p.id+':base')!
    const surfaces=stock.slice(0,-scale.length)
    for(let n=0;n<scale.length;n++){
      const age=t-(this.last.get(p.id+':'+n)??-1)
      const blade=tooth(a,n,pluck(a,n,angle,age))
      const [x,y,z]=blade.centre,half=blade.angle/2
      const contact=base.collider(base.numColliders()-scale.length+n)
      contact.setTranslationWrtParent({x,y,z})
      contact.setRotationWrtParent({x:Math.sin(half),y:0,z:0,w:Math.cos(half)})
      surfaces.push(box('tooth',stock[surfaces.length].size,blade.centre,rotateX(blade.angle)))
    }
    return surfaces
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
  /** Listen for the rims meeting before removing stop velocity. */
  snap(p:Part,t:number,hits:Hit[]){
    const {angle,rate}=this.w.axle(p)
    if(angle>-.13)this.pressed.delete(p.id)
    if(angle> -clapAngle+.0001||this.pressed.has(p.id))return
    const {x,a,lever}=clack(p)
    this.sound(p,t,hits,Math.max(.15,-rate*lever),[x+lever+p.width*.409,a*2.31,0])
    this.pressed.add(p.id)
  }
  step(t:number,hits:Hit[]){
    const w=this.w
    for(const p of this.instruments){
      const d=p.length,k=p.tune!
      switch(p.kind){
        case 'musicbox':this.driveBarrel(p);break
        case 'kalimba':
          for(let i=0;i<keys;i++){
            const l=fork(p,i),{angle,rate}=w.axle(p,i)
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
