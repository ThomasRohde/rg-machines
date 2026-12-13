import { Box3, Matrix3, Matrix4, Quaternion, Sphere, Vector3 } from 'three/webgpu'
import { OBB } from 'three/addons/math/OBB.js'
import { bodies, makePart, placeOnRamp, worldPoint } from '../physics/layout'
import { workshopSurfaces, workSurfaceHeight, tableFloor } from '../physics/surfaces'
import { channelGeometry } from '../physics/profile'
import type { Kind, Machine, Part, V3 } from '../model'

export function uid() {
  const b = crypto.getRandomValues(new Uint32Array(2))
  return 'p' + b[0].toString(36) + b[1].toString(36)
}
export const round = (n: number) => Math.round(n * 1e12) / 1e12
// A one-axis nudge should leave the exact sag, elevation and other coordinates alone.
export const plus = (a: V3, d: V3): V3 => a.map((v,i)=>d[i]===0 ? v : round(v+d[i])) as V3
export const minus = (a: V3, b: V3): V3 => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const units = (m: number) => {
  const n = Math.abs(m)
  return n < 0.1 ? +(m*1000).toFixed(2) + ' mm' : n < 1 ? +(m*100).toFixed(2) + ' cm' : +m.toFixed(3) + ' m'
}
export function increments(distance: number) {
  return distance < 0.09 ? 0.0005 : distance < 0.6 ? 0.001 : distance < 2.5 ? 0.005 :
    distance < 8 ? 0.01 : distance < 18 ? 0.025 : 0.05
}
export function translate(parts: Part[], delta: V3): Part[] {
  return parts.map(p => ({...p,pos:plus(p.pos, delta)}))
}
export function rotate(parts: Part[], pivot: V3, angle: number): Part[] {
  const c = Math.cos(angle), s = Math.sin(angle)
  return parts.map(p => {
    const [x,y,z] = minus(p.pos,pivot)
    return {...p,yaw: (p.yaw + angle) % (2 * Math.PI), pos: plus(pivot,[c*x+s*z,y,c*z-s*x])}
  })
}
export function replaceParts(machine: Machine, changed: Part[]): Machine {
  const edits = new Map(changed.map(p => [p.id, p]))
  return {...machine, parts:machine.parts.map(p => edits.get(p.id) ?? p)}
}

interface Volume { aabb: Box3; pieces: { axis: OBB; sphere?: Sphere }[] }
const boundsCache = new WeakMap<Part, Volume>()
const tolerance = 0.00028
const inverted = new WeakMap<Part,boolean>()
function volume(p: Part): Volume {
  const cached = boundsCache.get(p)
  if (cached) return cached
  const aabb = new Box3()
  const pieces = bodies(p).flatMap(body => body.shapes.map(shape => {
    const rot = new Quaternion(...body.rot)
    const center = new Vector3(...shape.pos).applyQuaternion(rot).add(new Vector3(...body.pos))
    if (shape.rot) rot.multiply(new Quaternion(...shape.rot))
    const half = new Vector3(...shape.size).multiplyScalar(0.5)
    const mat = new Matrix4().makeRotationFromQuaternion(rot)
    aabb.union(new Box3(half.clone().negate(), half.clone()).applyMatrix4(mat).translate(center))
    const axis = new OBB(center, half.addScalar(-tolerance).max(new Vector3(1e-6,1e-6,1e-6)), new Matrix3().setFromMatrix4(mat))
    return { axis, sphere: shape.type === 'sphere' ? new Sphere(center,half.x) : undefined }
  }))
  const value = {aabb,pieces}
  boundsCache.set(p,value)
  return value
}
export function bounds(parts: Part[]) {
  const box = new Box3()
  for (const p of parts) box.union(volume(p).aabb)
  return box
}

export function overlap(a: Part, b: Part) {
  const one = volume(a), two = volume(b)
  if (!one.aabb.intersectsBox(two.aabb)) return false
  return one.pieces.some(s => two.pieces.some(t => {
    if (s.sphere && t.sphere) return s.sphere.intersectsSphere(t.sphere)
    if (s.sphere) return t.axis.intersectsSphere(s.sphere)
    if (t.sphere) return s.axis.intersectsSphere(t.sphere)
    return s.axis.intersectsOBB(t.axis)
  }))
}

