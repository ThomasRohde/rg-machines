import R from '@dimforge/rapier3d-deterministic-compat'
import { MAX_EVENTS, type BodySpec, type Hit, type Machine, type Part, type Q4, type Shape, type Take, type V3 } from '../model'
import { bodies } from './layout'
import { allocateSolverTrack } from '../documents/recording'
import { channel } from './channel'
import { workshopSurfaces } from './surfaces'

const ready = R.init()
const gravity = 9.81
const sampleRate = 60
export const physicsHz = 240
const v = ([x,y,z]: V3) => ({x,y,z})
const q = ([x,y,z,w]: Q4) => ({x,y,z,w})
const fromV = ({x,y,z}: R.Vector): V3 => [x,y,z]
type ColliderRef = {
  part?: Part
  key: string
  body: R.RigidBody
  shape?: Shape
  collider: R.Collider
  mass: number
  previousVelocity?: R.Vector
  motion?: {linear:R.Vector;spin:R.Vector;centre:R.Vector}
  restingOn?: Set<R.Collider>
}

function shapeDesc(shape: Shape): R.ColliderDesc {
  const [x,y,z] = shape.size
  switch (shape.type) {
    case 'box': return R.ColliderDesc.cuboid(x/2, y/2, z/2)
    case 'sphere': return R.ColliderDesc.ball(x/2)
    case 'cylinder': return R.ColliderDesc.cylinder(y/2,x/2)
  }
}

