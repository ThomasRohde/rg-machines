import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Take, V3 } from '../model'
import { openFile } from '../documents/format'
import { impossibleTurn } from '../collection/turns'
import { highWire } from '../collection/wire'
import { simulate } from '../physics/simulate'
import { aspect, poseAt } from '../cinema/filmPlan'
import { project } from '../cinema/framing'
import { diff } from '../props/skin'
import { compile, fromAutomatic } from './compiler'
import { defaults, type Style } from './types'
import { analyzeTake, diagnose, planDirection } from './planner'
import { filmAt, speedAt, takeAt } from './time'
import { sceneFor } from './planner-scene'
import { turn } from './planner-review'
import { performancePath } from './planner-path'

async function recording(name:string):Promise<Take>{
  const data=await openFile(new Blob([readFileSync('review/'+name+'.rgtake')]))
  if(!('samples' in data))throw Error('Missing recording')
  return data
}

function plan(take:Take,style:Style='One Take'){
  const auto=planDirection(take,style,defaults)
  return compile(fromAutomatic('test','Test',style,defaults,auto),take)
}

describe('Automatic filmmaking',()=>{
  it('uses downstream transfers and simultaneous signals, retaining the original hit indices',async()=>{
    const take=await recording('table')
    const actions=analyzeTake(take)
    const striker=actions.find(a=>a.subject==='lever'&&a.receiver==='striker'&&a.event!==undefined)!
    expect(striker.importance).toBeGreaterThan(.8)
    expect(striker.t).toBe(take.hits[striker.event!].t)
    expect(striker.companions).toContain('bell')
    const curtain=analyzeTake(await recording('curtain'))
    expect(curtain.some(a=>a.companions?.includes('gear'))).toBe(true)
  })

  it('carries the whole room journey in one continuous setup with a measured approach and finale',async()=>{
    const take=await recording('room')
    const samples=take.samples.slice(),hits=structuredClone(take.hits)
    const movie=plan(take)
    const {timing,shots}=movie
    expect(shots).toHaveLength(1)
    expect(timing.duration).toBeGreaterThan(30)
    expect(timing.duration).toBeLessThan(35)
    expect(speedAt(timing,filmAt(timing,4))).toBeCloseTo(1,8)
    for(const landmark of [8.2,15.58,24.87])expect(speedAt(timing,filmAt(timing,landmark))).toBeLessThan(.58)
    const [shot]=shots
    const dt=timing.duration/(shot.frames.length-1)
    let fastest=0,acceleration=0,jerk=0
    let velocity:V3|undefined,change:V3|undefined
    const scene=sceneFor(take),path=performancePath(take)
    for(let i=1;i<shot.frames.length;i++){
      const a=poseAt(shot,(i-1)*dt),b=poseAt(shot,i*dt)
      const now=takeAt(timing,i*dt),last=takeAt(timing,(i-1)*dt)
      expect(scene.collision(a.eye,b.eye,last,now)).toBe(false)
      const {x,y}=project(b,path(now).focus.p,aspect)
      expect(x>.09&&x<.91&&y>.09&&y<.91).toBe(true)
      fastest=Math.max(fastest,turn(a,b)/dt)
      const delta=diff(b.eye,a.eye)
      if(velocity){
        const d=diff(delta,velocity)
        acceleration=Math.max(acceleration,Math.hypot(...d)/dt**2)
        if(change)jerk=Math.max(jerk,Math.hypot(...diff(d,change))/dt**3)
        change=d
      }
      velocity=delta
    }
    expect(fastest).toBeLessThan(1.25)
    expect(acceleration).toBeLessThan(4.5)
    expect(jerk).toBeLessThan(27)
    expect(shot.frames[0].focus).toBeLessThan(shot.frames[82].focus)
    expect(shot.frames.at(-1)!.focus).toBeGreaterThan(shot.frames.at(-52)!.focus)
    const renamed={...take,machine:{...take.machine,name:'Another machine'}}
    expect(plan(renamed).shots).toEqual(shots)
    expect(take.samples.every((x,i)=>x===samples[i])).toBe(true)
    expect(take.hits).toEqual(hits)
  },20000)

  for(const name of ['table','curtain','corner','turns','wire']){
    it('can compile and seek a continuous journey through '+name,async()=>{
      const take=name==='turns'?await simulate(impossibleTurn()):name==='wire'?await simulate(highWire()):await recording(name)
      const movie=plan(take)
      expect(movie.shots).toHaveLength(1)
      const shot=movie.shots[0]
      expect(shot.t).toBe(0)
      expect(shot.end).toBe(movie.timing.duration)
      expect(takeAt(movie.timing,shot.end)).toBe(take.duration)
      const end=movie.view(shot.end)
      const frame=poseAt(shot,.5)
      expect(movie.view(.5)).toEqual({eye:frame.eye,target:frame.target,fov:frame.fov})
      expect(movie.view(shot.end)).toEqual(end)
      expect(diagnose(take,movie.timing,movie.shots).filter(f=>f.kind==='Clearance')).toEqual([])
      if(take.solverSamples)expect(plan({...take,solverSamples:undefined}).shots).toEqual(movie.shots)
    },25000)
  }

  it('cuts with the domino wave and holds through the retimed strike',async()=>{
    const take=await recording('table')
    const {timing,shots}=plan(take,'Cinematic')
    expect(shots.length).toBeGreaterThan(1)
    const cut=shots[1].t
    expect(turn(poseAt(shots[0],cut),poseAt(shots[1],cut))).toBeGreaterThan(.31)
    for(const cue of analyzeTake(take).filter(a=>a.event!==undefined&&a.importance>.68)){
      const at=filmAt(timing,cue.t)
      expect(speedAt(timing,at)).toBeLessThan(.6)
      expect(shots.every(s=>Math.abs(s.t-at)>.18)).toBe(true)
      expect(takeAt(timing,at)).toBeCloseTo(cue.t,8)
    }
    expect(speedAt(timing,.4)).toBeCloseTo(1,8)
    expect(plan(take,'Documentary').timing.duration).toBe(take.duration)
    expect(plan(take,'Spectacular').timing.duration).toBeGreaterThan(timing.duration)
    const quiet=planDirection(take,'Cinematic',{...defaults,slow:0,cuts:0})
    expect(quiet.shots).toHaveLength(1)
    expect(quiet.timing.duration).toBe(take.duration)
  },12000)

  it('keeps the falling body and both of its contacts together before revealing the next mechanism',async()=>{
    const take=await recording('curtain')
    const {shots,timing,actions}=planDirection(take,'Cinematic',defaults)
    const contacts=actions.filter(a=>a.event!==undefined&&a.subject==='ball')
    expect(contacts[0].receiver).toBe('hatch')
    expect(contacts[1].receiver).toBe('car')
    expect(shots[0].end).toBeGreaterThan(filmAt(timing,contacts[1].t))
    const path=performancePath(take)
    const cork=actions.find(a=>a.subject==='cork'&&a.event===undefined)!
    const time=(cork.t+cork.end)/2,at=filmAt(timing,time)
    const view=poseAt(shots.find(s=>s.t<=at&&s.end>=at)!,at)
    const {focus}=path(time)
    expect(project(view,focus.p,aspect).scale*2*focus.radius).toBeGreaterThan(.23)
  },12000)

  it('checks between sparse user keys, including moving parts and set edges',async()=>{
    const take=await recording('table')
    const movie=plan(take)
    const scene=sceneFor(take),x=take.keys.indexOf('marble:0')*7
    const p=[0,1,2].map(j=>take.samples[x+j]) as V3
    expect(scene.collision(p,p,0,0)).toBe(true)
    const lens={...movie.shots[0].frames[0],eye:[0,.23,1] as V3}
    const broken={...movie.shots[0],frames:[lens,{...lens,eye:[0,.23,-.71] as V3}]}
    expect(diagnose(take,movie.timing,[broken]).some(f=>f.kind==='Clearance')).toBe(true)
  })
})
