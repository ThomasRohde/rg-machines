import { expect,it } from 'vitest'
import { Vector3 } from 'three/webgpu'
import type { Part,Take,V3 } from '../src/model'
import { part,machine } from '../src/collection/tools'
import { cues,synthesize } from '../src/cinema/voices'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { localPoint } from '../src/props/rig'
import { bodies } from '../src/physics/layout'
import { placementProblem } from '../src/documents/placement'
import { shaft,tau } from '../src/props/gearing'
import { crosshead,flyCasting,linkPose } from '../src/props/rotary'
import { tipTurns } from '../src/art/rotary'
import { replay } from './catalog-check'
import { poses } from './catalog-rigging'
import { watertight,movingGap } from './catalog-solids'

function bench(p:Part,wind:number,brake=7.8){
  const motor=part('clockmotor','power',localPoint(p,[0,0,-.166]),{yaw:p.yaw,height:p.height,tune:{wind,brake}})
  p.ends=[shaft(motor),null]
  return machine('From rotary to linear motion',[motor,p],2)
}

function mark(t:Take,p:Part,points:V3[]){
  for(const aspect of [16/9,9/16]){
    let margin=1
    for(let i=0;i<=t.duration*t.fps;i+=3){
      const view=direct(t,i/t.fps,aspect)
      for(const q of points){
        const {x,y}=project(view,localPoint(p,q),aspect)
        margin=Math.min(margin,x,y,1-x,1-y)
      }
    }
    expect(margin).toBeGreaterThan(.03)
  }
}

it.each([-210,0,210])('preserves a %i rpm hand start and the direction of coast',async spin=>{
  const p=part('flywheel','wheel',[0,0,0],{yaw:.61,tune:{spin},material:spin>0?'steel':'brass'})
  const {take}=await replay(machine('Momentum',[p],2))
  const wheel=flyCasting(p)
  watertight(wheel)
  // V - E + F = 2 - 2 × 7 for a connected shell with seven openings.
  expect(new Set(wheel.indices).size-wheel.indices.length/6).toBe(-12)
  const q=poses(take,p,1).at('wheel:0').rotation
  expect(2*Math.atan2(q.z,q.w)*take.fps*60/tau).toBeCloseTo(spin,1)
  const sound=cues(take).find(c=>c.signal==='flywheel'&&c.bearing)
  expect(!!sound).toBe(!!spin)
  if(sound)expect(synthesize(sound,24000).some(x=>Math.abs(x)>.002)).toBe(true)
  expect(placementProblem([{...p,height:.09,length:.211}])).toMatch(/axle/)
})

it('hits the actual turning rim and leaves a passage through a spoke opening',async()=>{
  const p=part('flywheel','p',[0,0,0],{material:'steel',tune:{spin:-110}})
  const ball=part('marble','ball',[.017,.291,0],{length:.024,mass:.018,material:'red'})
  const {take}=await replay(machine('Deflection',[p,ball],2))
  const gap=movingGap(take,p,ball,flyCasting(p))
  expect(gap).toBeGreaterThan(-.000041)
  expect(gap).toBeLessThan(.0001)
  expect(take.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes('p'))).toBe(true)
  // Place a ball in an opening at mid radius. A solid disc ejects it.
  const window=part('marble','inside',[.046,.166,0],{length:.014,mass:.008})
  const {take:rest}=await replay(machine('Clearance',[{...p,tune:{spin:0}},window],2))
  const a=poses(rest,p,3).at('inside:0').position
  expect(a.y).toBeLessThan(.1726)
  expect(Math.abs(a.z)).toBeLessThan(.00001)
  expect(movingGap(rest,p,window,flyCasting(p))).toBeGreaterThan(-.000042)
})

