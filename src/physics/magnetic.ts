import R from '@dimforge/rapier3d-deterministic-compat'
import type { Part } from '../model'
import { magneticLoad } from '../props/magnetic'
import { magnetEdge } from '../props/power-layout'

interface Surface {
  part?:Part
  collider:R.Collider
  body:R.RigidBody
  mass:number
}

// Rapier's free shape queries have their own absolute tolerances,
// independent of the world's lengthUnit. Near a 0.65 mm corner a ball
// can appear to touch while a full millimetre inside it. Measure the
// actual collision stock in millimetres, relative to the first body.
const unit=1000
const zero={x:0,y:0,z:0}
function gauge({collider,part}:Surface){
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
function move(a:Surface,v:R.Vector,d:number){
  const p=a.body.translation()
  a.body.setTranslation({x:p.x+d*v.x,y:p.y+d*v.y,z:p.z+d*v.z},false)
}

/** A magnetic load can exert many times its own weight after it has
 * settled. Remove residual compression between the active bodies,
 * sharing it by inverse mass. Keep spin, tangential motion and rebound.
 * Include the bench in each pass so a corner can't move through it. */
export function seatMagnets(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const bars=all.filter(r=>r.part?.kind==='magnet')
  const coils=all.filter(r=>r.part?.kind==='coil')
  if(!bars.length&&!coils.length)return
  const loads=all.filter(r=>r.part&&magneticLoad(r.part)&&r.part.kind!=='bolt'&&Number.isFinite(r.mass))
  // Rapier drives the bolt along its guide. Seat the free object
  // against its current pose, leaving the joint and limit to the solver.
  const guides=all.filter(r=>r.part?.kind==='bolt').map(r=>({...r,mass:Infinity}))
  const floor=all.filter(r=>!r.part||r.part.kind==='support')
  const stops=[...guides,...coils,...floor]
  const stock=new Map([...bars,...loads,...stops].map(r=>[r,gauge(r)]))
  const pairs:[Surface,Surface][]=[]
  for(const [i,a] of bars.entries()){
    for(const b of bars.slice(0,i))pairs.push([a,b])
    for(const b of loads)pairs.push([a,b])
  }
  for(const a of [...bars,...loads])for(const b of stops)pairs.push([a,b])
  if(!pairs.length)return
  return (attracted:Set<Part>)=>{
    if(!bars.length&&!attracted.size)return
    world.propagateModifiedBodyPositionsToColliders()
    for(let i=0;i<5;i++){
      let moved=false
      for(const [a,b] of pairs){
        if(a.part!.kind!=='magnet'&&!attracted.has(a.part!))continue
        const first=stock.get(a),second=stock.get(b)
        if(!first||!second||!a.collider.contactCollider(b.collider,.003))continue
        const u=a.collider.translation(),v=b.collider.translation()
        const offset={x:(v.x-u.x)*unit,y:(v.y-u.y)*unit,z:(v.z-u.z)*unit}
        const h=first.contactShape(zero,a.collider.rotation(),second,offset,b.collider.rotation(),0)
        if(!h||h.distance>=-.027)continue
        const share=1/a.mass+1/b.mass,d=(-.006-h.distance)/(unit*share)
        move(a,h.normal1,-d/a.mass)
        if(Number.isFinite(b.mass))move(b,h.normal1,d/b.mass)
        moved=true
        world.propagateModifiedBodyPositionsToColliders()
      }
      if(!moved)return
    }
  }
}
