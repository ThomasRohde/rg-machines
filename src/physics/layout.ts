import { chimeShapes } from './chime.ts'
import { pencilLayout } from '../props/pencil-layout.ts'
import { pencil } from '../props/pencil.ts'
import { turnsLayout } from '../props/turns-layout.ts'
import { turns } from '../props/turns.ts'
import { wireLayout } from '../props/wire-layout.ts'
import { wire } from '../props/wire.ts'
import { breakfastLayout } from '../props/breakfast-layout.ts'
import { breakfast } from '../props/breakfast.ts'
import { clockLayout } from '../props/clock-layout.ts'
import { clock } from '../props/clock.ts'
import { windLayout } from '../props/wind-layout.ts'
import { wind } from '../props/wind.ts'
import { musicLayout } from '../props/music-layout.ts'
import { music } from '../props/music.ts'
import { waterLayout } from '../props/water-layout.ts'
import { water } from '../props/water.ts'
import { toyLayout } from '../props/toy-layout.ts'
import { toy } from '../props/toy.ts'
import { powerLayout } from '../props/power-layout.ts'
import { power } from '../props/power.ts'
import { curtainLayout } from '../props/curtain-layout.ts'
import { curtain } from '../props/curtain.ts'
import { wishLayout } from '../props/wish-layout.ts'
import type { BodySpec, Part, Q4, Shape, V3 } from '../model.ts'

export { makePart } from '../catalog/mechanisms.ts'

function orient(yaw: number, tilt = 0): Q4 {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
  const cz = Math.cos(tilt / 2), sz = Math.sin(tilt / 2)
  return [sy * sz, sy * cz, cy * sz, cy * cz]
}

export function worldPoint(p: Part, [x, y, z]: V3): V3 {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  return [p.pos[0] + x*c + z*s, p.pos[1] + y, p.pos[2] + z*c - x*s]
}

export function rampSection(p: Part) {
  return {thickness: p.width * 0.16, rail: p.width * 0.105, wall: p.width * (p.profile==='switchback'?.265:.36)}
}

// Arc-length parameterization keeps a constant downhill grade through both
// bends. A signed span reflects the channel without altering its pitch.
function switchback(p: Part,t:number):V3 {
  const u=p.length*.18
  const a=p.length*.5+u, middle=2*u
  const radius=Math.max(.0001,Math.abs(p.bend)/2)
  const arc=Math.PI*radius
  let d=t*(2*(a+arc)+middle)
  const sign=p.bend<0 ? -1 : 1
  const height=rampSection(p).thickness+p.height*(1-t)
  if(d<a) return [d-p.length*.5,height,-2*radius*sign]
  d-=a
  if(d<arc) return [u+radius*Math.sin(d/radius),height,-sign*radius*(1+Math.cos(d/radius))]
  d-=arc
  if(d<middle) return [u-d,height,0]
  d-=middle
  if(d<arc) return [-u-radius*Math.sin(d/radius),height,sign*radius*(1-Math.cos(d/radius))]
  return [d-arc-u,height,2*radius*sign]
}

/** Smooth S with zero lateral slope at both ends and a shallow start. */
function rampPoint(p: Part, t: number): V3 {
  if (p.profile==='straight') return [(t-.5)*p.length,rampSection(p).thickness+p.height*(1-t),0]
  if (p.profile==='switchback') return switchback(p,t)
  const a = 2*Math.PI*t, t1 = 1-t
  return [
    (t - 0.5) * p.length,
    rampSection(p).thickness + p.height * t1 * (1 + t - t*t),
    p.bend * (Math.sin(a)-Math.sin(2*a)*0.5) * 4/(3*Math.sqrt(3)),
  ]
}

export function rampPath(p: Part): V3[] {
  const n = p.profile==='switchback' ? 152 : Math.min(96, Math.max(p.bend ? 44 : 16, Math.ceil(p.length / p.width * 1.5)))
  return Array.from({length: n+1}, (_,i) => rampPoint(p, i/n))
}

/** A marble sits normal to the tangent plane. Return the bottom centre, as in Part.pos. */
export function placeOnRamp(p: Part, diameter: number, u = 0.08): V3 {
  const a = rampPoint(p, u), b = rampPoint(p, u + 0.0001)
  const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2]
  const len=Math.hypot(dx,dz), pitch=Math.atan2(dy,len), r=diameter*0.5
  const offset=-Math.sin(pitch)*r
  return worldPoint(p, [
    a[0]+offset*dx/len, a[1]+(Math.cos(pitch)-1)*r+0.0003, a[2]+offset*dz/len,
  ])
}

