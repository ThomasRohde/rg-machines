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
  if (right.kind === 'relay' || right.kind === 'drop' && left.kind === 'pendulum') {
    return left.points.at(-1)!.subject === right.points[0].subject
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
    const pair = prev && connects(prev, beat) && (short && duration < 1.6 ||
      duration < .68 && !(next && continues(beat, next)) && prev.end - prev.t < 1.45)
    if (group && (continues(prev, beat) || pair)) group.push(beat)
    else groups.push([beat])
  }

  const result: Sequence[] = []
  for (const group of groups) {
    const first = group[0], end = group.at(-1)!.end
    const points = group.flatMap(beat => beat.points)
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
