import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'

const tau=2*Math.PI
const vec=({x,y,z}:{x:number,y:number,z:number}):V3=>[x,y,z]
export class Theatre {
  private parts:Part[]
  private turns=new Map<string,number>()
  private w:PropWorld
  constructor(w:PropWorld){this.w=w;this.parts=w.active.filter(p=>p.kind==='disco')}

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
  step(t:number,hits:Hit[]){
    for(const p of this.parts)this.rotate(p,t,hits)
  }
}
