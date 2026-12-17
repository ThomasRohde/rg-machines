import { Box3, Vector3 } from 'three/webgpu'
import { OBB } from 'three/addons/math/OBB.js'
import type { Machine, Part } from '../model'
import { tableBoard, tableBench, tableFloor, roomFloor, workshopSurfaces } from '../physics/surfaces'
import { flexible } from '../props/cables'
import { placementProblem, round, translate, units, volume, type Piece } from './placement'

// Sweep the editor's solid pieces along -Y. A single ray through the pivot
// misses feet, and testing just the final pose can tunnel through thin shelves.
const epsilon=1e-9
const bases=new WeakMap<Piece,Vector3[]>()
function basis(p:Piece) {
  let axes=bases.get(p)
  if (!axes) {
    const x=new Vector3(),y=new Vector3(),z=new Vector3()
    p.axis.rotation.extractBasis(x,y,z)
    axes=[x,y,z]
    bases.set(p,axes)
  }
  return axes
}

function radius(p:Piece,axis:Vector3) {
  const [x,y,z]=basis(p)
  return Math.abs(x.dot(axis))*p.half.x+Math.abs(y.dot(axis))*p.half.y+Math.abs(z.dot(axis))*p.half.z
}

// The two boxes must overlap on all 15 separating axes at the same time.
// Parallel, flush sides can slide past one another without landing.
function boxes(a:Piece,b:Piece,d:Vector3) {
  let enter=0,exit=Infinity
  const test=(axis:Vector3)=>{
    const r=radius(a,axis)+radius(b,axis)
    const offset=d.dot(axis)
    if (Math.abs(axis.y)<epsilon) return Math.abs(offset)<r-epsilon
    const centre=offset/axis.y,span=r/Math.abs(axis.y)
    enter=Math.max(enter,centre-span)
    exit=Math.min(exit,centre+span)
    return enter<exit-epsilon
  }
  const first=basis(a),second=basis(b)
  if (!first.every(test) || !second.every(test)) return Infinity
  const cross=new Vector3()
  for (const x of first) for (const y of second) {
    cross.crossVectors(x,y)
    if (cross.lengthSq()>epsilon*epsilon && !test(cross.normalize())) return Infinity
  }
  return enter
}

// Distance to a convex box along a line is convex. Advance to its tangent
// plane at each step, using the true radius at edges and on sloping beds.
function ballBox(d:Vector3,box:Piece,r:number,skip=-1) {
  const axes=basis(box)
  let t=0
  for (let step=0;step<40;step++) {
    let squared=0,approach=0
    for (let i=0;i<3;i++) {
      if (i===skip) continue
      const axis=axes[i],x=d.dot(axis)-t*axis.y,h=box.half.getComponent(i)
      const gap=x-Math.max(-h,Math.min(x,h))
      squared+=gap*gap
      approach+=gap*axis.y
    }
    if (approach<=1e-14) return Infinity
    const length=Math.sqrt(squared)
    const advance=(length-r)*length/approach
    if (advance<epsilon) return t
    t+=advance
  }
  return Infinity
}

function contact(a:Piece,b:Piece) {
  const d=a.axis.center.clone().sub(b.axis.center)
  const roller=a.axle ? a : b.axle ? b : undefined
  const ball=a.sphere ? a : b.sphere ? b : undefined
  if (roller) {
    const other=roller===a ? b : a
    const axle=roller.axle!,along=Math.abs(d.dot(axle))
    // An upright drum lands on its flat end. A horizontal rolling pin
    // instead approaches the surface with its curved side.
    if (Math.abs(axle.y)>1-1e-8) {
      const r=roller.half.x,side=Math.hypot(d.x,d.z)
      if (other.sphere) {
        const edge=Math.max(0,side-r)
        if(edge>=other.half.x-epsilon)return Infinity
        return d.y-roller.half.y-Math.sqrt(other.half.x**2-edge**2)
      }
      if (other.axle && Math.abs(other.axle.y)>1-1e-8)
        return side<r+other.half.x-epsilon ? d.y-roller.half.y-other.half.y : Infinity
      const axes=basis(other)
      const vertical=axes.findIndex(axis=>Math.abs(axis.y)>1-1e-8)
      if (vertical===-1) return boxes(a,b,d)
      let gap=0
      for(const [i,axis] of axes.entries())if(i!==vertical)
        gap+=Math.max(0,Math.abs(d.dot(axis))-other.half.getComponent(i))**2
      return gap<(r-epsilon)**2 ? d.y-roller.half.y-other.half.getComponent(vertical) : Infinity
    }
    if (other.sphere || (other.axle && Math.abs(other.axle.dot(axle))>1-1e-8)) {
      if (along>=roller.half.y+other.half.y-epsilon) return Infinity
      const end=other.sphere ? Math.max(0,along-roller.half.y) : 0
      const r=roller.half.x+Math.sqrt(other.half.x**2-end**2)
      const side=d.x*axle.z-d.z*axle.x
      if (Math.abs(side)>=r-epsilon || d.y<0) return Infinity
      return d.y-Math.sqrt(r*r-side*side)
    }
    const parallel=basis(other).findIndex(axis=>Math.abs(axis.dot(axle))>1-1e-8)
    if (parallel!==-1) {
      if (along>=roller.half.y+other.half.getComponent(parallel)-epsilon) return Infinity
      return ballBox(d,other,roller.half.x,parallel)
    }
    // At a skew use the same conservative envelope as the placement check.
  } else if (a.sphere && b.sphere) {
    const r=a.half.x+b.half.x,side=d.x*d.x+d.z*d.z
    if (side>=r*r || d.y<0) return Infinity
    return d.y-Math.sqrt(r*r-side)
  } else if (ball) return ballBox(d,ball===a ? b : a,ball.half.x)
  return boxes(a,b,d)
}

