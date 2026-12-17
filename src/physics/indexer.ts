import type R from '@dimforge/rapier3d-deterministic-compat'
import {pinAngle} from '../props/stops'
import {isBall} from '../props/rig'
import type {Part} from '../model'
import type {PropWorld} from '../props/world'

/** A fast rotor or constrained wheel can move several millimetres
 * away from the contact solver's linear tangent. Seat the ball against
 * the actual moving surface on that tick. Preserve the impact velocities,
 * including spin and rebound. */
export function seatRotors(world:R.World,props:PropWorld|undefined){
  if(!props)return
  const machines=props.active.filter(p=>p.kind==='geneva'||p.kind==='fan'||p.kind==='windsock'||p.kind==='vane'||
    p.kind==='maraca'||p.kind==='singingbowl'||p.kind==='gong'||p.kind==='cymbal'||p.kind==='triangle')
  if(!machines.length)return
  const balls=props.machine.parts.filter(isBall)
  const arms=props.machine.parts.filter(p=>p.kind==='pendulum')
  if(!balls.length&&!arms.length)return
  const stock=(p:Part)=>{
    const base=props.bodies.get(p.id+':base')!
    const moving=p.kind==='singingbowl'?base:props.moving(p)
    const bodies=p.kind==='singingbowl'||p.kind==='maraca'?[]:[base]
    if(p.kind==='geneva')bodies.push(props.moving(p,1))
    bodies.push(moving)
    const colliders=bodies.flatMap(body=>
      Array.from({length:body.numColliders()},(_,j)=>body.collider(j)))
    return {p,moving:p.kind==='geneva'?bodies[1]:moving,colliders}
  }
  const guides=machines.map(stock)
  const fans=guides.filter(g=>g.p.kind==='fan')
  const plates=guides.filter(g=>g.p.kind==='gong'||g.p.kind==='cymbal'||g.p.kind==='triangle')
  const steps=()=>{
    // A drumstick near the apex has very little leverage, and a light
    // cymbal can reach its stop in two ticks. Resolve only the approach
    // and the contact at the finer cadence.
    for(const {p,moving} of plates){
      const o=moving.translation(),d=p.length,c=moving.collider(0)
      for(const arm of arms){
        const body=props.moving(arm),at=body.translation()
        if(Math.hypot(at.x-o.x,at.y-o.y,at.z-o.z)>arm.length+arm.width+d*1.22)continue
        for(let i=0;i<body.numColliders();i++)
          if(c.contactCollider(body.collider(i),.022))return 12
      }
      if(p.kind==='gong')continue
      for(const ball of balls){
        const body=props.moving(ball),q=body.translation()
        if(Math.hypot(q.x-o.x,q.y-o.y,q.z-o.z)>d*1.14+ball.length)continue
        const v=body.linvel(),w=moving.angvel()
        const distance=(Math.hypot(v.x,v.y,v.z)+Math.hypot(w.x,w.y,w.z)*d)*props.dt
        if(distance>.0005&&c.contactCollider(body.collider(0),distance+.003))return 12
      }
    }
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
      const o=moving.translation(),d=p.kind==='singingbowl'?Math.max(p.height,p.length):p.length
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
    // The striker has one degree of freedom. Resolve residual overlap
    // along the tangent of the bob's own arc, keeping its pin seated.
    for(const {moving} of plates)for(const p of arms){
      const {angle,rate}=props.axle(p)
      const [x,y,z]=props.starts.get(p.id+':0')!.pos,d=p.length,r=p.width/2
      const u=Math.cos(p.yaw),v=Math.sin(p.yaw)
      let a=angle
      for(let i=0;i<8;i++){
        const s=Math.sin(a),c=Math.cos(a)
        const q={x:x+d*u*s,y:y-d*c,z:z-d*v*s}
        const at=moving.collider(0).projectPoint(q,false)?.point
        if(!at)break
        const dx=q.x-at.x,dy=q.y-at.y,dz=q.z-at.z
        const l=Math.hypot(dx,dy,dz)
        if(l>=r-.000032||l<1e-8)break
        const slope=(c*(dx*u-dz*v)+s*dy)*d/l
        if(Math.abs(slope)<d*.025)break
        a+=Math.max(-.024,Math.min(.024,(r-.000029-l)/slope))
      }
      if(a!==angle)pinAngle(props,p,a,rate)
    }
  }
  return {steps,seat}
}
