import { leverStock,pendulumStock } from '../physics/fittings'
import { device, terminal } from '../props/power-layout'
import { engineSeat, railJoin } from '../props/toy-layout'
import { auger, below, lip, port, suction, tankFloor, wet } from '../props/water-layout'
import { clocked, gearProblem, gearing } from '../props/gearing'
import { orbit } from '../props/clock-layout'
import { carriageTop } from '../props/breakfast-layout'
import { flexible } from '../props/cables'
import { springTop, hookHeight } from '../props/wire-layout'
import { throat } from '../props/wish-layout'
import { page } from '../props/pencil-layout'
import { isRail, railPosition } from '../props/turns-layout'
import {isBall} from '../props/rig'
import {isPlayingBody,playingSkin} from '../props/resonators'
import {canopy,dart} from '../props/flight'
import { Box3, Matrix3, Matrix4, Quaternion, Sphere, Triangle, Vector3 } from 'three/webgpu'
import { OBB } from 'three/addons/math/OBB.js'
import { MAX_MOVERS, MAX_PARTS, movers } from './format'
import { mechanisms } from '../catalog/mechanisms'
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

export interface Piece {axis: OBB; tag?:string; sphere?:Sphere; axle?:Vector3; shell?:Part; half:Vector3; box:Box3}
interface Volume { aabb: Box3; pieces: Piece[] }
const boundsCache = new WeakMap<Part, Volume>()
const tolerance = 0.00028
const inverted = new WeakMap<Part,boolean>()
export function volume(p: Part): Volume {
  const cached = boundsCache.get(p)
  if (cached) return cached
  const aabb = new Box3()
  const pieces = bodies(p).flatMap(body => body.shapes.map(shape => {
    const rot = new Quaternion(...body.rot)
    const center = new Vector3(...shape.pos).applyQuaternion(rot).add(new Vector3(...body.pos))
    if (shape.rot) rot.multiply(new Quaternion(...shape.rot))
    const half = new Vector3(...shape.size).multiplyScalar(0.5)
    // A body's rotation moves a sphere's centre, but cannot change its radius.
    // Rotating the enclosing cube would bury a tilted toy below the worktop.
    const mat = new Matrix4()
    if(shape.type!=='sphere') mat.makeRotationFromQuaternion(rot)
    const box=new Box3(half.clone().negate(), half.clone()).applyMatrix4(mat).translate(center)
    aabb.union(box)
    // Keep the true dimensions for seating. Only overlap checks use the inset.
    const axis = new OBB(center, half.clone().addScalar(-tolerance).max(new Vector3(1e-6,1e-6,1e-6)), new Matrix3().setFromMatrix4(mat))
    const round=shape.tag==='roller'||p.kind==='bell'||(p.kind==='pencil'&&shape.tag==='tip')
    const axle=round ? new Vector3(0,1,0).applyQuaternion(rot) : undefined
    const sphere=shape.type==='sphere' ? new Sphere(center,axis.halfSize.x) : undefined
    const shell=p.kind==='glider'||p.kind==='parachute'&&shape.tag==='canopy'||
      isPlayingBody(p,body.motion==='fixed')?p:undefined
    return {axis,half,box,axle,sphere,shell,tag:shape.tag}
  }))
  // A tilted lid stands on its rolled edge. The enclosing disc includes
  // a square corner below that edge, especially near vertical.
  if(p.kind==='lid')aabb.min.y=p.pos[1]
  const value = {aabb,pieces}
  boundsCache.set(p,value)
  return value
}
export function bounds(parts: Part[]) {
  const box = new Box3()
  for (const p of parts) box.union(volume(p).aabb)
  return box
}

