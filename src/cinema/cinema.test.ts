import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import type { Hit, Take, V3, View } from '../model'
import { breakfast, room } from '../physics/examples'
import { makePart } from '../physics/layout'
import { simulate } from '../physics/simulate'
import { direct, directorTrack, shots, thumbnailTimes } from './director'
import { spatial } from './sound'
import { cues, synthesize } from './voices'
import { railObstruction } from '../../tests/rail-obstruction'

const marble = makePart('marble', 'sphere')
const bell = makePart('bell', 'button')
bell.pos = [.36, 0, 0]
const hit: Hit = {t: 1, a: marble.id, b: bell.id, type: 'bell', pos: [.3, .035, 0], impulse: .04}

function traverse(seconds: number, hits: Hit[] = [hit]): Take {
  const fps = 60
  const duration = 3
  const samples = new Float32Array((duration * fps + 1) * 7)
  for (let i = 0; i <= duration * fps; i++) {
    samples.set([-.3 + .58 * Math.min(1, i / (fps * seconds)), .035, 0, 0, 0, 0, 1], i * 7)
  }
  return {
    machine: {version: 1, duration, name: 'Test', space: 'table', views: [], parts: [marble, bell]},
    keys: ['sphere:0'], fps, hz: 240, hits, samples, duration, computeMs: 0,
  }
}

function rms(signal: Float32Array) {
  return Math.sqrt(signal.reduce((sum, s) => sum + s * s, 0) / signal.length)
}

function amplitude(signal: Float32Array, frequency: number) {
  let real = 0, imaginary = 0
  for (let i = 0; i < signal.length; i++) {
    const phase = i * Math.PI * 2 * frequency / 48000
    real += signal[i] * Math.cos(phase)
    imaginary += signal[i] * Math.sin(phase)
  }
  return 2 * Math.hypot(real, imaginary) / signal.length
}

function project({eye, target, fov}: View, position: V3, aspect: number) {
  const [dx, dy, dz] = target.map((n, i) => n - eye[i])
  const length = Math.hypot(dx, dy, dz)
  const ground = Math.hypot(dx, dz)
  const [x, y, z] = position.map((n, i) => n - eye[i])
  const depth = (x * dx + y * dy + z * dz) / length
  const half = depth * Math.tan(fov * Math.PI / 360)
  return {
    x: (z * dx - x * dz) / (ground * aspect * half),
    y: (y * ground - (x * dx + z * dz) * dy / ground) / (length * half),
    depth,
  }
}