const platforms = (space: Machine['space']) => workshopSurfaces(space).map(s =>
  new Box3().setFromCenterAndSize(new Vector3(...s.pos), new Vector3(...s.size)))
const floors = {table:platforms('table'), room:platforms('room')}
const mountingSurfaces = (space: Machine['space']) => floors[space].map(box=>{
  const top = box.clone()
  top.max.y += .001
  return top
})
const mounts = {table:mountingSurfaces('table'), room:mountingSurfaces('room')}

export function minimumY(space: Machine['space']) {
  return space==='room' ? 0 : round(tableFloor.pos[1]+tableFloor.size[1]/2)
}

export function placementProblem(all: Part[], edited?: Set<string>, space: Machine['space']='table'): string | undefined {
  for (let i=0; i<all.length; i++) {
    const p = all[i]
    if (edited && !edited.has(p.id)) continue
    if (p.kind === 'domino' && p.count > 1 && p.spacing < p.length)
      return 'Domino spacing must be at least one tile thick.'
    if (p.kind==='ramp') {
      if(p.profile==='switchback' && Math.abs(p.bend)<p.width*1.04)
        return p.name+' needs more space between its turns. Increase the half span.'
      if (!inverted.has(p)) inverted.set(p,channelGeometry(p).folded)
      if (inverted.get(p)) return p.name+' bends too sharply. Reduce its bend or increase its length.'
    }
    if (p.kind === 'pendulum' && p.length + p.width / 2 > p.height + p.pos[1] - minimumY(space) + 0.0001)
      return 'The pendulum needs more clearance below its axle.'
    const body = volume(p)
    if (body.aabb.min.y < minimumY(space)-0.0003) return p.name + ' crosses the floor.'
    if (body.aabb.min.y < -tolerance && floors[space].some(box=>box.intersectsBox(body.aabb) &&
      body.pieces.some(piece=>piece.sphere ? box.intersectsSphere(piece.sphere) : piece.axis.intersectsBox3(box))))
      return p.name + ' crosses the work surface.'
    for (let j = 0; j<all.length; j++) {
      if (i===j || (j<i && (!edited || edited.has(all[j].id)))) continue
      if (overlap(p,all[j])) return p.name + ' overlaps ' + all[j].name + '.'
    }
  }
}

export function fixedMount(p:Part) {
  return p.kind!=='weight' && p.kind!=='marble' && p.kind!=='domino'
}

/** Mounts are fixed by design. Flag visible gaps when someone moves a stand
 * off the board or removes a supporting plinth, shelf or bench. */
export function openMounts(doc:Machine) {
  const supports=doc.parts.filter(p=>p.kind==='support')
  const grounded=(p:Part)=>{
    // A wide stand can overhang the board. Test contact at the base,
    // including the actual feet of a ramp, rather than only its centre.
    return floors[doc.space].some((surface,i)=>Math.abs(p.pos[1]-surface.max.y)<.0005 &&
      volume(p).pieces.some(piece=>piece.axis.intersectsBox3(mounts[doc.space][i])))
  }
  // Brackets can be fastened laterally. Only accept connections back to a
  // grounded member, so a group of floating shelves cannot support itself.
  const anchored=new Set(supports.filter(grounded))
  const queue=[...anchored]
  for (const support of queue) {
    const region=volume(support).pieces[0].axis.clone()
    region.halfSize.addScalar(.0011)
    for (const q of supports) if (!anchored.has(q) && region.intersectsOBB(volume(q).pieces[0].axis)) {
      anchored.add(q)
      queue.push(q)
    }
  }
  return doc.parts.filter(p=>{
    if(!fixedMount(p) || grounded(p) || anchored.has(p)) return false
    const [x,y,z]=p.pos
    const probe={...p,pos:[x,y-.001,z] as V3}
    return !queue.some(q=>Math.abs(q.pos[1]+q.height-y)<.0005 && overlap(probe,q))
  })
}

export function seatedAtStart(p:Part,ramp:Part) {
  if(p.kind!=='marble') return false
  const seat=placeOnRamp(ramp,p.length)
  return Math.hypot(...minus(seat,p.pos))<1e-7
}

