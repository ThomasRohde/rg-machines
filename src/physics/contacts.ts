import R from '@dimforge/rapier3d-deterministic-compat'
import type { Part } from '../model'
import { magnetEdge } from '../props/power-layout'

export const cargo=(p:Part)=>['marble','pingpong','weight','roller','coin','rollingpin','spool','magnet','eraser'].includes(p.kind)

export interface Surface {
  part?:Part
  collider:R.Collider
  body:R.RigidBody
  mass:number
}

// Rapier's free shape queries have their own absolute tolerances,
// independent of the world's lengthUnit. Near a 0.65 mm corner a ball
// can appear to touch while a full millimetre inside it. Measure the
// actual collision stock in millimetres, relative to the first body.
export const unit=1000
const zero={x:0,y:0,z:0}
export function gauge({collider,part}:Surface){
  const s=collider.shape
  if(s instanceof R.Ball)return new R.Ball(s.radius*unit)
  if(s instanceof R.RoundCuboid||s instanceof R.Cuboid){
    const {x,y,z}=s.halfExtents
    if(part?.kind==='magnet')return new R.RoundCuboid(x*unit,y*unit,z*unit,magnetEdge*unit)
    return s instanceof R.RoundCuboid?new R.RoundCuboid(x*unit,y*unit,z*unit,s.borderRadius*unit):
      new R.Cuboid(x*unit,y*unit,z*unit)
  }
  if(s instanceof R.RoundCylinder)return new R.RoundCylinder(s.halfHeight*unit,s.radius*unit,s.borderRadius*unit)
  if(s instanceof R.Cylinder)return new R.Cylinder(s.halfHeight*unit,s.radius*unit)
  if(s instanceof R.Capsule)return new R.Capsule(s.halfHeight*unit,s.radius*unit)
}
export function contact(a:Surface,b:Surface,stock:Map<Surface,R.Shape|undefined>){
  const first=stock.get(a),second=stock.get(b)
  if(!first||!second)return
  const direct=a.collider.contactCollider(b.collider,.003)
  if(!direct)return
  const u=a.collider.translation(),v=b.collider.translation()
  const offset={x:(v.x-u.x)*unit,y:(v.y-u.y)*unit,z:(v.z-u.z)*unit}
  const h=first.contactShape(zero,a.collider.rotation(),second,offset,b.collider.rotation(),0)
  if(h&&h.distance<direct.distance*unit){
    // For a valid pair, the vector between the two witnesses is
    // distance * normal. A nearly tangent foot on a wide slab can
    // instead return an unrelated diagonal in the scaled query.
    const {point1:p,point2:q,normal1:n,distance:d}=h
    if(Math.hypot(q.x-p.x-d*n.x,q.y-p.y-d*n.y,q.z-p.z-d*n.z)>.1)
      return {distance:direct.distance*unit,normal1:direct.normal1}
  }
  return h
}

export function move(a:Surface,v:R.Vector,d:number){
  const p=a.body.translation()
  a.body.setTranslation({x:p.x+d*v.x,y:p.y+d*v.y,z:p.z+d*v.z},false)
}

/** A hard landing can push a deck metres per second before the rope
 * catches. Resolve remaining compression against the actual floor,
 * rims and runners at their constrained positions, retaining impulse,
 * spin and rebound. A load leaving a hatch can strike the worktop
 * just as hard. Include the fixed frames and the landing surfaces. */
export function seatCargo(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const parts=all.filter(r=>r.part&&['drawbridge','trapdoor','lift','trolley','stage','clapper','sign'].includes(r.part.kind))
  if(!parts.length)return
  // In a closed pair of jaws a trapped load rests on the lower
  // rail. Resolve that fixed face last, before opening the hinge.
  if(parts.some(r=>r.part?.kind==='clapper')){
    const jaw=(r:Surface)=>Number(r.part?.kind==='clapper'&&!r.body.isFixed())
    parts.sort((a,b)=>jaw(b)-jaw(a))
  }
  const stage=parts.some(r=>r.part?.kind==='stage')
  const loads=all.filter(r=>Number.isFinite(r.mass)&&r.part&&(cargo(r.part)||r.part.kind==='domino'||
    stage&&['penguin','horse','ice'].includes(r.part.kind)))
  if(!loads.length)return
  parts.push(...all.filter(r=>!r.part||r.part.kind==='support'))
  const heads=new Map<Part,{surfaces:Surface[],loads:Surface[]}>()
  const stock=new Map([...parts,...loads].map(r=>[r,gauge(r)]))
  for(const a of all){
    const p=a.part
    if(p?.kind!=='pulley'||!p.ends)continue
    let pair=heads.get(p)
    if(!pair){
      pair={surfaces:[],loads:loads.filter(b=>p.ends!.some(e=>e?.part===b.part!.id))}
      heads.set(p,pair)
    }
    pair.surfaces.push(a)
    stock.set(a,gauge(a))
  }
  return (line?:Part)=>{
    const pulley=line?.kind==='pulley'
    const pair=pulley?heads.get(line):{
      surfaces:parts,
      loads:line?loads.filter(r=>line.ends!.some(e=>e?.part===r.part!.id)):loads,
    }
    if(!pair?.loads.length)return false
    world.propagateModifiedBodyPositionsToColliders()
    // A weight can bear on both sides of the groove. Moving its
    // shoulder away from one rim can touch the knob to the other.
    let moved=false
    for(let i=0;i<(pulley?4:1);i++){
      let pass=false
      for(const a of pair.surfaces)for(const b of pair.loads){
        const h=pulley?contact(b,a,stock):contact(a,b,stock)
        if(!h||h.distance>=-.027)continue
        move(b,h.normal1,(pulley?-1:1)*(-.006-h.distance)/unit)
        pass=true
        world.propagateModifiedBodyPositionsToColliders()
      }
      if(!pass)break
      moved=true
    }
    return moved
  }
}
