import type { Take, V3, View } from '../model.ts'
import { mix, type Focus } from './timeline.ts'
import { sample, type Sequence } from './editing.ts'

export interface Lens { yaw: number; tilt: number; fov: number }
export interface Keyframe { target: V3; eye: V3 }

export const dot = (a: V3, b: V3) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
export const sub = (a: V3, b: V3): V3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
export const add = (a: V3, b: V3, f: number): V3 => [a[0]+f*b[0], a[1]+f*b[1], a[2]+f*b[2]]
const clamp = (x: number) => Math.min(1, Math.max(0, x))
function ease(u: number) {
  const x = clamp(u)
  return x*x*x*(10 + x*(6*x - 15))
}

function basis(yaw: number, tilt: number) {
  const x = Math.sin(yaw), z = Math.cos(yaw)
  const c = Math.cos(tilt), s = Math.sin(tilt)
  const back: V3 = [x*c, s, z*c]
  const right: V3 = [z, 0, -x]
  const up: V3 = [-x*s, c, -z*s]
  return {back, right, up}
}

export function project({eye, target, fov}: View, p: V3, aspect: number) {
  const [x,y,z] = sub(eye, target)
  const {right, up, back} = basis(Math.atan2(x,z), Math.atan2(y, Math.hypot(x,z)))
  const v = sub(p, eye)
  const scale = 1 / (2 * Math.tan(fov * Math.PI / 360) * -dot(v, back))
  return {x: .5 + dot(v, right)*scale/aspect, y: .5 - dot(v, up)*scale, scale}
}

function centre(points: Focus[]) {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const {p} of points) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p[a])
      max[a] = Math.max(max[a], p[a])
    }
  }
  return mix(min, max, .5)
}

/** A smooth move planned from the complete action. The receiver pulls
 * the composition forward before it takes over as the active subject. */