function box(tag: string, size: V3, pos: V3, rot?: Q4): Shape {
  return {type:'box', tag, size, pos, rot}
}
function cylinder(tag: string, diameter: number, height: number, pos: V3, rot?: Q4): Shape {
  return {type:'cylinder', tag, size:[diameter,height,diameter], pos, rot}
}
function sphere(tag: string, diameter: number, pos: V3): Shape {
  return {type:'sphere', tag, size:[diameter,diameter,diameter], pos}
}

// The hidden head on shallow uprights enters the board as a tenon.
const insertion=.36
export const rampTenon=(s:Shape,thickness:number)=>s.rot?0:thickness*insertion

function rampShapes(p: Part): Shape[] {
  const straight=p.profile==='straight'
  // A single, unbroken contact face avoids triangle seams under the roller.
  const path = straight ? [rampPoint(p,0),rampPoint(p,1)] : rampPath(p), shapes: Shape[] = []
  const {thickness, rail, wall} = rampSection(p)
  for (let i=1; i<path.length; i++) {
    const [x,y,z] = path[i-1], [xx,yy,zz] = path[i]
    const dx = xx-x, dy = yy-y, dz = zz-z
    const l = Math.hypot(dx,dz), span = Math.hypot(dx,dy,dz)
    const rot = orient(-Math.atan2(dz,dx), Math.atan2(dy,l))
    const mx = x+dx/2, my = y+dy/2, mz = z+dz/2
    shapes.push(box('bed', [straight ? span : span + 0.0004,thickness,p.width], [
      mx + dx/l*dy/span*thickness/2, my-l/span*thickness/2, mz+dz/l*dy/span*thickness/2,
    ], rot))
    for (const sign of [-1,1]) {
      const o = sign * (p.width-rail)/2
      if (straight) {
        const half=(wall-thickness)*.5
        shapes.push(box('rail',[span,wall+thickness,rail],[mx-dy/span*half,my+l/span*half,mz+o],rot))
        continue
      }
      shapes.push(box('rail', [span*1.25,wall+thickness,rail], [
        mx - dz/l*o, my+(wall-thickness)/2, mz+dx/l*o,
      ], rot))
    }
  }
  // Cut the uprights to the pitched underside. A full-width block square
  // to the room used to emerge through the running face of steep chutes.
  const stations=straight?rampPath(p):path
  const count = p.profile==='switchback' ? 7 : Math.max(2,Math.min(10, Math.ceil(p.length/0.18)))
  const clearance=((1-insertion)*p.length-.18*p.width/thickness*p.height)/Math.hypot(p.length,p.height)
  for (let i=0;i<count;i++) {
    // Do not perturb the existing contact graph on shallow, narrow
    // straight runs. Their stock feet already clear both the face and the
    // adjacent post. Moving these boxes can change the solver pair order.
    if(straight && clearance>=.2 && p.width*.42<=p.length/count*.72){
      const [x,y,z]=rampPoint(p,(i+.25)/count),h=y-thickness
      if(h>.001)shapes.push(box('pillar',[p.width*.36,h,p.width*.76],[x,h/2,z]))
      continue
    }
    const k=Math.round((i+.25)*(stations.length-1)/count)
    const [x,y,z]=stations[k],prev=stations[k-1],next=stations[k+1]
    const dx=next[0]-prev[0],dy=next[1]-prev[1],dz=next[2]-prev[2]
    const run=Math.hypot(dx,dz),span=Math.hypot(run,dy)
    const depth=thickness*.76
    // At most .18 of the board thickness across each half of the head.
    const a=Math.min(p.width*.32,p.length/count*.52,.36*thickness*span/Math.max(1e-10,Math.abs(dy)))
    const h=y-depth*run/span
    if(y-thickness>.001) shapes.push(box('pillar',[a,h,p.width*.686],
      [x+depth*dy/span*dx/run,h/2,z+depth*dy/span*dz/run],orient(-Math.atan2(dz,dx))))
  }
  return shapes
}

