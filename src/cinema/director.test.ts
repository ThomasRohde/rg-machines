import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Take, V3 } from '../model'
import { impossibleTurn } from '../collection/turns'
import { highWire } from '../collection/wire'
import { openFile } from '../documents/format'
import { makePart, placeOnRamp } from '../physics/layout'
import { simulate } from '../physics/simulate'
import { chapters, direct, directorTrack, interpolateView, thumbnailTimes } from './director'
import { filmPlan, viewAt, aspect } from './filmPlan'
import { project } from './framing'
import { blocked, obstacles } from './visibility'
import { distance } from './timeline'

async function recording(name: string) {
  const take = await openFile(new Blob([readFileSync('review/'+name+'.rgtake')]))
  if (!('samples' in take)) throw Error('Expected a recording')
  return take
}

function position(take: Take, id: string, t: number): V3 {
  const index = take.keys.indexOf(id+':0')
  expect(index).toBeGreaterThanOrEqual(0)
  const frame = Math.floor(t*take.fps)
  const stride = take.keys.length*7
  const i = frame*stride + index*7
  return [0,1,2].map(j=>{
    const a=take.samples[i+j], b=take.samples[i+stride+j] ?? a
    return a+(b-a)*(t*take.fps-frame)
  }) as V3
}

describe('Resolved Director shots', () => {
  for (const id of ['table','room','corner','curtain']) {
    it('can seek and replan '+id+' without moving any recorded sample or contact', async () => {
      const take = await recording(id)
      const samples = take.samples.slice(), hits = structuredClone(take.hits)
      const track = directorTrack(take,aspect)
      const {shots} = filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
      const chapterTimes = chapters(take).map(c => c.t)
      const times = [...chapterTimes, ...thumbnailTimes(take), take.duration,
        ...track.flatMap(s=>[s.t,s.end-1e-7,s.t+(s.end-s.t)*.37])]
      const linear = times.sort((a,b)=>a-b).map(t=>direct(take,t,aspect))
      // Evict the first plan, then visit the original samples in a different order.
      for (const a of [.46,1,2.6,3.8]) direct(take,.13,a)
      let seed = 41
      const order = Array.from(times.keys(), i=>({i,n:seed=seed*16807%2147483647})).sort((a,b)=>a.n-b.n)
      for (const {i} of order) {
        expect(direct(take,times[i],aspect)).toEqual(linear[i])
        expect(viewAt(shots,times[i])).toEqual(linear[i])
      }
      expect(directorTrack(await recording(id),aspect)).toEqual(track)
      expect(take.samples.every((x,i) => x === samples[i])).toBe(true)
      expect(take.hits).toEqual(hits)
    }, 20000)

    it('clears fixed geometry between every key in '+id+' and cuts on the incoming key', async () => {
      const take = await recording(id)
      const boxes = obstacles(take)
      for (const ratio of [.47,aspect,2.6]) {
        const track = directorTrack(take,ratio)
        let end = 0
        for (const s of track) {
          expect(s.t).toBe(end)
          expect(s.end).toBeGreaterThan(s.t)
          expect(direct(take,s.t,ratio)).toEqual({...s.frames[0],fov:s.fov})
          expect(interpolateView(s,s,s.end)).toEqual({...s.frames.at(-1),fov:s.fov})
          const bad = s.frames.findIndex(({eye,target},i) =>
            ![...eye,...target,s.fov].every(Number.isFinite) || !(s.fov>0 && s.fov<120) ||
            distance(eye,target) < .001 || eye[1] < .012 ||
            (take.machine.space === 'room' ? Math.abs(eye[0])>4.12 || eye[2]<-2.35 : eye[2]<-.46) ||
            blocked(boxes,s.frames[i-1]?.eye ?? eye,eye))
          expect(bad, s.label+' at '+ratio).toBe(-1)
          end = s.end
        }
        expect(end).toBe(take.duration)
      }
    }, 20000)
  }

  it('lets a missed marble leave the picture without chasing it through the back wall', async () => {
    const ramp = {...makePart('ramp','slope'),yaw:Math.PI-.31,pos:[.155,0,.06] as V3,
      length:.47,height:.115,width:.065,bend:0}
    const marble = makePart('marble','runner')
    marble.pos = placeOnRamp(ramp, marble.length)
    const row = {...makePart('domino','untouched'),pos:[-.09,0,-.15] as V3,
      yaw:ramp.yaw,count:5,spacing:.032}
    const take = await simulate({version:1,space:'table',name:'Miss',duration:2.65,views:[],parts:[ramp,marble,row]})
    expect(position(take,marble.id,2.6)[2]).toBeLessThan(-.5)
    expect(take.hits.some(h => h.a===row.id || h.b===row.id)).toBe(false)
    expect(chapters(take)).toEqual([{t:0,label:'Release'}])
    for (const ratio of [.47,aspect,2.6]) {
      const last = direct(take,take.duration,ratio)
      expect(last).toEqual(direct(take,1.75,ratio))
      expect(directorTrack(take,ratio).at(-1)!.end).toBe(take.duration)
      for (const p of [position(take,marble.id,.77),position(take,marble.id,1.2),row.pos]) {
        const {x,y,scale} = project(last,p,ratio)
        expect(scale).toBeGreaterThan(0)
        expect(x).toBeGreaterThan(.05)
        expect(x).toBeLessThan(.95)
        expect(y).toBeGreaterThan(.075)
        expect(y).toBeLessThan(.8)
      }
    }
  })

  it('holds a very short recording without inventing a later impact', async () => {
    const source = await recording('table')
    const duration = 5/source.fps
    const take = {...source,duration, machine:{...source.machine,duration},
      samples:source.samples.slice(0,6*source.keys.length*7),hits:source.hits.filter(h=>h.t<=duration)}
    const shots = directorTrack(take,aspect)
    expect(shots).toHaveLength(1)
    expect(shots[0].end).toBe(duration)
    expect(chapters(take).map(c=>c.label)).not.toContain('Bell')
    expect(thumbnailTimes(take)[0]).toBeLessThan(duration)
    expect(direct(take,duration,aspect).eye.every(Number.isFinite)).toBe(true)
  })

  it('carries the moving marble through the room without a camera snap inside a shot', async () => {
    const take = await recording('room')
    const relay = chapters(take).find(c=>c.label==='Relay')!
    const track = directorTrack(take,aspect)
    const shot = track.find(s=>s.t<relay.t && s.end>relay.t)!
    expect(shot.end-shot.t).toBeGreaterThan(5)
    let fastestTurn = 0, acceleration = 0
    for (const {frames,t,end} of track) {
      const dt = (end-t)/(frames.length-1)
      const dirs = frames.map(({eye,target})=>eye.map((v,i)=>(v-target[i])/distance(eye,target)) as V3)
      for (let i=1;i<frames.length;i++) {
        const angle = 2*Math.asin(distance(dirs[i],dirs[i-1])/2)
        fastestTurn = Math.max(fastestTurn,angle/dt)
        if (i<2) continue
        const delta = frames[i].eye.map((n,k)=>n-2*frames[i-1].eye[k]+frames[i-2].eye[k])
        acceleration = Math.max(acceleration,Math.hypot(...delta)/(dt*dt))
      }
    }
    // A cut is exempt. An accidental jump baked into the dolly is not.
    expect(fastestTurn).toBeLessThan(Math.PI/3)
    expect(acceleration).toBeLessThan(12)
  })

  it('shows both riders at the crown and their separate exits through the glass', async () => {
    const take = await simulate(impossibleTurn())
    const boxes = obstacles(take)
    const events = take.hits.filter(h=>h.type==='signal' && (h.a==='loop' || h.a==='switch') || h.type==='bell' || h.type==='chime')
    expect(events).toHaveLength(6)
    for (const ratio of [.47,aspect,2.6]) for (const h of events) {
      const rider = h.type==='signal' ? h.b : h.a
      const p = position(take,rider,h.t)
      const view = direct(take,h.t,ratio)
      const {x,y,scale} = project(view,p,ratio)
      expect(blocked(boxes,p,view.eye,rider)).toBe(false)
      expect(x>.05 && x<.95 && y>.075 && y<.8 && scale>0).toBe(true)
    }
  }, 20000)

  it('matches the moving marble on the way out of a loop or spiral', async () => {
    const take = await simulate(impossibleTurn())
    const rider = take.hits.find(h=>h.type==='signal' && h.a==='loop')!.b
    for (const ratio of [.47,aspect,2.6]) {
      const track = directorTrack(take,ratio)
      for (const s of track.slice(1)) for (const fps of [24,60]) {
        // Use the very first output frame owned by the incoming shot.
        // An arrival can be a fraction past an exact frame boundary.
        const frame = Math.floor(s.t*fps)
        const first = frame/fps < s.t ? frame+1 : frame
        const at = (t: number) => project(direct(take,t,ratio),position(take,rider,t),ratio)
        const a = at((first-1)/fps), b = at(first/fps)
        expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThan(.13)
        expect(b.scale/a.scale).toBeGreaterThan(.75)
        expect(b.scale/a.scale).toBeLessThan(1.35)
      }
    }
  }, 20000)

  it('holds both the vibrating tip and the socket of a spring', async () => {
    const take = await simulate(highWire())
    const spring = take.machine.parts.find(p=>p.kind==='doorstop')!
    const [x,y,z] = spring.pos
    for (const ratio of [.47,aspect,2.6]) {
      const view = direct(take,take.duration,ratio)
      const cap = project(view,[x,y+spring.height,z],ratio)
      const foot = project(view,[x,y,z],ratio)
      expect(cap.y).toBeGreaterThan(.075)
      expect(foot.y).toBeLessThan(.8)
      expect(foot.y-cap.y).toBeGreaterThan(.18)
    }
  }, 20000)
})