describe('Director', () => {
  it('cues the approach ahead of an actual strike and omits that shot for a failed take', () => {
    const original = traverse(1)
    const delayed = traverse(1.7, [{...hit, t: 1.7}])
    const cut = shots(original).find(s => s.label === 'Bell')!
    expect(cut.t).toBeLessThan(1)
    expect(cut.t).toBeGreaterThan(.6)
    expect(shots(delayed).find(s => s.label === 'Bell')!.t - cut.t).toBeCloseTo(.7)
    expect(thumbnailTimes(delayed).at(-1)).toBeCloseTo(1.7)
    expect(shots(traverse(1, [])).some(s => s.label === 'Bell')).toBe(false)
  })

  it('seeks exactly without carrying over the previous pose or aspect', () => {
    const take = traverse(1)
    const first = direct(take, .43, 16 / 9)
    const next = direct(take, 1.5, 16 / 9)
    expect(next.target[0]).toBeGreaterThan(.25)
    const narrow = direct(take, .43, .47)
    expect(narrow.eye[2]).toBeGreaterThan(first.eye[2])
    expect(direct(take, .43, 16 / 9)).toEqual(first)
    expect(direct(take, -1, 1)).toEqual(direct(take, 0, 1))
    expect(direct(take, 14, 1)).toEqual(direct(take, 3, 1))
  })

  it('has a valid wide shot for a blank scene', () => {
    const take = traverse(1, [])
    take.machine.parts = []
    take.samples = new Float32Array()
    take.keys = []
    expect(shots(take)).toEqual([{ t: 0, label: 'Wide' }])
    const view = direct(take, 0, 0)
    expect(view.eye.every(Number.isFinite)).toBe(true)
    expect(view.eye[1]).toBeGreaterThan(0)
  })

  it('frames both ends of a stationary domino row', () => {
    const take = traverse(1, [])
    const row = {...makePart('domino', 'tiles'), count: 40}
    take.machine.parts = [row]
    take.keys = []
    take.samples = new Float32Array()
    const view = direct(take, 0, .47)
    for (const x of [0, (row.count - 1) * row.spacing]) {
      expect(Math.abs(project(view, [x, 0, 0], .47).x)).toBeLessThan(.9)
    }
  })

  for (const machine of [breakfast(), room()]) {
    it('holds the marble, mechanical handoffs and ring in frame for ' + machine.name, {timeout: 30000}, async () => {
      const take = await simulate(machine)
      const strip = shots(take)
      const times = thumbnailTimes(take)
      const edit = directorTrack(take,16/9)
      expect(edit.length).toBeLessThan(strip.length)
      const bellTime = take.hits.find(h => h.type === 'bell')!.t
      expect(cues(take).filter(c => c.kind === 'bell').map(c => c.start)).toEqual([bellTime])
      expect(strip.map(s => s.label)).toEqual(expect.arrayContaining(['Release', 'Dominoes', 'Lever', 'Bell']))
      expect(strip.find(s => s.label === 'Bell')!.t).toBeLessThan(bellTime - .06)
      expect(times.length).toBe(strip.length)
      for (const [i, shot] of strip.entries()) {
        expect(times[i]).toBeGreaterThanOrEqual(shot.t)
        const end = strip[i + 1]?.t ?? take.duration
        expect(times[i]).toBeLessThan(end)
        expect(end - shot.t).toBeGreaterThan(.3)
      }
      const dominoes = new Set(machine.parts.filter(p => p.kind === 'domino').map(p => p.id))
      const handoff = take.hits.find(h => (h.a === 'marble' && dominoes.has(h.b))
        || (h.b === 'marble' && dominoes.has(h.a)))!
      // The reaction fits in a single camera move. Clicking a later
      // chapter must still find its approach, even inside that shot.
      const transfer = edit.findLast(s => s.t <= handoff.t)!
      expect(transfer.t).toBeLessThan(handoff.t - .15)
      expect(transfer.end).toBe(take.duration)
      expect(transfer.end).toBeGreaterThan(bellTime)
      expect(edit.every(s => s.end - s.t >= 1)).toBe(true)
      const marbleIndex = take.keys.indexOf('marble:0')
      const behindTrack = railObstruction(machine)
      if (machine.space === 'room') {
        const relay = strip.find(s => s.label === 'Relay')!
        expect(relay.t).toBeLessThan(handoff.t - 2)
        const ring = take.hits.find(h => h.type === 'bell')!
        const close = direct(take, handoff.t - .88, 16 / 9)
        for (const destination of [ring.pos, handoff.pos]) {
          expect(Math.abs(project(close, destination, 16 / 9).x)).toBeLessThan(.99)
        }
        // The relay is now a continuous reveal. Check the image size
        // through it, not a prescribed zoom ratio between two chapters.
        const floor = strip.find(s => s.label === 'Floor run')!
        const dolly = edit.findLast(s => s.t <= floor.t)!
        expect(dolly.end).toBeGreaterThan(handoff.t - .88)
        const diameter = machine.parts.find(p => p.kind === 'marble')!.length
        for (let frame = Math.floor(relay.t * 24) - 1; frame < handoff.t * 24; frame++) {
          const t = frame/24
          const i = (Math.round(t*take.fps)*take.keys.length + marbleIndex)*7
          const view = direct(take,t,16/9)
          const ball: V3 = [take.samples[i],take.samples[i+1],take.samples[i+2]]
          const {depth} = project(view,ball,16/9)
          expect(diameter/(2*depth*Math.tan(view.fov*Math.PI/360))).toBeGreaterThan(.02)
        }
      }
      for (const aspect of [16 / 9, .47, 2.6]) {
        // Use the two actual output frames either side of every cut on
        // the rolling marble, including the old floor-to-relay boundary.
        const ball = (f: number) => {
          const t = f/24, k = Math.floor(t*take.fps), u = t*take.fps-k
          const j = (k*take.keys.length+marbleIndex)*7, n = take.keys.length*7
          const at = (i: number) => take.samples[j+i]*(1-u)+take.samples[j+n+i]*u
          const view = direct(take, t, aspect)
          const {x,y,depth} = project(view,[at(0),at(1),at(2)],aspect)
          return {x:x/2,y:y/2,size:1/(depth*Math.tan(view.fov*Math.PI/360))}
        }
        const cuts = directorTrack(take,aspect).slice(1).map(s => s.t)
        const relay = strip.find(s => s.label === 'Relay')
        if (relay) cuts.push(relay.t)
        for (const t of cuts.filter(t => t < handoff.t)) {
          const frame = Math.ceil(t*24)
          const a = ball(frame-1), b = ball(frame)
          expect(Math.hypot(a.x-b.x,a.y-b.y), 'Cut at '+t).toBeLessThan(.12)
          expect(Math.max(a.size/b.size,b.size/a.size), 'Scale at '+t).toBeLessThan(1.65)
        }
        const outside: number[] = []
        const check = (pos: V3, t: number) => {
          const view = direct(take, t, aspect)
          const {x, y, depth} = project(view, pos, aspect)
          if (!(depth > 0 && Math.abs(x) < .9 && y >= -.60 && y <= .85 &&
              view.eye[1] > 0 && Math.abs(view.eye[0]) < 4.25)) outside.push(t)
        }
        const hidden: number[] = []
        for (let frame = 0; frame / take.fps <= handoff.t; frame++) {
          const i = (frame * take.keys.length + marbleIndex) * 7
          const point: V3 = [take.samples[i], take.samples[i + 1], take.samples[i + 2]]
          const t = frame / take.fps
          check(point, t)
          if (behindTrack(point,direct(take,t,aspect).eye)) hidden.push(t)
        }
        expect(hidden,'Track hid the marble at aspect '+aspect).toEqual([])
        // Check the first transfer between every pair of parts. Rebounds
        // and floor contacts can continue behind the action after a cut.
        const transfers = new Set<string>()
        for (const h of take.hits) {
          if (!h.a || !h.b || h.type === 'roll' || h.t > bellTime) continue
          const pair = [h.a, h.b].sort().join('/')
          if (transfers.has(pair) && h.type !== 'bell') continue
          transfers.add(pair)
          check(h.pos, h.t)
        }
        expect(transfers.has('bell/striker')).toBe(true)
        expect(transfers.has('lever/striker')).toBe(true)
        expect(outside, 'Framing at aspect ' + aspect).toEqual([])
      }
    })
  }
})