function surfaces(space:Machine['space']) {
  return workshopSurfaces(space).map(s=>{
    const centre=new Vector3(...s.pos),size=new Vector3(...s.size)
    const box=new Box3().setFromCenterAndSize(centre,size),half=size.multiplyScalar(.5)
    const name=s===tableBoard ? 'the board' : s===tableBench ? 'the workbench' :
      s===roomFloor || s===tableFloor ? 'the floor' : 'the table frame'
    return {name,aabb:box,pieces:[{box,half,axis:new OBB(centre,half)}]}
  })
}
const furniture={table:surfaces('table'),room:surfaces('room')}

function reachable(a:Box3,b:Box3,limit:number) {
  return a.min.y-b.max.y<limit && a.max.y>b.min.y+epsilon &&
    a.min.x<b.max.x-epsilon && a.max.x>b.min.x+epsilon &&
    a.min.z<b.max.z-epsilon && a.max.z>b.min.z+epsilon
}

const solid=(p:Part)=>!(flexible(p) && p.ends?.some(Boolean))
export type Landing = {parts:Part[]; distance:number; surface:string} | {problem:string; resting?:boolean}

/** Works on an existing selection or an uncommitted placement preview.
 * The first piece to touch limits the translation of the entire selection. */
export function dropToSurface(doc:Machine,parts:Part[]):Landing {
  const moving=parts.filter(solid)
  if (!moving.length) return {problem:parts.length ? 'Move the attached parts to lower this connection.' : 'Select a part to drop.'}
  const ids=new Set(parts.map(p=>p.id))
  const rest=doc.parts.filter(p=>!ids.has(p.id))
  // Never "escape" an overlap by passing through the rest of the obstruction.
  const invalid=placementProblem([...rest,...parts],ids,doc.space)
  if (invalid) return {problem:invalid}
  const targets=[...furniture[doc.space],...rest.filter(solid).map(p=>({name:p.name,...volume(p)}))]
  let distance=Infinity,surface=''
  for (const p of moving) {
    const body=volume(p)
    for (const target of targets) {
      if (!reachable(body.aabb,target.aabb,distance)) continue
      for (const a of body.pieces) for (const b of target.pieces) {
        if (!reachable(a.box,b.box,distance)) continue
        // A tilted rim's envelope can touch before its rolled edge.
        // No contact is possible above the swept part's actual base.
        const gap=Math.max(contact(a,b),body.aabb.min.y-target.aabb.max.y)
        if (gap<distance) {distance=gap;surface=target.name}
      }
    }
  }
  if (!Number.isFinite(distance)) return {problem:'No surface below. Move over a work surface or support.'}
  if (distance<epsilon) return {problem:'Already touching '+surface+'.',resting:true}
  const landed=translate(parts,[0,-distance,0])
  const problem=placementProblem([...rest,...landed],ids,doc.space)
  if (problem) return {problem}
  return {parts:landed,distance:round(distance),surface}
}

export function landingMessage(result:Landing) {
  return 'problem' in result ? result.problem : 'Dropped '+units(result.distance)+' onto '+result.surface+'.'
}
