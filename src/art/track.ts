import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three/webgpu'
import type { BodySpec, Part, Q4, V3 } from '../model.ts'
import { rampPath, rampSection, rampTenon } from '../physics/layout.ts'
import { Build, front } from './craft.ts'

interface Frame {
  p: Vector3
  side: Vector3
  up: Vector3
  distance: number
}

/**
 * Sweep three pieces of laminated stock continuously through the centres
 * of the segmented colliders. Keep each cross section level side-to-side.
 */
function frames(part: Part): Frame[] {
  const path = rampPath(part).map(p => new Vector3(...p))
  let distance = 0
  return path.map((p,i) => {
    const prev = path[Math.max(0,i-1)], next = path[Math.min(i+1,path.length-1)]
    const t = new Vector3().subVectors(next,prev).normalize()
    const side = new Vector3(-t.z,0,t.x).normalize()
    distance += prev.distanceTo(p)
    return {p, distance, side, up: side.clone().cross(t)}
  })
}

function extrusion(path: Frame[], y: number, z: number, h: number, d: number) {
  const r = .22 * Math.min(h,d)
  const halfY = h/2-r, halfZ = d/2-r
  const loop: [number,number,number,number,number][] = []
  let v = 0
  for (let k=0; k<4; k++) {
    for (let i=0; i<=3; i++) {
      const t = Math.PI*.5*(k+i/3), c = Math.cos(t), s = Math.sin(t)
      const u1 = halfY * (k===0 || k===3 ? 1 : -1) + c*r
      const u2 = halfZ * (k===0 || k===1 ? 1 : -1) + s*r
      const prev = loop.at(-1)
      if (prev) v += Math.hypot(u1-prev[0],u2-prev[1])
      loop.push([u1,u2,c,s,v])
    }
  }
  loop.push([...loop[0].slice(0,4),v+halfZ*2] as typeof loop[number])
  const vertices: number[] = [], normals: number[] = [], uv: number[] = [], ix: number[] = []
  const stride = loop.length
  const pt = new Vector3()
  for (let i=0; i<path.length; i++) {
    const {p,up,side,distance} = path[i]
    for (const [j,[dy,dz,c,s,v]] of loop.entries()) {
      vertices.push(...pt.copy(p).addScaledVector(up,y+dy).addScaledVector(side,z+dz).toArray())
      normals.push(...pt.copy(up).multiplyScalar(c).addScaledVector(side,s).toArray())
      uv.push(distance/.64, (v+z)/.16)
      const a = i * stride + j
      if (i>0 && j<stride-1) ix.push(a-stride,a-stride+1,a, a,a-stride+1,a+1)
    }
  }
  for (const end of [-1,1]) {
    const {p,up,side} = path[end < 0 ? 0 : path.length-1]
    const normal = new Vector3().crossVectors(up,side).multiplyScalar(end)
    const start = vertices.length/3
    for (const [dy,dz] of loop) {
      vertices.push(...pt.copy(p).addScaledVector(up,y+dy).addScaledVector(side,z+dz).toArray())
      normals.push(...normal.toArray())
      uv.push((z+dz)/.26,dy/.12)
    }
    for (let i=1; i<stride-2; i++) {
      if (end > 0) ix.push(start,start+i,start+i+1)
      else ix.push(start,start+i+1,start+i)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('normal',new Float32BufferAttribute(normals,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setIndex(ix)
  return geo
}

export function ramp(build: Build, part: Part, body: BodySpec) {
  const path = frames(part)
  const {thickness,rail,wall} = rampSection(part)
  const w = part.width, material = part.material==='maple' && part.length>1 ? 'birch' : part.material
  build.add(extrusion(path,-thickness/2,0,thickness,w-rail*1.72),material)
  for (const sign of [-1,1]) {
    build.add(extrusion(path,(wall-thickness)/2,sign*(w-rail)*.5,wall+thickness,rail),material)
  }
  const up = new Vector3(0,1,0)
  for (const s of body.shapes) {
    if (s.tag !== 'pillar') continue
    const [x,y,z] = s.pos, [a,b,d] = s.size
    const closest = path.reduce((index,f,i)=>Math.hypot(f.p.x-x,f.p.z-z)<Math.hypot(path[index].p.x-x,path[index].p.z-z)?i:index,0)
    const frame = path[closest]
    const radius=Math.min(w*.032,a*.16,b*.14)
    build.at([x,0,z],s.rot,()=>{
      const tenon=rampTenon(s,thickness)
      build.box([a,b+tenon,d],[0,y+tenon*.5,0],material,radius)
      if (b < w*.43) return
      const foot = Math.min(w*.12, b*.13,a*.6)
      build.box([a*1.15,foot,d*1.1],[0,foot/2,0], 'maple', foot*.17)
      build.box([a*1.03,foot*.35,d*1.03],[0,foot,0], 'brass',foot*.08,1)
      build.screw([0,b-w*.18,d/2],Math.min(w*.061,a*.32),front)
    })
    if (b < w*.43) continue
    for (const sign of [-1,1]) {
      const center = frame.p.clone().addScaledVector(frame.up,wall*.42)
      const normal = frame.side.clone().multiplyScalar(sign)
      const position = center.addScaledVector(normal,w*.5).toArray() as V3
      const rotation = new Quaternion().setFromUnitVectors(up,normal).toArray() as Q4
      build.screw(position,w*.057,rotation)
    }
  }
}
