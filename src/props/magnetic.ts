import type { Hit,Part,V3 } from '../model'
import { localPoint } from './rig'
import { worldEye, type PropWorld } from './world'
import type { Branch } from './network'

type Pole={p:Part,point:V3,strength:number}
const soft=.013**2

/** Paired poles in a softened inverse-square field, measured in model mT.
 * The rod orientation comes from the current rigid-body pose. */
export function poles(w:PropWorld,bars:Part[],lines:Branch[]){
  const sources:Pole[]=[]
  for(const p of bars){
    const body=w.moving(p)
    for(const s of [-1,1]){
      const {x,y,z}=worldEye(body,[p.length*.426*s,0,0])
      sources.push({p,point:[x,y,z],strength:s*p.tune!.field})
    }
  }
  for(const e of lines)if(e.p.kind==='coil' && Math.abs(e.current)>.001){
    const p=e.p
    for(const s of [-1,1])sources.push({p,point:localPoint(p,[p.length*.429*s,.037,-.011]),
      strength:s*p.tune!.strength*e.current})
  }
  return sources
}

export function field(poles:Pole[],point:V3,exclude?:Part){
  const v:V3=[0,0,0]
  for(const pole of poles){
    if(pole.p===exclude)continue
    const a=point[0]-pole.point[0],b=point[1]-pole.point[1],c=point[2]-pole.point[2]
    const d2=a*a+b*b+c*c
    if(d2>.36)continue
    const k=pole.strength*.00059/(soft+d2)**1.5
    v[0]+=k*a;v[1]+=k*b;v[2]+=k*c
  }
  return v
}

export function attract(w:PropWorld,poles:Pole[],steel:Part[],t:number,hits:Hit[]){
  for(const pole of poles){
    const {p,point,strength}=pole
    if(p.kind!=='magnet'||strength===0)continue
    const [x,y,z]=point,b=w.moving(p)
    const v=field(poles,point,p)
    const k=w.dt*strength*.00263
    const f=k/Math.max(1,Math.hypot(...v)*Math.abs(k)/(w.dt*3.1))
    if(Math.hypot(...v)*Math.abs(f)>w.dt*.036)w.signal(hits,t,p,undefined,Math.hypot(...v)*Math.abs(f)/w.dt,point)
    if(v[0]||v[1]||v[2])b.applyImpulseAtPoint({x:v[0]*f,y:v[1]*f,z:v[2]*f},{x,y,z},true)
  }
  for(const part of steel){
    const body=w.moving(part),p=body.translation()
    for(const pole of poles){
      const x=pole.point[0]-p.x,y=pole.point[1]-p.y,z=pole.point[2]-p.z
      const d=Math.hypot(x,y,z)
      if(!d || d>.379)continue
      const q=pole.strength**2*.000000013/(d*d+soft)**2
      const k=Math.min(q,2.4)/d
      w.force(body,x*k,y*k,z*k)
      if(pole.p.kind==='magnet' && q>.036)w.signal(hits,t,pole.p,part,Math.min(q,2.4),pole.point)
      if(pole.p.kind==='magnet')w.moving(pole.p).applyImpulseAtPoint(
        {x:-x*k*w.dt,y:-y*k*w.dt,z:-z*k*w.dt},
        {x:pole.point[0],y:pole.point[1],z:pole.point[2]},true)
    }
  }
}