export function choreography(take: Take, list: Sequence[], index: number, aspect: number) {
  const {t, end, beats, points, path: action} = list[index]
  const first = beats[0], last = beats.at(-1)!
  const room = take.machine.space === 'room'
  const relay = beats.find(b => b.kind === 'relay')
  const drop = beats.some(b => b.kind === 'drop')
  const row = first.kind === 'domino'
  const locked = ['loop','wide','pulley','tackle'].includes(first.kind) && beats.length === 1
  const opener = room && first.kind === 'wide' && points.at(-1)!.t > 0
  const still = first.kind === 'wide' && !opener
  const previous = list[index-1], next = list[index+1]
  const continuous = previous?.points.at(-1)?.subject === points[0].subject
  const leaving = next?.points[0].subject === points.at(-1)!.subject
  const subject = take.machine.parts.find(p => p.id === points[0].subject)
  const roll = subject?.kind === 'marble' || subject?.kind === 'roller'
  const centrePoint = centre(points)
  const length = end - t
  const count = still ? 1 : Math.max(2, Math.ceil(length * 30))
  const step = length / count
  const window = drop ? .66 : row ? .54 : first.kind === 'spiral' ? .34 : .48
  const lead = (row ? .115 : drop ? .042 : .094) * Math.min(aspect, 1)
  const radius = Math.min(60, Math.ceil((window + lead) / step))
  // Pad both sides of a match with the actual trajectory. This avoids
  // a brake and a restart at every edit on a rolling object.
  const path = Array.from({length: count+1+2*radius}, (_, i) => {
    const at = t + (i-radius)*step
    if (at < t && continuous) return sample(previous.path, at)
    if (at > end && leaving) return sample(next.path, at)
    return sample(action, at)
  })
  const times = Array.from({length: count+1}, (_, i) => t + i*step)
  const targets = times.map((at, i) => {
    if (locked) return centrePoint
    let mean: V3 = [0,0,0], total = 0
    for (let j = -radius; j <= radius; j++) {
      const u = (j*step - lead)/window
      if (Math.abs(u) >= 1) continue
      const weight = (1-u*u)**3
      mean = add(mean, path[radius+i+j].p, weight)
      total += weight
    }
    const p = mix([0,0,0], mean, 1/total)
    // Keep both ends of a quick local exchange in view. Let a longer
    // mechanical journey do the travelling, without centring each jolt.
    if (!roll && !drop && length < 1.65) return mix(p, centrePoint, .58)
    if (row && last.kind === 'bell') {
      const strike = last.arrival ?? last.t
      const contact = take.hits.find(h => h.type === 'bell' && Math.abs(h.t - strike) < .02)
      if (contact) return mix(p, contact.pos, .54 * ease((at - strike + .15) / .55))
    }
    if (relay) {
      const open = ease((at-relay.t+1.6)/3.7)
      const to = relay.points.at(-1)!.p
      const look = mix(p, to, .135*open*Math.min(1, aspect))
      look[1] += .034*open
      return look
    }
    return p
  })

  const span = beats.reduce((m,b) => Math.max(m,b.span ?? 0), 0)
  const intervals = times.map((at, i) => {
    if (locked) return points
    const behind = drop ? .18 : .09, ahead = row ? .235 : .155
    const fit = points.filter(p => p.t >= at - behind && p.t <= at + ahead)
    fit.push(path[radius+i])
    return fit
  })
  const reveal = relay?.destination?.at(-1)
  return (lens: Lens, match?: View) => {
    const h = Math.tan(lens.fov * Math.PI / 360), w = h * aspect
    const axes = times.map(at => {
      // Arc along the line of travel to show the far end of a long run.
      // Keep the eye on this side of the axis throughout the move.
      const arc = relay ? ease((at - relay.t + 2.45) / 3.13) : 0
      const lower = relay ? ease((at - relay.t + .92) / 3.2) : 0
      const endYaw = points.at(-1)!.p[0] < points[0].p[0] ? 1.43 : -1.43
      const turn = row && room ? ease((at - t) / 1.27) : 0
      return basis(lens.yaw + (endYaw-lens.yaw)*arc, lens.tilt + (.354-lens.tilt)*lower + (.34-lens.tilt)*turn)
    })
    const targetsForLens = targets.slice()
    const demand = times.map((at,i) => {
      const {right, up, back} = axes[i]
      const target = targets[i]
      const focus = path[i+radius]
      let d = room ? .29 : .15
      if (roll && !locked) {
        const tracking = row ? 1 - ease((at - t) / .75) : 1
        d = Math.max(d, subject.length * (room ? 22 : 12.5) * tracking)
      }
      if (leaving && next.beats[0].kind === 'drop') d = Math.max(d, .55 + .52*ease((at-end+1.2)/1.2))
      if (opener) d = Math.max(d, .74 + .78*(1 - ease((at-t)/length)))
      const fit = (p: V3, r: number, vertical: number, horizontal: number) => {
        const delta = sub(p, target)
        const x = (Math.abs(dot(delta, right)) + Math.max(r,span*.5))/(horizontal*w)
        const y = (Math.abs(dot(delta, up)) + r)/(vertical*h)
        return dot(delta, back) + Math.max(x,y)
      }
      const vertical = first.kind === 'loop' || first.kind === 'pulley' || first.kind === 'tackle' ? .71 : .60
      for (const f of intervals[i]) d = Math.max(d, fit(f.p, f.radius, vertical, .80))
      if (row) d = Math.max(d, focus.radius * 8.5, (room ? .64 : .43))
      if (relay && reveal) {
        const before = relay.end - at
        const reach = ease((2.1-before)/1.1) * ease((before+.4)/.8)
        d = Math.max(d, Math.min(1.48, reach * fit(reveal.p, reveal.radius*.42, .78, .92)))
      }
      return d
    })
    // Spread each perspective requirement in time, then round the joins.
    // Pre-empt the landing or a large receiver without zooming at every tile.
    const spread = Math.min(count, Math.ceil(1.6/step))
    const envelope = demand.map((d,i) => {
      for (let j = Math.max(0,i-spread); j <= Math.min(count,i+spread); j++) {
        const dt = (i-j)*step
        d = Math.max(d, demand[j] * Math.exp(-1.42*dt*dt))
      }
      return d
    })
    const distances = envelope.map((d,i) => {
      let sum = 0, total = 0
      const r = Math.min(count, Math.ceil(.44/step))
      for (let j = -r; j <= r; j++) {
        const weight = (1-(j/r)**2)**2
        sum += envelope[Math.min(count,Math.max(0,i+j))]*weight
        total += weight
      }
      return Math.max(.99*d, sum/total*1.04)
    })

    // Match in the image plane of the new lens. This is a local adjustment
    // to the dolly and framing, never an interpolation between cameras.
    if (match && continuous) {
      const a = sample(previous.path, t), b = sample(action, t)
      const shared = mix(a.p, b.p, .5)
      const prev = project(match, shared, aspect)
      if (prev.scale > 0 && Math.abs(prev.x-.5) < .46 && Math.abs(prev.y-.5) < .4) {
        const {back, right, up} = axes[0]
        const delta = sub(shared, targets[0])
        const depth = 1/(2*h*prev.scale)
        const d = Math.max(distances[0]*.89, Math.min(distances[0]*2.55, depth + dot(delta,back)))
        const pull = d - distances[0]
        const z = d-dot(delta,back)
        const x = dot(delta,right) - (prev.x-.5)*2*z*w
        const y = dot(delta,up) - (.5-prev.y)*2*z*h + .12*d*h
        const correction = add(add([0,0,0], right, x), up, y)
        for (const [i,at] of times.entries()) {
          const weight = 1 - ease((at-t)/Math.min(length, .96))
          targetsForLens[i] = add(targets[i], correction, weight)
          distances[i] += pull * weight
        }
      }
    }
    return times.map((_,i) => {
      const {back, up} = axes[i]
      const settle = row && last.kind === 'bell' ? ease((times[i] - (last.arrival ?? last.t)) / 1.88) : 0
      const d = distances[i] * (1 - .198 * settle)
      const target = add(targetsForLens[i], up, -.12*d*h)
      const eye = add(target, back, d)
      if (room && Math.abs(eye[0]) > 4.12) {
        const ground = Math.hypot(eye[0]-target[0], eye[2]-target[2])
        eye[0] = Math.sign(eye[0])*4.12
        eye[2] = target[2] + Math.sqrt(Math.max(.01, ground**2 - (eye[0]-target[0])**2))
      }
      eye[1] = Math.max(.012, eye[1])
      eye[2] = Math.max(room ? -2.35 : -.46, eye[2])
      return {eye, target}
    })
  }
}
