import type { Shot, Take, V3, View } from '../model.ts'
import { bodies, worldPoint } from '../physics/layout.ts'
import { mix, timeline, type Cut } from './timeline.ts'

interface Lens { yaw: number; tilt: number; fov: number }
interface Keyframe { target: V3; eye: V3 }
interface Framing { fov: number; frames: Keyframe[] }
interface Plan { cuts: Cut[]; blockers: Box[]; lenses: Map<Cut, Lens>; views: Map<number, Map<Cut, Framing>> }
interface Box { min: V3; max: V3; id: string }

const plans = new WeakMap<Take, Plan>()
const axes = [0, 1, 2] as const
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3, f: number): V3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]]

/** Conservative occlusion volumes for solid, fixed scenery. */
function blockers(take: Take) {
  const result: Box[] = []
  for (const p of take.machine.parts) {
    if (!['ramp', 'support', 'bell', 'pendulum','chime'].includes(p.kind)) continue
    const c = Math.abs(Math.cos(p.yaw)), s = Math.abs(Math.sin(p.yaw))
    for (const body of bodies(p)) {
      if (body.motion !== 'fixed') continue
      for (const shape of body.shapes) {
        const pos = worldPoint(p, shape.pos)
        const [x, y, z] = shape.size
        const half: V3 = [(x * c + z * s) / 2, y / 2, (x * s + z * c) / 2]
        result.push({min: sub(pos, half), max: add(pos, half, 1), id: p.id})
      }
    }
  }
  return result
}

function plan(take: Take) {
  let result = plans.get(take)
  if (!result) {
    result = {cuts: timeline(take), blockers: blockers(take), lenses: new Map(), views: new Map()}
    plans.set(take, result)
  }
  return result
}

export function shots(take: Take): Shot[] {
  return plan(take).cuts.map(({t, label}) => ({t, label}))
}

export function thumbnailTimes(take: Take): number[] {
  return plan(take).cuts.map(c => Math.min(c.end - .001, Math.max(c.t, c.thumbnail)))
}

function sightline(box: Box, p: V3, direction: V3, limit: number) {
  let near = .003, far = limit
  for (const i of axes) {
    if (Math.abs(direction[i]) < 1e-8) {
      if (p[i] < box.min[i] || p[i] > box.max[i]) return false
      continue
    }
    const a = (box.min[i] - p[i]) / direction[i]
    const b = (box.max[i] - p[i]) / direction[i]
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
    if (far < near) return false
  }
  return true
}

