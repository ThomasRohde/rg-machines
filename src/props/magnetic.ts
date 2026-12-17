import type { Hit,Part,V3 } from '../model'
import { localPoint } from './rig'
import { worldEye, type PropWorld } from './world'
import type { Branch } from './network'
import { poleOffset, soft, type Pole } from './magnetic-field'
export { field } from './magnetic-field'

export const magneticLoad=(p:Part)=>p.material==='steel'&&['marble','roller','weight','coin','bolt'].includes(p.kind)

/** Paired poles in a softened inverse-square field, measured in model mT.
 * The rod orientation comes from the current rigid-body pose. */
export function poles(w:PropWorld,bars:Part[],lines:Branch[]){
  const sources:Pole[]=[]
  for(const p of bars){
    const body=w.moving(p)
    for(const s of [-1,1]){
      const {x,y,z}=worldEye(body,poleOffset(p,s))
      sources.push({p,point:[x,y,z],strength:s*p.tune!.field})
    }
  }
  for(const e of lines)if(e.p.kind==='coil' && Math.abs(e.current)>.001){
    const p=e.p
    for(const s of [-1,1])sources.push({p,point:localPoint(p,poleOffset(p,s)),
      strength:s*p.tune!.strength*e.current})
  }
  return sources
}

type Push={p:Part,point?:V3,force:V3}

/** Integrate only the magnetic loads at the contact cadence. A strong
 * 5 g magnet can otherwise move by most of its thickness in one kick.
 * Re-evaluate the positions each substep, keeping the previous circuit
 * reading and the switch sample on the recorded electrical clock. */
export class Attraction {
  readonly attracted=new Set<Part>()
  private loads:Push[]=[]
  private sources:Pole[]=[]
  private w:PropWorld
  private steel:Part[]
  steps=1
  constructor(w:PropWorld,steel:Part[]){this.w=w;this.steel=steel}

  sample(sources:Pole[],t:number,hits:Hit[]){
    this.sources=sources
    this.solve(t,hits)
    let acceleration=0
    for(const {p,force} of this.loads)
      acceleration=Math.max(acceleration,Math.hypot(...force)/p.mass)
    // Keep the displacement due to one force below a tenth of a millimetre.
    this.steps=Math.max(1,Math.min(32,Math.ceil(this.w.dt*Math.sqrt(acceleration/.0001))))
  }

  private solve(t:number,hits?:Hit[]){
    this.attracted.clear()
    this.loads.length=0
    if(!this.sources.length)return
    const poles=this.sources,w=this.w
    const forces=poles.map(():V3=>[0,0,0])
    // Saturation is shared by the interacting pair. Capping the resultant
    // of each pole separately can accelerate the pair's centre of mass.
    for(let i=0;i<poles.length;i++){
      const a=poles[i]
      if(a.p.kind!=='magnet'||!a.strength)continue
      for(let j=i+1;j<poles.length;j++){
        const b=poles[j]
        if(b.p===a.p||!b.strength)continue
        const x=a.point[0]-b.point[0],y=a.point[1]-b.point[1],z=a.point[2]-b.point[2]
        const d2=x*x+y*y+z*z
        if(d2>.36)continue
        const k=.00059*.00263*a.strength*b.strength/(soft+d2)**1.5
        const f=k/Math.max(1,Math.abs(k)*Math.sqrt(d2)/3.1)
        forces[i][0]+=x*f;forces[i][1]+=y*f;forces[i][2]+=z*f
        forces[j][0]-=x*f;forces[j][1]-=y*f;forces[j][2]-=z*f
      }
    }
    for(const [i,{p,point}] of poles.entries()){
      if(p.kind!=='magnet')continue
      const force=forces[i],size=Math.hypot(...force)
      if(size)this.loads.push({p,point,force})
      if(hits&&size>.036)w.signal(hits,t,p,undefined,size,point)
    }
    for(const part of this.steel){
      const p=w.moving(part).translation()
      for(const pole of poles){
        const x=pole.point[0]-p.x,y=pole.point[1]-p.y,z=pole.point[2]-p.z
        const d=Math.hypot(x,y,z)
        if(!d||d>.379||!pole.strength)continue
        const q=Math.min(2.4,pole.strength**2*.000000013/(d*d+soft)**2)
        if(q>.0001)this.attracted.add(part)
        const k=q/d
        this.loads.push({p:part,force:[x*k,y*k,z*k]})
        if(pole.p.kind==='magnet'){
          if(hits&&q>.036)w.signal(hits,t,pole.p,part,q,pole.point)
          this.loads.push({p:pole.p,point:pole.point,force:[-x*k,-y*k,-z*k]})
        }
      }
    }
  }

  pull(dt:number,sub:number){
    if(sub&&this.loads.length){
      for(const a of this.sources)if(a.p.kind==='magnet'){
        const {x,y,z}=worldEye(this.w.moving(a.p),[a.p.length*.426*Math.sign(a.strength),0,0])
        a.point=[x,y,z]
      }
      this.solve(0)
    }
    for(const {p,force:[x,y,z],point} of this.loads){
      const impulse={x:x*dt,y:y*dt,z:z*dt},body=this.w.moving(p)
      if(point)body.applyImpulseAtPoint(impulse,{x:point[0],y:point[1],z:point[2]},true)
      else body.applyImpulse(impulse,true)
    }
  }
}
