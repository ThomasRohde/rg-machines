import type R from '@dimforge/rapier3d-deterministic-compat'
import type {Part} from '../model'
import type {PropWorld} from '../props/world'

/** After solving the intermittent constraint, the carriage can be
 * several millimetres ahead of the linear tangent used by the contact
 * solver. Seat each marble against the actual pocket on that same tick.
 * Preserve the velocities from impact, including spin and rebound. */
export function seatCarousel(world:R.World,props:PropWorld|undefined){
  if(!props)return
  const machines=props.active.filter(p=>p.kind==='geneva')
  if(!machines.length)return
  const balls=props.machine.parts.filter(p=>p.kind==='marble')
  if(!balls.length)return
  const stock=(p:Part)=>{
    const moving=props.moving(p,1)
    const colliders=[props.bodies.get(p.id+':base')!,moving,props.moving(p)].flatMap(body=>
      Array.from({length:body.numColliders()},(_,j)=>body.collider(j)))
    return {p,moving,colliders}
  }
  const guides=machines.map(stock)
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const {p,moving,colliders} of guides){
      const o=moving.translation(),d=p.length
      for(const ball of balls){
        const body=props.moving(ball),q=body.translation(),r=ball.length*.5
        if(Math.abs(q.y-o.y)>d*1.25+r||Math.hypot(q.x-o.x,q.z-o.z)>1.86*d+r)continue
        let changed=false
        for(let pass=0;pass<6;pass++){
          let moved=false
          for(const collider of colliders){
            const point=collider.projectPoint(q,false)?.point
            if(!point)continue
            const x=q.x-point.x,y=q.y-point.y,z=q.z-point.z
            const s=Math.hypot(x,y,z)
            if(s<1e-8||s>=r-.000035)continue
            const shift=(r-.000032)/s-1
            q.x+=x*shift
            q.y+=y*shift
            q.z+=z*shift
            moved=changed=true
          }
          if(!moved)break
        }
        if(changed)body.setTranslation(q,true)
      }
    }
  }
}