function lensFor(cut: Cut, room: boolean): Lens {
  if(cut.span!==undefined)switch(cut.kind){
    case 'book':return {yaw:-.34,tilt:.499,fov:32}
    case 'trapdoor':return {yaw:.546,tilt:.269,fov:33}
    case 'trolley':return {yaw:-.256,tilt:.227,fov:34}
    case 'musicbox':return {yaw:-.608,tilt:.459,fov:29}
    case 'motor':case 'spur':return {yaw:-.469,tilt:.343,fov:29}
    case 'wateringcan':return {yaw:.442,tilt:.238,fov:31}
    case 'cork':return {yaw:.695,tilt:.404,fov:28}
    case 'curtains':return {yaw:-.074,tilt:.082,fov:32}
    case 'duck':return {yaw:.333,tilt:.269,fov:33}
    case 'bellows':return {yaw:.326,tilt:.274,fov:29}
    case 'candle':return {yaw:-.372,tilt:.137,fov:26}
  }
  switch (cut.kind) {
    case 'wide': return {yaw: -.45, tilt: .55, fov: 34}
    case 'pulley':case 'tackle':return {yaw:.824,tilt:.231,fov:29}
    case 'trampoline':return {yaw:-.19,tilt:.36,fov:29}
    case 'doorstop':return {yaw:-.25,tilt:.19,fov:29}
    case 'stopcock':return {yaw:.391,tilt:.153,fov:33}
    case 'waterwheel':case 'tank':return {yaw:.23,tilt:.142,fov:33}
    case 'cork':case 'gutter':return {yaw:-.34,tilt:.336,fov:30}
    case 'reed':return {yaw:-.396,tilt:.422,fov:28}
    case 'motor':return {yaw:-.327,tilt:.231,fov:31}
    case 'buzzer':return {yaw:.516,tilt:.324,fov:32}
    case 'lamp':return {yaw:.39,tilt:.223,fov:28}
    case 'railway':return {yaw:-.254,tilt:.941,fov:33}
    case 'locomotive':case 'duck':return {yaw:.365,tilt:.266,fov:33}
    case 'penguin':case 'horse':return {yaw:-.291,tilt:.232,fov:29}
    case 'jackbox':return {yaw:-.644,tilt:.211,fov:31}
    case 'ladder':return {yaw:-.71,tilt:.294,fov:34}
    case 'musicbox':return {yaw:-.324,tilt:.645,fov:32}
    case 'kalimba':case 'snare':case 'singingbowl':return {yaw:.41,tilt:.848,fov:33}
    case 'gong':case 'triangle':return {yaw:-.917,tilt:.361,fov:31}
    case 'fan':case 'shutter':return {yaw:.814,tilt:.351,fov:33}
    case 'parachute':return {yaw:.193,tilt:.182,fov:32}
    case 'sailcart':return {yaw:-.49,tilt:.393,fov:29}
    case 'geneva':return {yaw:.44,tilt:.819,fov:33}
    case 'catch':return {yaw:-.285,tilt:1.336,fov:26}
    case 'flywheel':return {yaw:.593,tilt:.196,fov:32}
    case 'clockmotor':case 'spur':case 'bevel':return {yaw:.644,tilt:.411,fov:32}
    case 'toaster':case 'toast':case 'ladle':return {yaw:.43,tilt:.341,fov:29}
    case 'egg':case 'lid':return {yaw:.29,tilt:.395,fov:32}
    case 'mug':case 'spinner':return {yaw:.21,tilt:.98,fov:28}
    case 'loop':return {yaw:-.11,tilt:.135,fov:33}
    case 'spiral':return {yaw:-.46,tilt:.53,fov:32}
    case 'switchtrack':return {yaw:.16,tilt:.23,fov:29}
    case 'drop': return {yaw: 0, tilt: .57, fov: 35}
    case 'domino': return {yaw: -.73, tilt: .23, fov: 32}
    case 'pendulum': return {yaw: .52, tilt: room ? 1.08 : .38, fov: 29}
    case 'lever': return {yaw: -.12, tilt: .23, fov: 30}
    case 'strike':return {yaw:-.321,tilt:.616,fov:29}
    case 'chime': return {yaw:.81,tilt:.56,fov:30}
    case 'clothespin': return {yaw:-.34,tilt:.63,fov:29}
    case 'pencilcase':return {yaw:-.41,tilt:.81,fov:30}
    case 'cup': return {yaw:.44,tilt:.72,fov:30}
    case 'confetti': return {yaw:-.28,tilt:.23,fov:29}
    case 'bell': return {yaw: .43, tilt: .25, fov: 28}
    default: {
      const direction = cut.points.at(-1)!.p[0] - cut.points[0].p[0]
      const side = direction < 0 ? 1 : -1
      return {yaw: side * (room ? .69 : .43), tilt: room ? .73 : .55, fov: 32}
    }
  }
}

function basis({yaw, tilt}: Lens) {
  const x = Math.sin(yaw), z = Math.cos(yaw)
  const c = Math.cos(tilt), s = Math.sin(tilt)
  const back: V3 = [x * c, s, z * c]
  const right: V3 = [z, 0, -x]
  const up: V3 = [-x * s, c, -z * s]
  return {back, right, up}
}

/** Pick a consistent side of the line of action, checking several sightlines
 * before committing to a cut. Never flip cameras halfway through a handoff. */
function clearLens(cut: Cut, boxes: Box[], room: boolean) {
  const nominal = lensFor(cut, room)
  let best = nominal, bestCost = Infinity
  for (const yaw of [nominal.yaw, -nominal.yaw, -.4, .4, 0]) {
    for (const tilt of [nominal.tilt, .34, .6, .9, 1.12]) {
      const candidate = {...nominal, yaw, tilt}
      const {back} = basis({...candidate, tilt: tilt - .045})
      let cost = Math.abs(yaw - nominal.yaw) * .12 + Math.abs(tilt - nominal.tilt) * .4
      for (let i = 0; i < cut.points.length; i += Math.ceil(cut.points.length / 11)) {
        const {p, radius, subject} = cut.points[i]
        const d = Math.max(room ? .45 : .2, radius * 9)
        if (room && Math.abs(p[0] + d * back[0]) > 4.12) cost += 2
        // The clicked shot should show the incoming piece, even if the
        // next transfer is so fast that it happens within a single frame.
        if (cut.kind === 'domino' && i>0 && cut.points[i].t <= (cut.arrival ?? cut.t) + .015) continue
        if (boxes.some(b => b.id !== subject && sightline(b, p, back, d))) cost++
        if (cost >= bestCost) break
      }
      if (cost < bestCost) {
        best = candidate
        bestCost = cost
        if (!cost) return best
      }
    }
  }
  return best
}

