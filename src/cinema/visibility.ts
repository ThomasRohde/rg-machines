import type { Q4, Take, V3 } from '../model.ts'
import { dressLeads } from '../props/lead.ts'
import { recordedBodies, worldPoint } from '../physics/layout.ts'
import { bellSurface } from '../physics/chime.ts'
import { channelGeometry } from '../physics/profile.ts'
import { add, cross, diff as sub, dot, skinFor } from '../props/skin.ts'

interface Bounds { min: V3; max: V3 }
interface Triangle { p: V3; a: V3; b: V3 }
interface Solid extends Bounds { faces?: Triangle[]; glass?: boolean }
export interface Obstacle extends Bounds { id: string; solids: Solid[] }
const axes = [0, 1, 2] as const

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
  const leads=dressLeads(take.machine.parts)
  for (const part of take.machine.parts) {
    const solids: Solid[] = []
    // An enclosing box on a pitched straight run includes empty air
    // above most of its bed. Trace the section on every profile.
    const ramp = part.kind === 'ramp'
    const guide = ['loop','spiral','tube','funnel','bank','halfpipe'].includes(part.kind)
    for (const body of recordedBodies(part,take)) {
      if (body.motion !== 'fixed') continue
      for (const shape of body.shapes) {
        if (part.kind==='lead') continue
        if (part.kind==='bell'&&(shape.tag==='dome'||shape.tag==='rim')) continue
        if (ramp && shape.tag !== 'pillar' || guide && shape.tag === 'skin') continue
        // Glass blocks the camera body but not the sight line.
        const glass = part.kind === 'switchtrack' && shape.tag === 'cheek' ||
          part.kind === 'tank' && shape.tag === 'wall' || part.kind === 'screw' && shape.tag === 'sleeve' ||
          part.kind === 'lamp' && shape.tag === 'globe' || part.kind === 'reed' && shape.tag === 'glass' ||
          shape.tag === 'clear'
        const c = add(body.pos, rotate(shape.pos, body.rot), 1)
        const r: V3 = [0,0,0]
        for (const axis of axes) {
          const side: V3 = [0,0,0]
          side[axis] = shape.size[axis]/2
          const v = rotate(rotate(side,shape.rot), body.rot)
          for (const i of axes) r[i] += Math.abs(v[i])
        }
        solids.push({min: sub(c,r), max: add(c,r,1), glass})
      }
    }
    // Group triangles by finish. A lens cannot cross an acrylic guard,
    // but it can see a marble through it. Ferrules and plinths stay opaque.
    function surface(points:V3[],indices:number[],glass=false){
      for(let i=0;i<indices.length;i+=48){
        const group=indices.slice(i,i+48).map(k=>points[k])
        const faces:Triangle[]=[]
        for(let j=0;j<group.length;j+=3){
          const p=group[j]
          faces.push({p,a:sub(group[j+1],p),b:sub(group[j+2],p)})
        }
        solids.push({...bounds(group),faces,glass})
      }
    }
    if(ramp||part.kind==='bell'){
      const {vertices,indices}=ramp?channelGeometry(part):bellSurface(part.length,0)
      const points=Array.from({length:vertices.length/3},(_,i)=>
        worldPoint(part,[vertices[i*3],vertices[i*3+1],vertices[i*3+2]]))
      surface(points,Array.from(indices))
    }
    if(guide)for(const {points,indices,coat} of skinFor(part).patches){
      surface(points.map(p=>worldPoint(part,p)),indices,coat==='clear')
    }
    const lead=leads.get(part.id)
    if(lead){
      // A lead can be remote from the part origin, or coiled for storage.
      for(let i=0;i<lead.points.length-1;i+=4){
        const {min,max}=bounds(lead.points.slice(i,i+5))
        const size=i===0||i+5>=lead.points.length?.012:part.width*.5
        const reach:V3=[size,size,size]
        solids.push({min:sub(min,reach),max:add(max,reach)})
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
    o.solids.some(s => !(subject !== undefined && s.glass) && intersects(s,start,ray) && (!s.faces || s.faces.some(f => crosses(f,start,ray)))))
}