function create(
  world: R.World, refs: Map<number,ColliderRef>, p: Part, spec: BodySpec, base?: R.RigidBody,
): R.RigidBody {
  const fixed = spec.motion==='fixed'
  // Angular damping approximates rolling resistance and dissipation at the
  // bearings. No linear drag or other forces are applied in free fall.
  const desc = (fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
    .setTranslation(...spec.pos).setRotation(q(spec.rot))
    .setCcdEnabled(p.kind==='marble' || spec.motion==='hinge')
    .setAngularDamping(p.kind==='marble' ? 0.17 : spec.motion==='hinge' ? 0.45 : 0.04)
  const body = world.createRigidBody(desc)
  const motion = fixed ? undefined : {linear:v([0,0,0]),spin:v([0,0,0]),centre:v(spec.pos)}
  if(p.kind==='ramp') {
    const mesh = world.createCollider(channel(p).setFriction(p.friction).setRestitution(p.bounce), body)
    refs.set(mesh.handle, {body, key:spec.key, part:p, collider:mesh, mass:Infinity})
  }
  for(const s of spec.shapes) {
    if(s.tag==='bed' || s.tag==='rail') continue
    const shape = shapeDesc(s).setTranslation(...s.pos).setFriction(p.friction).setRestitution(p.bounce)
    if(s.rot) shape.setRotation(q(s.rot))
    if(!fixed) {
      // The thin pendulum rod is 5% of the moving mass, the bob carries the rest.
      const fraction = s.tag==='rod' ? 0.05 : s.tag==='bob' ? 0.95 : 1
      shape.setMass(p.mass*fraction)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(p.kind==='marble' ? 0 : p.mass*gravity*1.35)
    }
    const collider = world.createCollider(shape,body)
    refs.set(collider.handle,{
      body, key:spec.key, part:p, shape:s, collider, mass:fixed ? Infinity : p.mass,
      motion,previousVelocity:p.kind==='marble' ? motion!.linear : undefined,
    })
  }
  if(spec.hinge && base) {
    // The stand and arm share a yaw, so the common hinge axis is local Z on both.
    const [x,y,z]=spec.hinge.anchor, c=Math.cos(p.yaw), s=Math.sin(p.yaw)
    const dx=x-p.pos[0], dz=z-p.pos[2]
    const axis1 = v([c*dx-s*dz,y-p.pos[1],s*dx+c*dz])
    const joint = world.createImpulseJoint(
      R.JointData.revolute(axis1,v([0,0,0]),v([0,0,1])), base,body,true,
    ) as R.RevoluteImpulseJoint
    joint.setContactsEnabled(false)
    if(spec.hinge.limits) joint.setLimits(...spec.hinge.limits)
  }
  return body
}

// A stack can load the bell with more than a single body's weight while
// remaining completely still. A strike also needs an incoming contact point.
// For a swinging arm its tip velocity includes angular motion around the COM.
function strikesBell(bell:ColliderRef, other:ColliderRef, point:V3, normal:R.Vector) {
  const before=other.motion
  if (!before || other.restingOn?.has(bell.collider)) return false
  const {linear:v,spin:w,centre:c}=before
  const rx=point[0]-c.x, ry=point[1]-c.y, rz=point[2]-c.z
  const vx=v.x+w.y*rz-w.z*ry
  const vy=v.y+w.z*rx-w.x*rz
  const vz=v.z+w.x*ry-w.y*rx
  const origin=bell.collider.translation()
  const {x,y,z}=normal
  const outward=Math.sign(x*(point[0]-origin.x)+y*(point[1]-origin.y)+z*(point[2]-origin.z))
  return -(x*vx+y*vy+z*vz)*outward > .045
}

function measureStrike(world: R.World, a: ColliderRef, b: ColliderRef, forceEstimate: number, dt: number) {
  let point: V3 | undefined
  let sum = 0
  world.contactPair(a.collider,b.collider, m => {
    for(let i=0; i<m.numContacts(); i++) sum += m.contactImpulse(i)
    if(m.numSolverContacts()) {
      const first=m.solverContactPoint(0)
      if(first) point=fromV(first)
    }
  })
  // CCD steps can be shorter than dt. Prefer the actual normal impulse.
  // When the ball rebounds within the same tick, the final manifold may
  // be empty. Bound the estimate against momentum change minus gravity.
  const ball = a.previousVelocity ? a : b.previousVelocity ? b : undefined
  if(ball?.previousVelocity && (a.mass===Infinity || b.mass===Infinity)) {
    const before = ball.previousVelocity, after = ball.body.linvel()
    const dx = after.x-before.x, dy = after.y-before.y+gravity*dt, dz = after.z-before.z
    const delta = Math.hypot(dx,dy,dz)
    if(delta>0 && !point) {
      const {x,y,z} = ball.body.translation(), scale=ball.part!.length/(2*delta)
      point=[x-dx*scale,y-dy*scale,z-dz*scale]
    }
    forceEstimate = Math.min(forceEstimate,ball.mass*delta)
  }
  return {
    impulse: sum || forceEstimate,
    pos: point ?? fromV((a.mass < b.mass ? a : b).collider.translation()),
  }
}

function contacts(
  world: R.World, queue: R.EventQueue, refs: Map<number,ColliderRef>, hits: Hit[],
  last: Map<string,number>, t: number, dt: number,
) {
  queue.drainContactForceEvents(e => {
    const first=refs.get(e.collider1())!, second=refs.get(e.collider2())!
    // Reserve the empty ID in the second slot for the floor.
    const a = first.part ? first : second, b = first.part ? second : first
    const impulse=e.totalForceMagnitude()*dt
    const mass=Math.min(a.mass,b.mass)
    const marble = a.part?.kind==='marble' ? a : b.part?.kind==='marble' ? b : null
    const bell = a.part?.kind==='bell' ? a : b.part?.kind==='bell' ? b : null
    const data = (type:Hit['type'], pos:V3, strength:number) => hits.push({
      type, t, a:a.part?.id || '', b:b.part?.id || '', pos, impulse:strength,
    })
    if(marble && impulse > 0 && (a.mass===Infinity || b.mass===Infinity)) {
      const key = 'roll/'+marble.key
      if(t-(last.get(key) ?? -1)>0.07) {
        const velocity=marble.body.linvel()
        const spin=marble.body.angvel()
        const rimSpeed=marble.part!.length/2*Math.hypot(spin.x,spin.z)
        const speed=Math.min(rimSpeed,Math.hypot(velocity.x,velocity.z))
        if(speed>0.04) {
          last.set(key,t)
          data('roll',fromV(marble.body.translation()),speed*marble.mass)
        }
      }
    }
    // A resting weight supplies mg dt, but a resolved impact has a substantially larger impulse.
    const threshold=mass*Math.max(0.055,gravity*dt*1.7)
    if(impulse < threshold) return
    const type = bell && bell.shape?.tag!=='foot' ? 'bell':'impact'
    // Merge a train of solver impulses from sustained contact into one strike.
    const key = type+'/'+(a.key < b.key ? a.key+'/'+b.key : b.key+'/'+a.key)
    const previous = last.get(key) ?? -1
    if(bell && type==='bell') {
      const other = bell===a?b:a
      if(other.restingOn?.has(bell.collider)) return
      if(t-previous>=.065) {
        const strike=measureStrike(world,a,b,impulse,dt)
        if(strike.impulse<threshold || !strikesBell(bell,other,strike.pos,e.maxForceDirection())) return
        data(type,strike.pos,strike.impulse)
      }
      last.set(key,t)
      return
    }
    last.set(key,t)
    if(t-previous>=0.065) {
      const strike=measureStrike(world,a,b,impulse,dt)
      if(strike.impulse>=threshold) data(type,strike.pos,strike.impulse)
    }
  })
}

/** Only gravity, contacts and joint reactions move the released assemblies. */
export async function simulate(machine: Machine, hz = physicsHz, keepSolverTrack = true): Promise<Take> {
  await ready
  const started=performance.now()
  const fps=sampleRate, dt=1/hz
  if(!Number.isSafeInteger(hz/fps) || hz < fps || hz>960) throw new RangeError('Choose a multiple of 60 Hz up to 960 Hz.')
  const frames=Math.round(machine.duration*fps)
  const world = new R.World(v([0,-gravity,0]))
  const queue=new R.EventQueue(true)
  try {
    world.timestep=dt
    // Keep SI coordinates. Scale solver tolerances to 40 mm components,
    // allowing 0.04 mm penetration, with 0.8 mm predictive contact skin.
    world.integrationParameters.lengthUnit=0.04
    world.integrationParameters.normalizedAllowedLinearError=0.001
    world.numSolverIterations=6
    world.maxCcdSubsteps=2
    const refs = new Map<number,ColliderRef>()
    const floor=world.createRigidBody(R.RigidBodyDesc.fixed())
    for (const {size:[x,y,z],pos} of workshopSurfaces(machine.space)) {
      const slab=world.createCollider(
        R.ColliderDesc.cuboid(x/2,y/2,z/2).setTranslation(...pos).setFriction(0.55),floor,
      )
      refs.set(slab.handle,{key:'', body:floor, collider:slab, mass:Infinity})
    }
    const keys: string[]=[], moving: R.RigidBody[]=[]
    for(const p of machine.parts) {
      let base: R.RigidBody | undefined
      for(const spec of bodies(p)) {
        const body = create(world,refs,p,spec,base)
        if(spec.motion==='fixed') base=body
        else { keys.push(spec.key); moving.push(body) }
      }
    }
    const bells=[...refs.values()].filter(r=>r.part?.kind==='bell' && r.shape?.tag!=='foot')
    const motion=new Map<R.RigidBody,NonNullable<ColliderRef['motion']>>()
    const resting:ColliderRef[]=[]
    for (const ref of refs.values()) {
      if (!ref.motion) continue
      if (bells.length || ref.previousVelocity) motion.set(ref.body,ref.motion)
      for (const bell of bells) {
        if (!ref.collider.contactCollider(bell.collider,.0001)) continue
        if (!ref.restingOn) { ref.restingOn=new Set(); resting.push(ref) }
        ref.restingOn.add(bell.collider)
      }
    }
    const stride = keys.length*7
    const samples = new Float32Array((frames+1)*stride)
    const solverSamples = keepSolverTrack && hz === physicsHz
      ? allocateSolverTrack(machine.duration,frames,fps,hz,stride) : undefined
    const recording = solverSamples ?? samples
    const hits: Hit[]=[], last=new Map<string,number>()
    let index=0
    const pos = {x:0,y:0,z:0}, rot = {x:0,y:0,z:0,w:1}
    function record() {
      for(const body of moving) {
        body.translation(pos)
        body.rotation(rot)
        recording[index++]=pos.x
        recording[index++]=pos.y
        recording[index++]=pos.z
        recording[index++]=rot.x
        recording[index++]=rot.y
        recording[index++]=rot.z
        recording[index++]=rot.w
      }
    }
    if (solverSamples) record()
    for(let i=0; i<=frames; i++) {
      if(i) {
        for(let k=0;k<hz/fps;k++) {
          world.step(queue)
          if (solverSamples) record()
          contacts(world,queue,refs,hits,last,((i-1)*hz/fps+k+1)*dt,dt)
          // Keep the worker within the same event budget as portable takes.
          if (hits.length>MAX_EVENTS) throw new RangeError('Over 80,000 events. Shorten the run or reduce the number of moving pieces.')
          for(const [body,before] of motion) {
            body.linvel(before.linear)
            if (bells.length) {
              body.angvel(before.spin)
              body.worldCom(before.centre)
            }
          }
          // A load touching the bell at release must first lose contact.
          for (const ref of resting) for(const bell of ref.restingOn!) {
            if(!ref.collider.contactCollider(bell,.0005)) ref.restingOn!.delete(bell)
          }
        }
      }
      if (solverSamples) samples.set(solverSamples.subarray(index-stride,index),i*stride)
      else record()
    }
    return {machine,keys,samples,solverSamples,fps,duration:frames/fps,hits,hz,computeMs:performance.now()-started}
  } finally {
    queue.free()
    world.free()
  }
}