export function onRamp(marble: Part, ramp: Part): Part {
  const diameter = Math.min(marble.length, ramp.width * 0.62)
  return {...marble, pos: placeOnRamp(ramp, diameter), length:diameter,
    mass: Math.max(0.0001, round(marble.mass * (diameter/marble.length) ** 3))}
}
export function supportTop(parts: Part[], x: number, z: number, space:Machine['space']='table') {
  let top = workSurfaceHeight(space,x,z) ?? 0
  for (const p of parts) {
    if (p.kind !== 'support') continue
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    const dx = x-p.pos[0], dz = z-p.pos[2]
    if (Math.abs(dx*c-dz*s) <= p.length/2 && Math.abs(dx*s+dz*c) <= p.width/2)
      top = Math.max(top, p.pos[1]+p.height)
  }
  return top
}

export function newPart(kind: Kind, parts: Part[]) {
  const p = makePart(kind,uid())
  const name = p.name
  for (let n=2; parts.some(other => other.name === p.name); n++) p.name = name + ' ' + n
  return p
}

// Shelf clicks suggest a mechanical continuation. Dragging always places a free part.
export function suggestedPart(doc: Machine, kind: Kind, selected?: Part, origin?: V3, snap=true): Part {
  const p = newPart(kind, doc.parts)
  const all = doc.parts
  const ramp = snap ? (selected?.kind === 'ramp' ? selected : all.findLast(q => q.kind === 'ramp')) : undefined
  if (ramp && kind === 'marble') {
    const placed = onRamp(p,ramp)
    if (!all.some(q => q.kind === 'marble' && overlap(placed,q))) return placed
  }
  const link = (q: Part, x: number) => ({...p, pos:worldPoint(q, [x,0,q.profile==='switchback'?q.bend:0]),yaw:q.yaw})
  if (kind === 'domino' && ramp) {
    const placed = link(ramp, ramp.length/2+0.026)
    // Let the tiles carry the handoff around a corner, out of the free marble's path.
    placed.yaw += Math.PI/10
    if (!all.some(q => overlap(placed,q))) return placed
  }
  const row = snap ? (selected?.kind === 'domino' ? selected : all.findLast(q => q.kind === 'domino')) : undefined
  // Shelf suggestions only set starting dimensions and poses. All transfers
  // are made by ordinary solids, without a hidden link between components.
  if (snap && selected) {
    let placed: Part | undefined
    if (kind==='lever' && selected.kind==='domino') {
      const end=(selected.count-1)*selected.spacing
      placed=link(selected,end+p.length/2+selected.height*4/9)
    } else if (kind==='pendulum' && selected.kind==='lever') {
      // Leave space for the arm to accelerate before contacting a light
      // maple bob. Round the height of the axle to a buildable millimetre.
      const top=selected.height+Math.min(selected.width*.35,selected.height*.5)/2
      placed=link(selected,selected.length/2+p.width/4)
      placed.height=Math.round((top+.008+p.width/2+p.length)*1000)/1000
      placed.material='maple'
      placed.mass=.014
    } else if (kind==='bell' && selected.kind==='pendulum') {
      const standHalfWidth=selected.width*.75
      placed=link(selected,standHalfWidth+.001+p.length/2)
    }
    if(placed && !placementProblem([...all,placed],new Set([placed.id]),doc.space)) return placed
  }
  if (kind === 'bell' && (row || ramp)) {
    const placed = row ? link(row, (row.count-1)*row.spacing + 0.028 + p.length * 0.5)
      : link(ramp!, ramp!.length/2 + p.length*0.65)
    if (!all.some(q => overlap(placed,q))) return placed
  }
  const centre: V3 = origin ?? [0,0,0]
  if (all.length === 0 && kind === 'ramp') return {...p, pos:[-0.25,0,0]}
  const size = doc.space === 'room' ? 0.22 : 0.066
  for (let i = 0; i <= 100; i++) {
    const x = round(centre[0] + Math.cos(i * 2.39996)*Math.sqrt(i)*size)
    const z = round(centre[2] + Math.sin(i * 2.39996)*Math.sqrt(i)*size*0.46)
    const next = {...p,pos:[x,supportTop(all,x,z,doc.space),z] as V3}
    if (!placementProblem([...all,next],new Set([next.id]),doc.space)) return next
  }
  return {...p, pos:[centre[0],centre[1]+0.2,centre[2]]}
}
