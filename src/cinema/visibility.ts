import type { Q4, Take, V3 } from '../model.ts'
import { bodies, worldPoint } from '../physics/layout.ts'
import { channelGeometry } from '../physics/profile.ts'
import { add, dot, sub } from './framing.ts'

interface Bounds { min: V3; max: V3 }
interface Triangle { p: V3; a: V3; b: V3 }
interface Solid extends Bounds { faces?: Triangle[] }
export interface Obstacle extends Bounds { id: string; solids: Solid[] }
const axes = [0, 1, 2] as const
const cross = (a: V3, b: V3): V3 => [
  a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0],
]

function rotate(p: V3, q?: Q4) {
  if (!q) return p
  const axis: V3 = [q[0], q[1], q[2]]
  const normal = cross(axis, p)
  return add(add(p, normal, 2*q[3]), cross(axis, normal), 2)
}

function bounds(points: V3[]): Bounds {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of points) for (const i of axes) {
    min[i] = Math.min(min[i], p[i])
    max[i] = Math.max(max[i], p[i])
  }
  return {min, max}
}

/** Group fixed geometry by part. Rail boxes can bridge the empty space
 * in a bend. Test the actual channel only where the sightline enters it. */
export function obstacles(take: Take) {
  const result: Obstacle[] = []
  for (const part of take.machine.parts) {
    const solids: Solid[] = []
    for (const body of bodies(part)) {
      if (body.motion !== 'fixed') continue
      for (const shape of body.shapes) {
        if (part.kind === 'ramp' && part.profile !== 'straight' && shape.tag !== 'pillar') continue
        const c = add(body.pos, rotate(shape.pos, body.rot), 1)
        const r: V3 = [0,0,0]
        for (const axis of axes) {
          const side: V3 = [0,0,0]
          side[axis] = shape.size[axis]/2
          const v = rotate(rotate(side,shape.rot), body.rot)
          for (const i of axes) r[i] += Math.abs(v[i])
        }
        solids.push({min: sub(c,r), max: add(c,r,1)})
      }
    }
    if (part.kind === 'ramp' && part.profile !== 'straight') {
      const {vertices, indices} = channelGeometry(part)
      const points = Array.from({length: vertices.length/3}, (_,i) =>
        worldPoint(part, [vertices[i*3], vertices[i*3+1], vertices[i*3+2]]))
      for (let i = 0; i < indices.length; i += 48) {
        const group = indices.slice(i,i+48).map(k => points[k])
        const faces: Triangle[] = []
        for (let j = 0; j < group.length; j += 3) {
          const p = group[j]
          faces.push({p, a: sub(group[j+1],p), b: sub(group[j+2],p)})
        }
        solids.push({...bounds(group), faces})
      }
    }
    if (solids.length) result.push({id: part.id, solids, ...bounds(solids.flatMap(s=>[s.min,s.max]))})
  }
  return result
}

function intersects(box: Bounds, start: V3, ray: V3) {
  let near = .00001, far = 1
  for (const i of axes) {
    if (Math.abs(ray[i]) < 1e-8) {
      if (start[i] < box.min[i] || start[i] > box.max[i]) return false
      continue
    }
    const a = (box.min[i] - start[i]) / ray[i], b = (box.max[i] - start[i]) / ray[i]
    near = Math.max(near, Math.min(a,b))
    far = Math.min(far, Math.max(a,b))
    if (far < near) return false
  }
  return true
}

function crosses({p,a,b}: Triangle, start: V3, ray: V3) {
  const normal = cross(ray,b), det = dot(a,normal)
  if (Math.abs(det) < 1e-12) return false
  const delta = sub(start,p)
  const u = dot(delta,normal)/det
  if (u < 0 || u > 1) return false
  const q = cross(delta,a)
  const v = dot(ray,q)/det
  if (v < 0 || u + v > 1) return false
  const t = dot(b,q)/det
  return t > .00001 && t <= 1
}

export function blocked(boxes: Obstacle[], start: V3, end: V3, subject?: string) {
  const ray = sub(end,start)
  return boxes.some(o => o.id !== subject && intersects(o,start,ray) &&
    o.solids.some(s => intersects(s,start,ray) && (!s.faces || s.faces.some(f => crosses(f,start,ray)))))
}