describe('Acoustics', () => {
  it('loads the film verifier’s audio module directly in Node without the Vite resolver', () => {
    expect(() => execFileSync(process.execPath, ['src/cinema/voices.ts'], {windowsHide:true})).not.toThrow()
  })

  it('rejects repeated contact chatter, silent contacts and duplicate strikes', () => {
    const take = traverse(1, [
      hit, {...hit, t: 1.003}, {...hit, impulse: 0, t: 1.7},
      {...hit, t: 2, type: 'impact', impulse: .000001},
    ])
    expect(cues(take)).toHaveLength(1)
    const cue = cues(take)[0]
    const pcm = synthesize(cue, 48000)
    expect(cue.start).toBe(hit.t)
    expect(rms(pcm.slice(0, 4800))).toBeGreaterThan(.08)
    expect(rms(pcm.slice(96000))).toBeLessThan(.02)
    // Both the low body tone and an inharmonic partial persist past the tap.
    const sustain = pcm.slice(2400, 14400)
    expect(amplitude(sustain, 594 * cue.pitch)).toBeGreaterThan(.02)
    expect(amplitude(sustain, 2013 * cue.pitch)).toBeGreaterThan(.05)
    expect(synthesize(cue, 48000).every((v, i) => v === pcm[i])).toBe(true)
  })

  it('varies timbre by material, gain by impulse, and rolling pitch by speed', () => {
    const collision = {...hit, type: 'impact' as const, b: ''}
    const steel = traverse(1, [collision])
    const rubber = traverse(1, [collision])
    steel.machine.parts[0] = {...marble, material: 'steel'}
    rubber.machine.parts[0] = {...marble, material: 'rubber'}
    const ring = cues(steel)[0], thud = cues(rubber)[0]
    expect(ring.duration).toBeGreaterThan(thud.duration)
    expect(ring.gain).toBeGreaterThan(cues(traverse(1, [{...collision, impulse: .004}]))[0].gain)
    const rolls = cues(traverse(1, [
      {...collision, type: 'roll', impulse: .011},
      {...collision, type: 'roll', impulse: .075, t: 1.07},
    ]))
    expect(rolls[1].pitch).toBeGreaterThan(rolls[0].pitch)
    const roll = synthesize(rolls[1], 48000)
    expect(rms(roll)).toBeGreaterThan(.01)
    expect(Math.abs(roll[0])).toBe(0)
    // The rolling sound is dominated by board vibration, even at speed.
    const high = roll.map((v, i) => v - (roll[i - 1] ?? 0))
    expect(rms(high)).toBeLessThan(rms(roll) * .15)
  })

  it('pans against the listener orientation and attenuates distant sounds', () => {
    const camera: View = {eye: [0, 0, 1], target: [0, 0, 0], fov: 36}
    const left: V3 = [-.4, 0, 0]
    expect(spatial(camera, left).pan).toBeLessThan(0)
    expect(spatial({...camera, eye: [0, 0, -1]}, left).pan).toBeGreaterThan(0)
    expect(spatial(camera, [0, 0, -3]).gain).toBeLessThan(spatial(camera, [0, 0, .9]).gain)
  })

  it('keeps a bell audible in a dense pile and bounds concurrent transients', () => {
    const pile = Array.from({length: 90}, (_, i) => makePart('weight', 'piece' + i))
    const take = traverse(1, [hit, ...pile.map(p => ({...hit, a: p.id, b: '', type: 'impact' as const}))])
    take.machine.parts.push(...pile)
    const sounds = cues(take)
    expect(sounds.length).toBeLessThan(10)
    expect(sounds.some(c => c.kind === 'bell')).toBe(true)
  })
})
