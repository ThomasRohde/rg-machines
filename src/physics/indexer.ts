import type R from '@dimforge/rapier3d-deterministic-compat'
import {isBall} from '../props/rig'
import type {Part} from '../model'
import type {PropWorld} from '../props/world'

/** A fast rotor or constrained wheel can move several millimetres
 * away from the contact solver's linear tangent. Seat the ball against
 * the actual moving surface on that tick. Preserve the impact velocities,
 * including spin and rebound. */
export function seatRotors(world:R.World,props:PropWorld|undefined){
  if(!props)return
  const machines=props.active.filter(p=>p.kind==='geneva'||p.kind==='fan'||p.kind==='windsock'||p.kind==='vane')
  if(!machines.length)return
  const balls=props.machine.parts.filter(isBall)
  if(!balls.length)return
  const stock=(p:Part)=>{
    const moving=props.moving(p)
    const bodies=[props.bodies.get(p.id+':base')!]
    if(p.kind==='geneva')bodies.push(props.moving(p,1))
    bodies.push(moving)
    const colliders=bodies.flatMap(body=>
      Array.from({length:body.numColliders()},(_,j)=>body.collider(j)))
    return {p,moving:p.kind==='geneva'?bodies[1]:moving,colliders}
  }
  const guides=machines.map(stock)
  const fans=guides.filter(g=>g.p.kind==='fan')
  const steps=()=>{
    for(const {p,moving} of fans){
      // Only subdivide a fast pass near the guard. Elsewhere retain
      // the normal solver cadence and the original mechanism timings.
      const o=moving.translation(),d=p.length,v=moving.angvel()
      if(Math.hypot(v.x,v.y,v.z)*d*.5*props.dt<.0008)continue
      for(const ball of balls){
        const q=props.moving(ball).translation()
        if(Math.hypot(q.x-o.x,q.y-o.y,q.z-o.z)<d*.67+ball.length*.5)return 8
      }
    }
    return 1
  }
  const seat=()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const {p,moving,colliders} of guides){
      const o=moving.translation(),d=p.length
      for(const ball of balls){
        const body=props.moving(ball),q=body.translation(),r=ball.length*.5
        if(Math.abs(q.y-o.y)>d*1.25+r||Math.hypot(q.x-o.x,q.z-o.z)>1.86*d+r)continue
        let changed=false
        // In the tapered cloth the opposing contacts converge more
        // slowly. A single contact exits as soon as the ball is clear.
        const limit=p.kind==='windsock'?72:6
        for(let pass=0;pass<limit;pass++){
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
  return {steps,seat}
}