it.each([1.04,1.72,3.8])('keeps the rod at %s strokes and the shoe on the slide',async rod=>{
  const p=part('crank','p',[0,0,0],{yaw:.47,tune:{rod}}),d=p.length
  const {left,right,centre}=crosshead(p)
  expect(left).toBeGreaterThan(.546*d)
  expect(centre-d*.5+d*.205-left).toBeGreaterThan(.14*d)
  expect(right-centre).toBeGreaterThan(.705*d)
  for(let i=0;i<360;i++){
    const {x,y,end}=linkPose(p,tau*i/360)
    expect(Math.hypot(end-x,y)).toBeCloseTo(rod*d,9)
  }
  const {take,moving}=await replay(bench(p,rod===1.04?-9:5,5),t=>{
    let drift=0,far=0,pitch=0
    for(let i=0;i<=t.duration*t.fps;i++){
      const {at}=poses(t,p,i)
      const a=at('p:0'),b=at('p:1').position
      const wrist=new Vector3(-d/2,0,0).applyQuaternion(a.rotation).add(a.position)
      drift=Math.max(drift,Math.abs(b.y-p.height),Math.abs(b.z-d*.124))
      pitch=Math.max(pitch,Math.abs(Math.hypot(b.x-wrist.x,b.y-wrist.y)-rod*d))
      far=Math.max(far,b.x-centre+d/2)
    }
    expect(pitch).toBeLessThan(1e-6)
    expect(drift).toBeLessThan(1e-6)
    expect(far).toBeCloseTo(d,3)
  })
  expect(moving.length).toBeGreaterThan(1)
  expect(take.hits.some(h=>h.type==='impact'&&h.a===h.b)).toBe(false)
  expect(cues(take).find(c=>c.signal==='crank'&&c.bearing)?.bearing?.teeth).toBe(2)
  mark(take,p,[[right,p.height,.124*d],[-.562*d,p.height,.306*d],[0,p.height+.558*d,0]])
})

it.each([9,38,65])('keeps the %i percent cam clear of its guide and on the roller',async lift=>{
  const p=part('cam','p',[0,0,0],{yaw:.63,tune:{lift}}),d=p.length
  const {take,moving}=await replay(bench(p,lift===65?-11:5,lift===65?5.5:7.8),t=>{
    let gap=1,runout=0,lo=1,hi=0
    for(let i=0;i<=t.fps*t.duration;i++){
      const {at}=poses(t,p,i)
      const a=at('p:0'),b=at('p:1').position
      const cam=new Vector3(0,-d*.005*lift,0).applyQuaternion(a.rotation).add(a.position)
      gap=Math.min(gap,b.distanceTo(cam)-.574*d)
      runout=Math.max(runout,Math.hypot(b.x,b.z))
      lo=Math.min(lo,b.y-p.height)
      hi=Math.max(hi,b.y-p.height)
    }
    expect(gap).toBeGreaterThan(-1e-6)
    expect(runout).toBeLessThan(1e-6)
    expect(hi-lo).toBeGreaterThan(d*lift*.0097)
    expect(hi-.086*d).toBeLessThanOrEqual(.839*d+1e-6)
    expect(lo+.7705*d).toBeGreaterThan(.961*d)
    expect(lo-.116*d).toBeGreaterThan(.094*d)
    const turns=tipTurns(t,p)
    expect(Math.abs(turns.at(-1)!)).toBeGreaterThan(tau)
  })
  expect(moving.length).toBeGreaterThan(2)
  expect(take.hits.filter(h=>h.type==='signal'&&h.a==='p')).toHaveLength(1)
  mark(take,p,[[0,p.height-(.5+lift*.005)*d,0],[0,p.height+1.7985*d,0]])
})

it('stays at rest on the low point of a very small unloaded cam',async()=>{
  const p=part('cam','p',[-.76,0,2.34],{material:'brass',length:.0435,height:.272,mass:.0077,tune:{lift:9}})
  const {take}=await replay(machine('Dwell',[p],2,'room'))
  const turns=tipTurns(take,p)
  expect(Math.max(...turns.map(Math.abs))).toBeLessThan(.001)
  expect(cues(take).some(c=>c.signal==='cam')).toBe(false)
})

it('raises a separate weight on the moving maple platform',async()=>{
  const p=part('cam','p',[0,0,0])
  const m=bench(p,5)
  const pin=part('weight','pin',[0,.109+.087*1.2575+.0001,0],{mass:.026,height:.046,length:.031})
  m.parts.push(pin)
  const {take}=await replay(m)
  const stock=bodies(pin)[0].shapes
  let worst=1,peak=0
  for(let i=0;i<=take.fps*take.duration;i++){
    const {at}=poses(take,p,i)
    const load=at('pin:0'),floor=at('p:1').position.y+.8735*p.length
    const axis=new Vector3(0,1,0).applyQuaternion(load.rotation)
    const bottom=Math.min(...stock.map(s=>s.pos[1]*axis.y-.5*(
      Math.hypot(axis.x,axis.z)*s.size[0]+Math.abs(axis.y)*s.size[1])))
    peak=Math.max(peak,load.position.y)
    worst=Math.min(worst,load.position.y+bottom-floor)
  }
  expect(worst).toBeGreaterThan(-.000041)
  expect(peak).toBeGreaterThan(pin.pos[1]+pin.height/2+.03)
})