function centre(cut: Cut) {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const {p} of cut.points) {
    for (const a of axes) {
      min[a] = Math.min(min[a], p[a])
      max[a] = Math.max(max[a], p[a])
    }
  }
  return mix(min, max, .5)
}

/** Average the actual path over time to ease into a move and lead the next impact. */
function follow(cut: Cut, t: number, anchor: V3, window: number, lead: number): V3 {
  if (cut.kind === 'wide' || cut.kind === 'drop' || cut.kind==='loop'||cut.kind==='pulley'||cut.kind==='tackle') return anchor
  let sum: V3 = [0, 0, 0], total = 0
  for (const point of cut.points) {
    const delta = Math.abs(point.t - t - lead) / window
    if (delta >= 1) continue
    const weight = (1 - delta * delta) ** 2
    sum = add(sum, point.p, weight)
    total += weight
  }
  if (total === 0) return anchor
  const mean: V3 = [sum[0] / total, sum[1] / total, sum[2] / total]
  const pull = Math.min(.13, .022 / (Math.hypot(...sub(mean, anchor)) || 1))
  return mix(mean, anchor, pull)
}

function frame(cut: Cut, lens: Lens, room: boolean, aspect: number): Framing {
  const {right, up, back} = basis(lens)
  const h = Math.tan(lens.fov * Math.PI / 360), w = h * aspect
  const wide = cut.kind === 'wide' || cut.kind === 'drop' || cut.kind==='loop'||cut.kind==='pulley'||cut.kind==='tackle'
  const window = cut.span!==undefined?.184:cut.kind==='spiral'?.247:room && cut.kind !== 'marble' ? .38 : .215
  // A phone has less horizontal space in which to lead a fast roll. Keep
  // the same path smoothing while centring more tightly on the present.
  const lead = Math.min(1, aspect)
  const horizon = Math.max(1 / 30, window * .42 * lead)
  const anchor = centre(cut)
  const opener = room && cut.kind === 'wide' && !cut.destination && cut.points.at(-1)!.t > 0
  const overview = cut.kind === 'wide' && cut.destination
  if (opener) {
    anchor[0] += .10 * Math.sign(cut.points.at(-1)!.p[0] - cut.points[0].p[0])
    anchor[1] -= .095
  }
  const count = wide && !opener ? 1 : Math.max(2, Math.ceil((cut.end - cut.t) * 16))
  const track: V3[] = []
  let d = opener ? .93 : room ? .27 : .12
  for (let i = 0; i <= count; i++) {
    const t = cut.t + (cut.end - cut.t) * i / count
    const target = follow(cut, t, anchor, window, .055 * lead)
    track.push(target)
    // Fit the action envelope in perspective. Leave room below for the filmstrip.
    for (const point of cut.points) {
      if (!wide && Math.abs(point.t - t) > horizon) continue
      const delta = sub(point.p, target)
      const r = point.radius
      const needX = (Math.abs(dot(delta, right)) + Math.max(r,(cut.span??0)*.5)) / (.80 * w)
      const vertical = cut.kind==='pulley'||cut.kind==='tackle'?.756:cut.kind === 'loop'?.68:cut.kind === 'drop' || cut.kind === 'domino' ? .66 : .56
      const needY = (Math.abs(dot(delta, up)) + r) / (vertical * h)
      d = Math.max(d, dot(delta, back) + Math.max(needX, needY))
    }
  }
  const frames = track.map((target, i) => {
    const f = i / count
    const travel = opener ? 1 : overview ? .09 : .105
    const distance = d * (1 + travel * (1 - f * f * (3 - 2 * f)))
    const offset = overview ? .03 : cut.kind==='loop'?-.05:-.147
    const aim = add(target, up, offset * distance * h)
    const eye = add(aim, back, distance)
    return constrain(eye, aim, room)
  })
  return {frames, fov: lens.fov}
}

