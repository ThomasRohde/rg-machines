import type { CircuitTrace, Hit, Part } from '../model'
import { localPoint } from './rig'
import { clamp, type PropWorld } from './world'
import { attract, field, poles } from './magnetic'
import { Network, type Branch } from './network'
import { electrical, motorGain, padStroke, sensor, traveller } from './power-layout'

const current=(b:Branch)=>Math.abs(b.current)

export class PowerWorld {
  private net:Network
  private bars:Part[]
  private steel:Part[]
  private trace:CircuitTrace=[]
  private channels=new Map<string,number[]>()
  private tick=0
  private w:PropWorld
  constructor(w:PropWorld){
    this.w=w
    const parts=w.machine.parts
    this.bars=parts.filter(p=>p.kind==='magnet')
    this.steel=parts.filter(p=>p.material==='steel' && ['marble','roller','weight','coin','bolt'].includes(p.kind))
    this.net=new Network(parts,w.dt)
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
    if(this.tick%8 && !!amp===!!row[last+1] && !!value===!!row[last+3])return
    if(row[last+1]!==amp || row[last+2]!==volt || row[last+3]!==value)
      row.push(this.tick,amp,volt,value)
  }
  private pad(e:Branch){
    const p=e.p,w=this.w,b=w.moving(p)
    const dy=w.starts.get(p.id+':0')!.pos[1]-b.translation().y
    const k=p.tune!.press*.001*9.81/padStroke
    w.force(b,0,b.mass()*9.81+k*dy-1.6*b.linvel().y*Math.sqrt(k*b.mass()),0)
    return dy>=padStroke*(e.enabled?.76:1)
  }
  private extend(e:Branch){
    const w=this.w,p=e.p,b=w.moving(p),k=p.tune!
    const start=w.starts.get(p.id+':0')!.pos,r=b.translation(),v=b.linvel()
    const c=Math.cos(p.yaw),s=-Math.sin(p.yaw)
    const stroke=(r.x-start[0])*c+(r.z-start[2])*s
    const f=current(e)*k.force-k.spring*stroke-1.35*Math.sqrt(k.spring*b.mass())*(c*v.x+s*v.z)
    w.force(b,c*f,0,s*f)
    return stroke/traveller(p)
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
    // Reed hysteresis uses the previous tick's coil current. This also
    // permits a physical self-holding circuit without an algebraic loop.
    const sources=poles(w,this.bars,lines)
    attract(w,sources,this.steel,t,hits)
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
        case 'solenoid':mark=this.extend(e)>.09 && i>.0005;break
      }
      this.record(e,level)
      if(mark)w.signal(hits,t,p,undefined,i||level,localPoint(p,p.kind==='reed'?sensor:[0,p.height*.73,0]))
    }
  }
}