// A box enclosing a horizontal cylinder sticks into a sloping bed even at a
// perfect tangency. When the axle parallels an edge, use the actual circular
// section against the other two dimensions. Remain conservative at a skew.
function rollerOverlap(s:Piece,t:Piece) {
  const axis=s.axle!
  const offset=t.axis.center.clone().sub(s.axis.center)
  const axial=Math.abs(offset.dot(axis))
  const radius=s.axis.halfSize.x
  if (t.axle && Math.abs(t.axle.dot(axis))>1-1e-8)
    return axial < s.axis.halfSize.y+t.axis.halfSize.y &&
      offset.lengthSq()-axial**2 < (radius+t.axis.halfSize.x)**2
  if (t.sphere) {
    const end=Math.max(0,axial-s.axis.halfSize.y)
    const side=Math.max(0,Math.sqrt(Math.max(0,offset.lengthSq()-axial**2))-radius)
    return end**2+side**2<t.sphere.radius**2
  }
  const local=offset.applyMatrix3(t.axis.rotation.clone().transpose())
  const direction=axis.clone().applyMatrix3(t.axis.rotation.clone().transpose())
  for(let i=0;i<3;i++) {
    if(Math.abs(direction.getComponent(i))<1-1e-8) continue
    const half=t.axis.halfSize
    if(axial>=half.getComponent(i)+s.axis.halfSize.y) return false
    const clearance=(n:number)=>Math.max(0,Math.abs(local.getComponent(n))-half.getComponent(n))
    return clearance((i+1)%3)**2+clearance((i+2)%3)**2<radius**2
  }
  return s.axis.intersectsOBB(t.axis)
}

// Build the actual shell only after the placement envelopes overlap.
const shells=new WeakMap<Part,ReturnType<typeof canopy>>()
function contactShell(p:Part){
  let mesh=shells.get(p)
  if(!mesh){
    mesh=p.kind==='parachute'?canopy(p):p.kind==='glider'?dart(p).s:playingSkin(p)!
    shells.set(p,mesh)
  }
  return mesh
}

// A box can sit in the well of a bowl or between the legs of a
// triangle. Test a candidate against the actual metal in its own frame.
function metalOverlap(p:Part,other:OBB){
  const pos=new Vector3(...p.pos)
  if(p.kind!=='singingbowl')pos.y+=p.height
  const into=other.rotation.clone().transpose()
  const yaw=new Quaternion(0,Math.sin(p.yaw/2),0,Math.cos(p.yaw/2))
  const bounds=new Box3(other.halfSize.clone().negate(),other.halfSize)
  const {vertices:v,indices:t}=contactShell(p)
  const tri=new Triangle()
  const local=(u:Vector3,i:number)=>u.fromArray(v,i*3).applyQuaternion(yaw)
    .add(pos).sub(other.center).applyMatrix3(into)
  for(let i=0;i<t.length;i+=3){
    local(tri.a,t[i])
    local(tri.b,t[i+1])
    local(tri.c,t[i+2])
    if(bounds.intersectsTriangle(tri))return true
  }
  return false
}

// A sphere may start inside a bowl, beneath the edge of a wing
// or in the opening of a canopy.
function touchesBall(piece:Piece,ball:Sphere){
  if(!piece.axis.intersectsSphere(ball))return false
  const p=piece.shell
  if(!p)return true
  const parts=bodies(p),body=parts.find(b=>b.motion==='hinge')??parts[0]
  const {vertices:v,indices:t}=contactShell(p)
  const at=ball.center.clone().sub(new Vector3(...body.pos)).applyQuaternion(new Quaternion(...body.rot).invert())
  const triangle=new Triangle(),nearest=new Vector3()
  for(let i=0;i<t.length;i+=3){
    triangle.a.fromArray(v,t[i]*3)
    triangle.b.fromArray(v,t[i+1]*3)
    triangle.c.fromArray(v,t[i+2]*3)
    triangle.closestPointToPoint(at,nearest)
    if(nearest.distanceToSquared(at)<ball.radius*ball.radius)return true
  }
  return false
}