function constrain(eye: V3, target: V3, room: boolean): Keyframe {
  if (room && Math.abs(eye[0]) > 4.14) {
    // Preserve the dolly radius when a portrait frame would put the camera behind a wall.
    const d2 = (eye[0] - target[0]) ** 2 + (eye[2] - target[2]) ** 2
    eye[0] = Math.max(-4.14, Math.min(4.14, eye[0]))
    eye[2] = target[2] + Math.sqrt(Math.max(.01, d2 - (eye[0] - target[0]) ** 2))
  }
  eye[1] = Math.max(.012, eye[1])
  return {eye, target}
}

/** Re-establish the travelling marble in the room, then move in for the
 * handoff. Both camera positions are composed from this take's real path. */
function relay(cut: Cut, aspect: number): Framing {
  const side = cut.points.at(-1)!.p[0] < cut.points[0].p[0] ? 1 : -1
  const lens = {yaw: side * .49, tilt: 1.08, fov: 36}
  const wide = frame({...cut, kind: 'wide', points: cut.points.concat(cut.destination ?? [])}, lens, true, aspect)
  const near = frame({...cut, kind: 'marble'}, {...lens, yaw: side * .84, tilt: .96}, true, aspect)
  const receiver = cut.destination?.[0]
  const finish = cut.destination?.at(-1)
  const narrow = Math.min(1, aspect)
  const focus = wide.frames[0].target
  const ahead: V3 = finish ? [finish.p[0] - focus[0], 0, finish.p[2] - focus[2]] : [0, 0, 0]
  const targetWide = add(focus, ahead, .135 * narrow)
  const frames = near.frames.map((close, i) => {
    const u = i / (near.frames.length - 1)
    const remaining = (cut.end - cut.t) * (1 - u)
    const x = Math.max(0, 1 - remaining / 1.5)
    const eased = x * x * (3 - 2 * x)
    const open = add(mix(wide.frames[0].eye, wide.frames.at(-1)!.eye, u), ahead, .135 * narrow)
    // Ease in relative magnification. A linear move in metres would rush
    // through the last few centimetres, especially in a portrait frame.
    const ratio = Math.hypot(...sub(close.eye, close.target)) / Math.hypot(...sub(open, targetWide))
    const optical = Math.abs(ratio - 1) < .001 ? eased : (ratio ** eased - 1) / (ratio - 1)
    const f = optical + (eased - optical) * .72 * narrow ** 2
    const target = receiver ? mix(close.target, receiver.p, .29 * narrow) : close.target
    const eye = add(target, sub(close.eye, close.target), 1.12)
    return constrain(mix(open, eye, f), mix(targetWide, target, f), true)
  })
  return {frames, fov: lens.fov}
}

function compose(take: Take, cut: Cut, aspect: number): Framing {
  const p = plan(take)
  const ratio = Number.isFinite(aspect) ? Math.max(.25, Math.min(5, aspect)) : 16 / 9
  let views = p.views.get(ratio)
  if (!views) {
    if (p.views.size >= 4) p.views.delete(p.views.keys().next().value!)
    p.views.set(ratio, views = new Map())
  }
  let layout = views.get(cut)
  if (!layout) {
    if (cut.kind === 'relay') {
      layout = relay(cut, ratio)
    } else {
      const room = take.machine.space === 'room'
      const lens = p.lenses.get(cut) ?? clearLens(cut, p.blockers, room)
      p.lenses.set(cut, lens)
      layout = frame(cut, lens, room, ratio)
    }
    views.set(cut, layout)
  }
  return layout
}

export interface CameraShot extends Framing, Shot { end: number }

/** Preserve both sides of each cut, including its otherwise unreachable final key. */
export function directorTrack(take: Take, aspect: number): CameraShot[] {
  return plan(take).cuts.map(cut => ({
    t: cut.t, end: cut.end, label: cut.label, ...compose(take, cut, aspect),
  }))
}

export function interpolateView(cut: {t:number, end:number}, {frames,fov}: Framing, t:number): View {
  const u = Math.max(0, Math.min(1, (t - cut.t) / (cut.end - cut.t || 1))) * (frames.length - 1)
  const i = Math.floor(u)
  const a = frames[i], b = frames[i + 1] ?? a
  return {target: mix(a.target, b.target, u - i), eye: mix(a.eye, b.eye, u - i), fov}
}

/** Stateless seeking. The first call composes the shot, subsequent frames only interpolate. */
export function direct(take: Take, t: number, aspect: number): View {
  const p = plan(take)
  const cut = p.cuts.findLast(c => t >= c.t) ?? p.cuts[0]
  return interpolateView(cut, compose(take, cut, aspect), t)
}