/** Motion keys are stable across edits, including increases in domino count. */
export function bodies(p: Part): BodySpec[] {
  if(Object.hasOwn(curtain,p.kind))return curtainLayout(p)
  if(Object.hasOwn(power,p.kind))return powerLayout(p)
  if(Object.hasOwn(toy,p.kind))return toyLayout(p)
  if(Object.hasOwn(water,p.kind))return waterLayout(p)
  if(Object.hasOwn(music,p.kind))return musicLayout(p)
  if(Object.hasOwn(wind,p.kind))return windLayout(p)
  if(Object.hasOwn(clock,p.kind))return clockLayout(p)
  if(Object.hasOwn(breakfast,p.kind))return breakfastLayout(p)
  if(Object.hasOwn(wire,p.kind))return wireLayout(p)
  if(Object.hasOwn(turns,p.kind))return turnsLayout(p)
  const {length:l, height:h, width:w} = p
  const fixed = (...shapes: Shape[]): BodySpec => ({
    key: p.id+':base', partId: p.id, pos:[...p.pos], rot:orient(p.yaw), motion:'fixed', shapes,
  })
  const moving = (centre: V3, shape: Shape, i=0): BodySpec => ({
    key: p.id+':'+i, partId:p.id, pos:worldPoint(p,centre), rot:orient(p.yaw), motion:'dynamic', shapes:[shape],
  })
  const hinged = (axle: V3, shapes: Shape[]): BodySpec => {
    const anchor=worldPoint(p,axle)
    return {
      key:p.id+':0', partId:p.id, pos:anchor, rot:orient(p.yaw,p.angle), motion:'hinge',
      shapes, hinge: {anchor, axis:[Math.sin(p.yaw),0,Math.cos(p.yaw)]},
    }
  }
  switch(p.kind) {
    case 'marble':
      return [moving([0,l/2,0], sphere('marble', l, [0,0,0]))]
    case 'roller':
      return [moving([0,l/2,0],cylinder('roller',l,w,[0,0,0],[Math.SQRT1_2,0,0,Math.SQRT1_2]))]
    case 'chime':
      return [fixed(...chimeShapes(p))]
    case 'weight': {
      // Only the narrow handle extends above the shoulder. Split mass by
      // volume, retaining the original centre for anchors and saved poses.
      const pieces:Shape[]=[]
      function section(tag:string,d:number,lo:number,hi:number){
        pieces.push({...cylinder(tag,l*d,h*(hi-lo),[0,h*(hi+lo)/2,0]),fraction:d*d*(hi-lo)})
      }
      section('weight',1,-.5,-.393)
      section('barrel',.964,-.393,.235)
      section('shoulder',1,.235,.315)
      section('neck',.233,.315,.396)
      section('knob',.352,.396,.5)
      return [{...moving([0,h/2,0],pieces[0]),shapes:pieces}]
    }
    case 'support':
      return [fixed(box('support', [l,h,w], [0,h/2,0]))]
    case 'domino':
      return Array.from({length:p.count}, (_,i) =>
        moving([p.spacing*i,h/2,0], box('domino',[l,h,w],[0,0,0]),i))
    case 'ramp':
      return [fixed(...rampShapes(p))]
    case 'lever': {
      const axleX = l*(p.pivot - 0.5), thickness = Math.min(w * 0.35,h*0.5)
      const axle: V3 = [axleX,h,0]
      return [
        fixed(
          box('stand',[Math.min(1.2*h,l*0.32), h-thickness/2, w*1.25], [axleX,(h-thickness/2)/2,0]),
          cylinder('axis',thickness*0.82,w*1.45,axle,[Math.SQRT1_2,0,0,Math.SQRT1_2]),
        ),
        hinged(axle,[box('plank',[l,thickness,w],[-axleX,0,0])]),
      ]
    }
    case 'pendulum': {
      const post = w*0.42, depth = w*1.55, axle: V3 = [0,h,0]
      return [
        fixed(
          box('post', [post,h,post], [0,h/2,-depth]),
          box('beam', [post,post,depth+post], [0,h,-depth/2]),
          box('base', [w*1.5,post*0.65,w], [0,post*0.325,-depth]),
        ),
        hinged(axle,[
          box('rod', [w*0.07,l,w*0.07], [0,-l/2,0]),
          sphere('bob',w,[0,-l,0]),
        ]),
      ]
    }
    case 'bell':
      return [fixed(
        cylinder('foot', l, l*0.14, [0,l*0.07,0]),
        cylinder('rim', l, l*0.15, [0,l*0.215,0]),
        cylinder('dome', l*0.92, l*0.20,[0,l*0.39,0]),
        cylinder('dome', l*0.67, l*0.11,[0,l*0.545,0]),
        cylinder('button', l*0.14, l*0.12,[0,l*0.66,0]),
      )]
    default: return Object.hasOwn(pencil,p.kind)?pencilLayout(p):wishLayout(p)
  }
}
