import type { CircuitTrace, Hit, Part } from '../model'
import { seatJoint } from './stops'
import { localPoint } from './rig'
import { clamp, type PropWorld } from './world'
import { Attraction, field, magneticLoad, poles } from './magnetic'
import { Network, type Branch } from './network'
import { electrical, motorGain, padStroke, sensor, traveller } from './power-layout'

const current=(b:Branch)=>Math.abs(b.current)

export class PowerWorld {
  private net:Network
  private bars:Part[]
  readonly attraction:Attraction
  private arms:Branch[]
  steps=1
  private trace:CircuitTrace=[]
  private channels=new Map<string,number[]>()
  private tick=0
  private w:PropWorld
  constructor(w:PropWorld){
    this.w=w
    const parts=w.machine.parts
    this.bars=parts.filter(p=>p.kind==='magnet')
    this.attraction=new Attraction(w,parts.filter(magneticLoad))
    this.net=new Network(parts,w.dt)
    this.arms=this.net.lines.filter(e=>e.p.kind==='solenoid')
    for(const p of parts.filter(electrical)){
      const rows=[0,0,0,p.kind==='battery' && p.tune!.energy>0?10000:0]
      this.channels.set(p.id,rows)
      this.trace.push({id:p.id,rows})
    }
  }
  current(p:Part){return this.net.lines.find(b=>b.p===p)?.current??0}
  finish(){return this.trace.length?this.trace:undefined}
  private record(e:Branch,amount:number){
    const row=this.channels.get(e.p.id)!
    const last=row.length-4
    // JSON has no signed zero. Canonicalise readings as we record them.
    const amp=Math.round(e.current*1000)||0,volt=Math.round(e.volts*1000)||0
    const value=Math.round(10000*clamp(amount,0,1))
    // Preserve edges even for a closure shorter than one display frame.
    const reversal=e.p.kind==='coil'&&Math.sign(amp)!==Math.sign(row[last+1])
    if(this.tick%8 && !reversal && !!amp===!!row[last+1] && !!value===!!row[last+3])return
    if(row[last+1]!==amp || row[last+2]!==volt || row[last+3]!==value)
      row.push(this.tick,amp,volt,value)
  }
  private pad(e:Branch){
    const p=e.p,w=this.w,b=w.moving(p)
    const dy=w.starts.get(p.id+':0')!.pos[1]-b.translation().y
    return dy>=padStroke*(e.enabled?.76:1)
  }
  // Divide the drive impulse while the plunger is free to move.
  // At 12 V a light armature can otherwise skip the entire guide or
  // a marble in front of it in a single tick. Solve spring and field
  // together. A joint spring acting after a separate limit impulse
  // could retract a fully powered armature by 5 mm per tick.
  private stroke(p:Part){
    const start=this.w.starts.get(p.id+':0')!.pos,r=this.w.moving(p).translation()
    return (r.x-start[0])*Math.cos(p.yaw)-(r.z-start[2])*Math.sin(p.yaw)
  }
  private setPull(e:Branch){
    const p=e.p,k=p.tune!,force=k.force*current(e)
    const at=this.stroke(p),stop=traveller(p)
    const load=force-k.spring*at
    const seated=at>=stop-1e-6&&load>=0||at<=1e-6&&load<=0
    const rate=seated?0:Math.sqrt(Math.abs(load)/(.00035*p.mass))
    this.steps=Math.max(this.steps,Math.min(96,Math.ceil(this.w.dt*rate)))
  }
  pull(dt:number){
    for(const e of this.arms){
      const p=e.p,k=p.tune!.spring,body=this.w.moving(p)
      const c=Math.cos(p.yaw),s=-Math.sin(p.yaw),v=body.linvel()
      const drag=1.35*Math.sqrt(k*p.mass)+k*dt
      const net=p.tune!.force*current(e)-k*this.stroke(p)-drag*(c*v.x+s*v.z)
      const j=dt*net/(1+dt*drag/p.mass)
      if(j)body.applyImpulse({x:j*c,y:0,z:j*s},true)
    }
  }
  seat(contacts?:()=>void){
    if(!this.arms.length)return
    for(const e of this.arms)seatJoint(this.w,e.p)
    contacts?.()
  }
  // An edge and its position belong to the same recorded tick. The
  // leading face may travel another 20 mm within one solver interval.
  signals(t:number,hits:Hit[]){
    for(const e of this.arms){
      const p=e.p
      const stroke=this.stroke(p)
      if(current(e)>.0005&&stroke>.09*traveller(p)&&!this.w.fired.has(p.id))
        this.w.signal(hits,t,p,undefined,current(e),localPoint(p,[stroke+.467*p.length,.036,-.012]))
    }
  }
  private turn(e:Branch){
    const w=this.w,p=e.p,k=p.tune!,rate=w.axle(p).rate
    const damping=k.brake*.001,inertia=p.mass*p.length**2*.105
    const moment=(e.current*motorGain(p)-rate*damping)/(1+w.dt*damping/inertia)
    w.torque(w.moving(p),p,moment)
    return Math.abs(rate)
  }
  step(t:number,hits:Hit[]){
    const w=this.w,lines=this.net.lines
    if(!this.bars.length && !lines.length)return
    this.tick++
    this.steps=1
    // Reed hysteresis uses the previous tick's coil current. This also
    // permits a physical self-holding circuit without an algebraic loop.
    const sources=poles(w,this.bars,lines)
    this.attraction.sample(sources,t,hits)
    for(const e of lines){
      const p=e.p
      if(p.kind==='motor')e.emf=motorGain(p)*w.axle(p).rate
      if(p.kind==='pad')e.enabled=this.pad(e)
      if(p.kind==='reed'){
        const flux=Math.hypot(...field(sources,localPoint(p,sensor)))
        e.enabled=flux>=p.tune!.threshold*(e.enabled?.72:1)
      }
    }
    this.net.step(w.dt)
    for(const e of lines){
      const p=e.p,k=p.tune!,i=current(e)
      let level=i>.0005?1:0,mark=i>.0005
      switch(p.kind){
        case 'pad':case 'reed':
          level=e.enabled?1:0;mark=e.enabled;break
        case 'sign':case 'curtains':case 'lead':mark=false;break
        case 'spotlight':
          level=clamp(i*i*k.ohms/1.125,0,1)*k.output*.01
          mark=level>.005;break
        case 'lamp':
          level=clamp(i*i*k.ohms/1.125,0,1)
          mark=level>.005;break
        case 'buzzer':
          level=clamp((Math.abs(e.volts)-1.12)/4,0,1)
          mark=level>0;break
        case 'battery':level=k.energy?e.energy/k.energy:0;mark=e.current<-.0005;break
        case 'motor':mark=this.turn(e)>.21 && i>.0005;break
        case 'solenoid':this.setPull(e);mark=false;break
      }
      this.record(e,level)
      if(mark){
        const y=p.kind==='spotlight'?p.height:p.height*.73
        w.signal(hits,t,p,undefined,i||level,localPoint(p,p.kind==='reed'?sensor:[0,y,0]))
      }
    }
  }
}
