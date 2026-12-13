import type {Machine,V3} from '../src/model'
import {worldPoint} from '../src/physics/layout'
import {channelGeometry} from '../src/physics/profile'

const sub=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

// Test against the triangles the solver uses, independently of the simpler
// boxes in the Director. A visible centre is particularly important on a
// paused first frame, which can fall just before a handoff.
export function railObstruction(machine:Machine) {
  const triangles=machine.parts.filter(p=>p.kind==='ramp').flatMap(p=>{
    const mesh=channelGeometry(p)
    const points=Array.from({length:mesh.vertices.length/3},(_,i)=>worldPoint(p,mesh.vertices.slice(i*3,i*3+3) as V3))
    return Array.from({length:mesh.indices.length/3},(_,i)=>{
      const [a,b,c]=mesh.indices.slice(i*3,i*3+3).map(n=>points[n])
      return {a,e1:sub(b,a),e2:sub(c,a)}
    })
  })
  return (origin:V3,eye:V3)=>{
    const dir=sub(eye,origin)
    // Möller–Trumbore ray test with the segment parameter in (0, 1).
    return triangles.some(({a,e1,e2})=>{
      const h=cross(dir,e2),det=dot(e1,h)
      if(Math.abs(det)<1e-12)return false
      const s=sub(origin,a),u=dot(s,h)/det
      if(u<0 || u>1)return false
      const q=cross(s,e1),v=dot(dir,q)/det
      if(v<0 || v+u>1)return false
      const t=dot(e2,q)/det
      return t>0 && t<1
    })
  }
}