export function overlap(a: Part, b: Part) {
  if (flexible(a)&&a.ends?.some(Boolean) || flexible(b)&&b.ends?.some(Boolean)) return false
  const one = volume(a), two = volume(b)
  if (!one.aabb.intersectsBox(two.aabb) ||
    one.aabb.min.y>=two.aabb.max.y || two.aabb.min.y>=one.aabb.max.y) return false
  return one.pieces.some(s => two.pieces.some(t => {
    if (s.axle) return rollerOverlap(s,t)
    if (t.axle) return rollerOverlap(t,s)
    if (s.sphere && t.sphere) return s.sphere.intersectsSphere(t.sphere)
    if (s.sphere) return touchesBall(t,s.sphere)
    if (t.sphere) return touchesBall(s,t.sphere)
    if(!s.axis.intersectsOBB(t.axis))return false
    if(s.shell&&s.shell.kind!=='glider'&&s.shell.kind!=='parachute')return metalOverlap(s.shell,t.axis)
    if(t.shell&&t.shell.kind!=='glider'&&t.shell.kind!=='parachute')return metalOverlap(t.shell,s.axis)
    return true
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

// Some hanging mechanisms reserve travel below their lowest physical piece.
// Their position marker can be below the floor while the piece is resting on it.
export function minimumOriginY(space:Machine['space'],p:Part) {
  return round(minimumY(space)+p.pos[1]-volume(p).aabb.min.y)
}

export function placementProblem(all: Part[], edited?: Set<string>, space: Machine['space']='table', linked=all): string | undefined {
  for (let i=0; i<all.length; i++) {
    const p = all[i]
    if (edited && !edited.has(p.id)) continue
    if (p.kind === 'domino' && p.count > 1 && p.spacing < p.length)
      return 'Domino spacing must be at least one tile thick.'
    if(clocked(p)) {
      const problem=gearProblem(linked,p)
      if(problem)return problem
      if(p.kind==='clockmotor' && p.height<p.length*.558 ||
        p.kind==='rack' && p.height<p.length*.85 ||
        (p.kind==='flywheel'||p.kind==='ratchet'||p.kind==='escapement') && p.height<p.length*.51 ||
        p.kind==='geneva' && p.height<p.length*.32 ||
        p.kind==='crank' && p.height<p.length*.59 ||
        p.kind==='cam' && p.height<p.length*(.51+p.tune!.lift*.005) ||
        p.kind==='spur' && p.height<Math.max(p.length*.62,gearing(p).b*1.21) ||
        p.kind==='bevel' && p.height<p.length*.65 ||
        p.kind==='escapement' && p.height+p.length*.59<p.tune!.swing*.001)
        return 'Raise the axle to give the mechanism room.'
    }
    if(p.kind==='fan' && p.height<p.length*.64 ||
       p.kind==='windsock' && p.height<p.length*1.11 ||
       p.kind==='sailcart' && p.height<p.length*.79 ||
       p.kind==='parachute' && p.height<p.width*1.34)
      return 'Increase the height to clear the moving parts.'
    if(p.kind==='railway' && Math.abs(p.tune!.curve)*Math.PI*.161/180>p.length)
      return 'Lengthen the curve to leave room for the rails and wheels.'
    if(p.kind==='yoyo' && p.tune!.drop*.001+p.length*1.126>p.height)
      return 'Shorten the string or raise the hook so the yo-yo clears the floor.'
    if(p.kind==='cradle' && p.length*2.7>p.height)
      return 'Raise the frame to make room for the suspended balls.'
    if(p.kind==='top' && Math.tan(Math.abs(p.tune!.lean)*Math.PI/180)*p.length>p.height*.953)
      return 'Reduce the starting tilt to balance on the tip.'
    if(p.kind==='trapdoor' && p.height<p.length+.012)return 'Raise the deck so the hatch can swing down.'
    if(p.kind==='trolley' && p.tune!.fall*.001>p.length*.934)return 'Lengthen the cable run or reduce the drop.'
    if(p.kind==='disco' && p.height+1e-12<p.length*.51+.018)return 'Raise the ball to give the mirrors room.'
    if(p.kind==='spotlight' && p.height+1e-12<p.length*.862+.034)return 'Raise the lamp to clear the stand.'
    if(p.kind==='motor' && p.height<p.length*.51+.018)
      return 'Raise the shaft to let the crank turn freely.'
    if(p.kind==='battery' && !Number.isInteger(p.tune!.enabled))return 'Set Power to 0 or 1.'
    if(p.kind==='waterwheel' && p.height<p.length*.665)
      return 'Raise the axle to leave room for the collecting tray.'
    if(p.kind==='stopcock' && p.height<p.length*.998)
      return 'Raise the valve to give its handle clearance.'
    if(p.kind==='siphon' && !Number.isInteger(p.tune!.prime))return 'Set Primed to 0 or 1.'
    if(p.kind==='wateringcan' && p.width>p.length*.957)
      return 'Extend the spout to clear the can.'
    if(p.kind==='gong' && p.height<p.length*1.17 ||
       p.kind==='triangle' && p.height<p.length*.94 ||
       p.kind==='cymbal' && p.height<p.length*.33)
      return 'Increase the stand height to give the instrument clearance.'
    if(p.kind==='castanets' && (p.width>p.length*.784 || p.width<p.length*.416))
      return 'Set the shell width between 42% and 78% of the length to clear the hinge.'
    if(p.kind==='musicbox' && !Number.isInteger(p.tune!.latch))
      return 'Set Start to 0 or 1.'
    if(p.kind==='whisk' && p.height<p.length+p.width*.03)
      return 'Lift the handle so the whisk clears its work surface.'
    if(p.kind==='ladle' && p.height<p.length+p.width*.28)
      return 'Raise the hook so the ladle can swing freely.'
    if(p.kind==='pinwheel' && p.height<p.length*.51)
      return 'Lift the axle above the outer edge of the paper vanes.'
    if(p.kind==='tackle'&&p.height<1.29*p.width)
      return 'Lift the axle to leave room for the travelling block.'
    if((p.kind==='pulley'||p.kind==='drum'||p.kind==='tackle') && p.height<p.width*.66)
      return 'Lift the axle to give the wheel enough clearance.'
    if(p.kind==='springscale' && p.length>p.height*.51)
      return 'Reduce the dial diameter or increase the height of the scale.'
    if(p.kind==='funnel' && p.length<=p.width)
      return 'Make the funnel mouth wider than the outlet.'
    if(p.kind==='spiral' && p.height/p.tune!.turns<p.width*.83)
      return 'Increase the descent or reduce the turns to clear the next lane.'
    if((p.kind==='spiral'||p.kind==='loop'||p.kind==='bank'||p.kind==='halfpipe') && p.length<p.width*1.52)
      return 'Narrow the lane or make the curve larger.'
    if(p.kind==='switchtrack' && p.height<p.length*.17)
      return 'Raise the pivot to clear both ends of the switch.'
    if (p.kind==='ramp') {
      if(p.profile==='switchback' && Math.abs(p.bend)<p.width*1.04)
        return p.name+' needs more space between its turns. Increase the half span.'
      if (!inverted.has(p)) inverted.set(p,channelGeometry(p).folded)
      if (inverted.get(p)) return p.name+' bends too sharply. Reduce its bend or increase its length.'
    }
    if(p.kind==='pendulum' && p.length < p.width*.5 + pendulumStock(p).post*.35)
      return 'Lengthen the pendulum to clear its bearing.'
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
  return !flexible(p) && mechanisms[p.kind].motion!=='dynamic'
}

/** Mounts are fixed by design. Flag visible gaps when someone moves a stand
 * off the board or removes a supporting plinth, shelf or bench. */
export function openMounts(doc:Machine) {
  const supports=doc.parts.filter(p=>p.kind==='support')
  const grounded=(p:Part)=>{
    // A wide stand can overhang the board. Test contact at the base,
    // including the actual feet of a ramp, rather than only its centre.
    const body=volume(p)
    return floors[doc.space].some((surface,i)=>Math.abs(body.aabb.min.y-surface.max.y)<.0005 &&
      body.pieces.some(piece=>piece.axis.intersectsBox3(mounts[doc.space][i])))
  }
  // Brackets can be fastened laterally. Only accept connections back to a
  // grounded member, so a group of floating shelves cannot support itself.
  // A flap stop can be screwed to the sign's fixed footplate. Require
  // a seated plate and actual overlap in plan, never the moving cards.
  const plates=doc.parts.filter(p=>p.kind==='sign'&&grounded(p))
    .flatMap(p=>volume(p).pieces.filter(s=>s.tag==='base'))
  const seated=(p:Part)=>plates.some(plate=>{
    const foot=volume(p).pieces[0]
    if(Math.abs(foot.box.min.y-plate.box.max.y)>=.0005)return false
    const contact=plate.axis.clone()
    contact.halfSize.y+=.0011
    return contact.intersectsOBB(foot.axis)
  })
  const anchored=new Set(supports.filter(p=>grounded(p)||seated(p)))
  const queue=[...anchored]
  for (const support of queue) {
    const region=volume(support).pieces[0].axis.clone()
    region.halfSize.addScalar(.0011)
    for (const q of supports) if (!anchored.has(q) && region.intersectsOBB(volume(q).pieces[0].axis)) {
      anchored.add(q)
      queue.push(q)
    }
  }
  const mounted=(p:Part)=>{
    if(grounded(p)||anchored.has(p))return true
    const [x,y,z]=p.pos
    const probe={...p,pos:[x,y-.001,z] as V3}
    const bottom=volume(p).aabb.min.y
    return queue.some(q=>Math.abs(q.pos[1]+q.height-bottom)<.0005 && overlap(probe,q))
  }
  // A pair of narrow feet can sit on separate supports. Check
  // each shoe, even where one overhangs the edge of the board.
  // A floating pan cannot anchor the stand.
  return doc.parts.filter(p=>{
    if(!fixedMount(p))return false
    if(p.kind!=='screw'&&p.kind!=='wateringcan')return !mounted(p)
    const [x,y,z]=p.pos
    const probe=volume({...p,pos:[x,y-.001,z]})
    const feet=probe.pieces.filter(q=>q.tag==='foot'||q.tag==='shoe')
    return feet.some(f=>{
      if(floors[doc.space].some((surface,i)=>Math.abs(y-surface.max.y)<.0005 &&
        f.axis.intersectsBox3(mounts[doc.space][i])))return false
      return !doc.parts.some(q=>(q.kind==='support'||q.kind==='drain')&&
        Math.abs(q.pos[1]+q.height-y)<.0005&&mounted(q)&&
        volume(q).pieces.some(s=>f.axis.intersectsOBB(s.axis)))
    })
  })
}

const axleNames:Partial<Record<Kind,string>>={roller:'roller',spool:'spool',coin:'coin',rollingpin:'rolling pin'}

export function axleProblem(p:Part,ramp:Part) {
  const name=axleNames[p.kind]
  if(!name)return
  if(ramp.profile!=='straight')return 'A '+name+' needs a straight ramp. Choose Straight or tap a flat surface.'
  // Include both grips when fitting a pin between the rails.
  const span=p.kind==='rollingpin'?Math.max(...bodies(p)[0].shapes.map(s=>2*Math.abs(s.pos[2])+s.size[1])):p.width
  if(span>ramp.width*.79-.001)return 'The '+name+' is too wide for these rails.'
}

export function seatedAtStart(p:Part,ramp:Part) {
  if(!mechanisms[p.kind].rolls || (!isBall(p) && p.yaw!==ramp.yaw)) return false
  const seat=(isRail(ramp)?railPosition:placeOnRamp)(ramp,p.length)
  return Math.hypot(...minus(seat,p.pos))<1e-7
}

function fitBall(p:Part,size:number) {
  if(p.kind==='pingpong'){
    // Scale a thin wall by surface area and keep a valid editable preset.
    const {length,mass}=mechanisms.pingpong.bounds!
    const d=Math.max(length![0],Math.min(length![1],size))
    return {...p,length:d,mass:Math.min(mass![1],Math.max(mass![0],round(p.mass*(d/p.length)**2)))}
  }
  return {...p,length:size,mass:Math.max(.0001,round(p.mass*(size/p.length)**3))}
}

export function onRamp(marble: Part, ramp: Part): Part {
  const ball=fitBall(marble,Math.min(marble.length,ramp.width*.62))
  return {...ball,pos:(isRail(ramp)?railPosition:placeOnRamp)(ramp,ball.length)}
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

export function newPart(kind: Kind, parts: Part[], recipe?: Part, id=uid()) {
  const p = recipe ? {...recipe,id} : makePart(kind,id)
  const name = p.name
  for (let n=2; parts.some(other => other.name === p.name); n++) p.name = name + ' ' + n
  return p
}

export interface Suggestion { part:Part; reason:string; target?:Part; problem?:string }

export function insertionIssue(doc:Machine,p:Part) {
  if (doc.parts.length>=MAX_PARTS) return 'This design already has '+MAX_PARTS+' parts.'
  const parts=[...doc.parts,p]
  if (movers({...doc,parts})>MAX_MOVERS) return 'That would exceed '+MAX_MOVERS+' moving pieces.'
  if (p.pos.some(n=>Math.abs(n)>60) || workSurfaceHeight(doc.space,p.pos[0],p.pos[2])===undefined)
    return 'Choose a work surface.'
  return placementProblem(parts,new Set([p.id]),doc.space)
}

/** A geometric suggestion, never a constraint or evidence that a transfer works. */
export function connection(p:Part,target:Part,adaptive=false):Suggestion | undefined {
  const {kind}=p
  const link=(x:number,y=0)=>({...p,pos:worldPoint(target,[x,y,target.profile==='switchback'?target.bend:0]),yaw:target.yaw})
  const proposal=(part:Part,reason:string):Suggestion=>({part,reason,target})
  const name=target.name
  if(kind==='lead' && device(target)){
    const pos=worldPoint(target,[-.026+p.length*.39,.002,.147])
    return proposal({...p,pos,yaw:target.yaw,ends:[terminal(target,0),null]},'Clip A to the red terminal on '+name+'. Choose B in Wire terminals.')
  }
  if(target.kind==='railway'){
    if(kind==='railway')return proposal(railJoin(p,target),'Continue from the end of '+name+' on the same tangent.')
    if(kind==='locomotive'||kind==='duck')return proposal(engineSeat(p,target),'Wheels seated over the rails of '+name+'.')
  }
  if(kind==='cork' && target.kind==='tank'){
    const fit=proposal(link(0,tankFloor(target)+.0002),'Rest the cork on the tank floor. Add water to lift it.')
    if(p.length>Math.min(target.width,target.length)-2*lip(target)-.0003)
      fit.problem='Use a smaller cork or widen the tank walls.'
    return fit
  }
  if((kind==='siphon'||kind==='screw')&&target.kind==='tank'){
    const start=suction(p)
    // Leave room under the high end of a stock screw for the drain.
    // Moving the intake a little farther into the tank clears its rim.
    let inset=target.length*.287,rise=Math.max(.024,target.height+.018-p.height)
    if(kind==='screw'){
      const {axis:[c,a],rise:y}=auger(p)
      const wall=target.length*.5-lip(target)
      // The inlet's low ring must fit inside the far wall. At the
      // near wall use the vertical intercept of the inclined sleeve.
      inset=Math.min(.313*target.length,wall-(.52*a+.07*c)*p.width-.001)
      const under=y+((wall+inset)*a-.52*p.width)/c
      rise=Math.max(.024,target.height+.001-under,tankFloor(target)+.001)
    }
    const fit=proposal({...link((kind==='screw'?inset:-inset)+start[0],rise),yaw:target.yaw+Math.PI},'Intake inside '+name+' with its outlet beyond the rim.')
    if(kind==='screw'&&(inset<=0||target.width-2*lip(target)<1.04*p.width))
      fit.problem='Widen the tank to fit the pickup ring.'
    else if(start[1]+rise>=target.height)
      fit.problem='Lower the intake or choose a taller tank.'
    return fit
  }
  if(kind==='drain'&&target.kind==='screw'){
    const [x]=port(target)
    const centre=Math.min(x+.32*p.length,.45*target.length+.178*p.length)
    const fit=proposal(link(centre,-p.height),'Seat both feet on the drain with the outlet above the grate.')
    if(fit.part.pos[1]<-.0001)fit.problem='Lift '+name+' enough to fit the drain beneath the feet.'
    else if(p.width<target.width*1.14)fit.problem='Widen the drain to support both feet.'
    return fit
  }
  if(wet(p)&&wet(target)&&target.kind!=='drain'){
    const dx=p.kind==='waterwheel'?-.317*p.length:p.kind==='gutter'?-.38*p.length:0
    const top=below({...p,yaw:0,pos:[0,0,0]},dx,0)
    if(top){
      const [x,y]=port(target)
      const fit=proposal(link(x-dx,y-top.y-.043),'Under the outlet of '+name+'. Leave space for the falling stream.')
      if(fit.part.pos[1]<0)fit.problem='Lift '+name+' by at least '+Math.ceil(-fit.part.pos[1]*1000)+' mm for this part.'
      return fit
    }
  }
  const ballName=kind==='pingpong'?'ball':'marble'
  if(isBall(p) && target.kind==='geneva'){
    const {feedX,diameter,depth}=orbit(target)
    const fit=proposal(link(feedX,target.height-depth*.5+.0001),'In the first pocket. Match the '+ballName+' to the opening.')
    if(adaptive)fit.part=kind==='pingpong'?fitBall(fit.part,diameter):{...fit.part,length:diameter,mass:.017*(diameter/.026)**3}
    if(Math.abs(fit.part.length-diameter)>.001) fit.problem='Use a '+(diameter*1000).toFixed(1)+' mm '+ballName+' to fit this pocket.'
    return fit
  }
  if(kind==='toast' && target.kind==='toaster'){
    const fit=proposal(link(0,carriageTop(target)+.0001),'On the toaster carriage.')
    if(p.length>target.length*.398 || p.width>target.width*.82)fit.problem='Try a thinner or narrower slice to fit this slot.'
    return fit
  }
  if(['egg','ice','marble','pingpong','coin'].includes(kind)&&['mug','spinner','ladle'].includes(target.kind)){
    const drop=target.height-(target.kind==='ladle'?target.length:0)
    const fit=proposal(link(0,drop+.041),'Drop into '+name+'.')
    const clear=target.kind==='ladle'?target.width*.57:target.length*.85
    const span=kind==='egg'?Math.max(p.height,p.length):kind==='ice'?p.length*Math.SQRT2
      :kind==='coin'?Math.hypot(p.length,p.width):p.length
    if(target.kind==='spinner'&&span<=target.length*.323)
      return proposal({...p,pos:worldPoint(target,[.183*target.length,drop+.041,.183*target.length])},'Drop beside the spindle of '+name+'.')
    if(span>clear)fit.problem='Widen the opening or try a smaller object.'
    return fit
  }
  if(kind==='weight'||isBall(p)){
    if(target.kind==='spring')return proposal(link(0,springTop(target)+target.height*.049+.0002),'Resting on the spring plate.')
    if(target.kind==='trampoline')return proposal(link(0,target.height+.181),'Ready to bounce on '+name+'.')
    if(target.kind==='basket'){
      const drop=worldPoint(target,[0,hookHeight(target)+.044,-target.width*.217])
      const fit=proposal({...p,pos:drop},'Drop beside the crossbar of '+name+'.')
      if(p.length>target.width*.367||p.length>target.length*.79)fit.problem='Try a smaller load to clear the basket handle.'
      return fit
    }
  }
  if(isBall(p) && isRail(target)){
    const part=adaptive?onRamp(p,target):{...p,pos:railPosition(target,p.length)}
    const fit=proposal(part,'Seated on the upper end of '+name+'.')
    if(part.length>=target.width*.89)fit.problem='Choose a smaller '+ballName+' to fit between the rails.'
    return fit
  }
  if(isBall(p) && ['tube','funnel','pegboard','switchtrack'].includes(target.kind)){
    const offset=target.kind==='pegboard'?target.length*.067:target.kind==='funnel'?target.length*.21:0
    const fit=proposal(link(offset,target.height*(target.kind==='switchtrack'?2.08:1.04)),'Ready to drop into '+name+'.')
    const clear=target.kind==='tube'?target.length:target.kind==='pegboard'?Math.min(target.width*.91,target.length*.144):target.width*.92
    if(p.length>=clear)fit.problem='This '+ballName+' may get stuck. Choose one smaller than '+Math.floor(clear*1000)+' mm.'
    return fit
  }
  if (target.kind==='book' && mechanisms[kind].rolls) {
    const {onPage}=page(target)
    const r=p.length/2
    const here=onPage((target.angle>0?.36:-.36)*target.length,r+.0005)
    here[1]-=bodies(p)[0].pos[1]-p.pos[1]
    return proposal({...p,yaw:target.yaw,pos:worldPoint(target,here)},'Balanced on the upper page of '+name+'.')
  }
  if (target.kind==='bellows' && (kind==='candle' || kind==='pinwheel' || kind==='blower')) {
    const reach=target.length*.74+.12+(kind==='blower'?p.length*.28:0)
    const aim=target.height*.32+.12*.12
    const match=proposal(link(reach),'In the air path from '+name+'.')
    const offset=Math.abs(aim-p.height)
    if(offset>throat(target)+.25*.12)
      match.problem='Adjust the height to about '+Math.round(aim*1000)+' mm to meet the puff.'
    return match
  }
  if (target.kind==='ramp') {
    if (axleNames[kind]) {
      const part={...p,pos:placeOnRamp(target,p.length),yaw:target.yaw}
      const fit=proposal(part,'Axle across the rails of '+name+'.')
      const problem=axleProblem(p,target)
      if(problem)fit.problem=problem
      return fit
    }
    if (isBall(p)) {
      const part=adaptive ? onRamp(p,target) : {...p,pos:placeOnRamp(target,p.length)}
      return proposal(part,'Seated at the top of '+name+'.')
    }
    if (kind==='domino') {
      const placed=link(target.length/2+.026)
      placed.yaw+=Math.PI/10
      return proposal(placed,'First tile faces the exit of '+name+'.')
    }
    if (kind==='chime') return proposal(link(target.length/2+p.length*.5+.032),'Bar across the exit of '+name+'.')
    if (kind==='bell') return proposal(link(target.length/2+p.length*.65),'Aligned with the exit of '+name+'.')
  }
  if (target.kind==='domino') {
    const end=(target.count-1)*target.spacing
    if (kind==='lever') return proposal(link(end+p.length/2+target.height*4/9),'Short gap after the last tile of '+name+'.')
    if (kind==='chime') return proposal(link(end+.03+p.length*.5),'Bar in the path of the final tile of '+name+'.')
    if (kind==='bell') return proposal(link(end+.028+p.length*.5),'Aligned with the last tile of '+name+'.')
  }
  if (target.kind==='lever' && kind==='pendulum') {
    const part=link(target.length/2+p.width/4)
    if (adaptive) {
      // The everyday shelf suggests the original light maple striker.
      const top=target.height+leverStock(target).thickness/2
      part.height=Math.round((top+.008+p.width/2+p.length)*1000)/1000
      part.material='maple'
      part.mass=.014
    }
    return proposal(part,'Bob beside the rising end of '+name+'.')
  }
  if (target.kind==='pendulum' && kind==='bell'){
    // Clear the corner of the foot and the bob at rest. The shell
    // recedes above the rim, so a fixed gap can miss a short swing.
    const base=pendulumStock(target).fixed.find(s=>s.tag==='base')!
    const dz=Math.abs(base.pos[2])-base.size[2]/2
    const radius=target.width/2
    let x=base.size[0]/2+Math.sqrt(Math.max(0,(p.length/2)**2-dz*dz))
    for(const s of bodies(p)[0].shapes){
      const dy=Math.max(0,Math.abs(s.pos[1]-(target.height-target.length))-s.size[1]/2)
      if(dy<radius)x=Math.max(x,s.size[0]/2+Math.sqrt(radius**2-dy**2))
    }
    return proposal(link(x+.00065),'Beside the swing path of '+name+'.')
  }
  if (target.kind==='support' && !adaptive)
    return proposal(link(0,target.height),'Centered on top of '+name+'.')
}

/** Clicking a familiar part retains the eight original shelf suggestions.
 * Explicit presets keep every authored dimension, including on narrow tracks. */
export function suggest(doc:Machine,p:Part,selected?:Part,origin?:V3,snap=true,adaptive=false,preview=false):Suggestion {
  const all=doc.parts, kind=p.kind
  if (snap) {
    const last=(k:Kind)=>selected?.kind===k ? selected : all.findLast(q=>q.kind===k)
    const targets=[selected,last('domino'),last('ramp')]
    for (const target of new Set(targets)) {
      if (!target || (target!==selected && !['bell','chime','domino','marble','roller'].includes(kind))) continue
      const plan=connection(p,target,adaptive)
      if (!plan) continue
      const problem=plan.problem ?? insertionIssue(doc,plan.part)
      if (!problem || (preview && target===selected)) return {...plan,problem}
    }
  }
  const part=freePosition(doc,p,origin)
  return {part,problem:insertionIssue(doc,part),reason:doc.space==='room'?'Clear space near the center of the view.':'Clear space on the work surface.'}
}

export function suggestedPart(doc: Machine, kind: Kind, selected?: Part, origin?: V3, snap=true, recipe?: Part): Part {
  return suggest(doc,newPart(kind,doc.parts,recipe),selected,origin,snap,!recipe).part
}

function freePosition(doc:Machine,p:Part,origin?:V3):Part {
  const all=doc.parts,kind=p.kind
  const centre: V3 = origin ?? [0,0,0]
  if (all.length === 0 && kind === 'ramp') return {...p, pos:[-0.25,0,0]}
  const size = doc.space === 'room' ? 0.22 : 0.066
  for (let i = 0; i <= 100; i++) {
    const x = round(centre[0] + Math.cos(i * 2.39996)*Math.sqrt(i)*size)
    const z = round(centre[2] + Math.sin(i * 2.39996)*Math.sqrt(i)*size*0.46)
    const next = {...p,pos:[x,supportTop(all,x,z,doc.space),z] as V3}
    if (workSurfaceHeight(doc.space,x,z)!==undefined && !placementProblem([...all,next],new Set([next.id]),doc.space)) return next
  }
  return {...p,pos:[centre[0],supportTop(all,centre[0],centre[2],doc.space),centre[2]]}
}
