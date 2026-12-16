import R from '@dimforge/rapier3d-deterministic-compat'
import type { Part } from '../model'
import { magnetEdge } from '../props/power-layout'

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
  if(!first||!second||!a.collider.contactCollider(b.collider,.003))return
  const u=a.collider.translation(),v=b.collider.translation()
  const offset={x:(v.x-u.x)*unit,y:(v.y-u.y)*unit,z:(v.z-u.z)*unit}
  return first.contactShape(zero,a.collider.rotation(),second,offset,b.collider.rotation(),0)
}

export function move(a:Surface,v:R.Vector,d:number){
  const p=a.body.translation()
  a.body.setTranslation({x:p.x+d*v.x,y:p.y+d*v.y,z:p.z+d*v.z},false)
}
