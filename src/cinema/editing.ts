import { distance, mix, type Beat, type Focus } from './timeline.ts'

/** One setup can span several named chapters. Its in point need not be a chapter. */
export interface Sequence {
  t: number
  end: number
  beats: Beat[]
  points: Focus[]
  path: Focus[]
}

function connects(left: Beat, right: Beat) {
  const a = left.points.at(-1)!, b = right.points[0]
  return a.subject === b.subject || distance(a.p, b.p) < 3.2 * (a.radius + b.radius)
}

function continues(left: Beat, right: Beat) {
  // A change of pace on the same rail or a swinging obstacle on the way
  // to a drop is an invitation to reframe, even in a very long take.
  if (right.kind === 'relay' || right.kind === 'drop' && left.kind === 'pendulum' ||
      left.kind === 'wide' && right.kind === 'marble') {
    return left.points.at(-1)!.subject === right.points[0].subject
  }
  // Hold a short start-up and the first release together when a
  // train of shafts drives a nearby escapement.
  if (left.kind === 'flywheel' && left.end - left.t < .65 && right.end-left.t < 1.6) {
    return distance(left.points[0].p, right.points[0].p) < 8 * left.points[0].radius
  }
  // The head of a wave of tiles can cover several parts in a fraction
  // of a second. Hold the side view until the transfer has played out.
  return (left.kind === 'domino' && left.end - left.t < 1.8 ||
    (left.kind === 'lever' || left.kind === 'pendulum') && left.end - left.t < .8) &&
    connects(left, right)
}

export function sequences(beats: Beat[]): Sequence[] {
  const groups: Beat[][] = []
  for (const [i, beat] of beats.entries()) {
    const prev = beats[i - 1], next = beats[i + 1]
    const group = groups.at(-1)
    const duration = beat.end - beat.t
    const short = group && beat.t - group[0].t < .88
    // Keep an incoming run separate when the short beat belongs with
    // the receiver. Don't pan between unrelated, distant stations.
    // A wide hoist view makes a marble almost disappear against the mat.
    // Cut as the rider leaves the gate so its entire fall fits the new shot.
    const jumping = (prev?.kind === 'pulley' || prev?.kind === 'tackle') &&
      beat.kind === 'trampoline' && duration >= .35 && prev.end - prev.t >= .35
    const pair = prev && !jumping && connects(prev, beat) && (short && duration < 1.6 ||
      beat.kind === 'strike' && duration < 1 && prev.end - prev.t < 1.5 ||
      duration < .68 && !(next && continues(beat, next)) && prev.end - prev.t < 1.45)
    // A quick succession of switch exits is much easier to understand
    // with the junction and both destinations in the same picture.
    const junction = group?.[0]
    const exits = junction?.kind === 'switchtrack' && beat.t-junction.t < 2.4 &&
      (beat.kind === 'bell' || beat.kind === 'chime') &&
      distance(junction.points.at(-1)!.p,beat.points.at(-1)!.p) < 4 * Math.max(...junction.points.map(f => f.radius))
    if (group && !beat.reframe && (continues(prev, beat) || pair || exits)) group.push(beat)
    else groups.push([beat])
  }

  const result: Sequence[] = []
  for (const group of groups) {
    const first = group[0], end = group.at(-1)!.end
    const points = group.flatMap(beat => beat.points).sort((a,b) => a.t-b.t)
    const before = result.at(-1)
    let t = first.t
    if (before && first.kind === 'domino' && first.arrival && before.end - before.t > .9 &&
        before.points.at(-1)!.subject === points[0].subject) {
      // Cut on the roll with enough runway to see the receiver, not
      // one frame before the hit. Leave chapter and contact times alone.
      t = Math.min(t, Math.max(before.t + .8, first.arrival - .32))
      const split = before.points.findIndex(f => f.t >= t)
      if (split > 0) points.unshift(...before.points.splice(split))
      before.end = t
    }
    result.push({t, end, beats: group, points, path: []})
  }
  for (const seq of result) {
    // A contact can coincide with a pivot or a floor. Fit it, but don't
    // steer the dolly towards it for a single physics tick.
    seq.path = seq.points.filter(p => !p.contact)
    if (!seq.path.length) seq.path = seq.points
  }
  return result
}

/** Time weighting is independent of the number of contacts at a tick.
 * Preserve the contacts themselves for the separate perspective fit. */
export function sample(points: Focus[], t: number): Focus {
  let lo = 0, hi = points.length
  while (lo < hi) {
    const m = (lo + hi) >>> 1
    if (points[m].t < t) lo = m + 1
    else hi = m
  }
  const b = points[lo], a = points[lo - 1]
  if (!a || !b || b.t === t) return b ?? a
  if (b.t - a.t > .15 && a.subject !== b.subject) return t < (b.t + a.t) / 2 ? a : b
  return {...a, t, p: mix(a.p, b.p, (t - a.t) / (b.t - a.t))}
}
