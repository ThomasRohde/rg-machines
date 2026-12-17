import { afterEach, expect, it, vi } from 'vitest'
import type { Hit, Take } from '../src/model'
import { machine, part } from '../src/collection/tools'
import { siteHost } from './site-host'
import { rates, track, trajectory } from '../src/site-tools/motion'
import { state, waterMeter } from '../src/site-tools/readings'
import { diagnose, approach } from '../src/site-tools/diagnose'
import { query, trace } from '../src/site-tools/events'

afterEach(()=>vi.unstubAllGlobals())

function sample():Take {
  const marble=part('marble','ball',[0,0,0]),bell=part('bell','finish',[0,0,0])
  const p=part('chime','bar',[0,0,0])
  const hits:Hit[]=[
    {type:'roll',a:'ball',b:'',pos:[0,0,0],t:.12,impulse:.001},
    {type:'chime',a:'ball',b:'bar',pos:[0,.01,0],t:.2,impulse:.2},
    {type:'impact',a:'ball',b:'bar',pos:[0,.01,0],t:.3,impulse:.3},
    {type:'bell',a:'finish',b:'ball',pos:[0,.12,.03],t:.4,impulse:.12},
    {type:'bell',a:'ball',b:'finish',pos:[0,.12,.03],t:.5,impulse:.09},
  ]
  const poses=[0,.5,1].flatMap((t,i)=>{
    const sign=i===1?-1:1
    return [t,i===1?.4:0,0,0,0,sign*Math.sin(t*.5),sign*Math.cos(t*.5)]
  })
  return {machine:machine('Test',[marble,p,bell],1),samples:new Float32Array(poses),keys:['ball:0'],
    duration:1,hits,fps:2,hz:240,computeMs:1}
}

it('interpolates orientations across quaternion sign flips and measures every frame between requested points',()=>{
  const take=sample(),t=track(take,'ball')
  expect(rates(t,.5)).toMatchObject({velocityMmPerSecond:[1000,0,0],angularRadPerSecond:[expect.closeTo(0),expect.closeTo(0),expect.closeTo(1)]})
  expect(state(take,.25,['ball']).bodies[0]).toMatchObject({basis:'interpolated',positionMm:[250,200,0]})
  expect(state(take,.5,['finish']).bodies[0]).toMatchObject({basis:'layout'})
  expect(trajectory(t,0,1,2,undefined,300)).toMatchObject({travelMm:expect.closeTo(1280.62485,3),
    maxDisplacementMm:1000,highestSeconds:.5,firstUpwardCrossing:{interpolatedSeconds:expect.closeTo(.375)}})
  expect(()=>track(take,'ball','bar:0')).toThrow('bodyId')
  expect(()=>t.at(1.1)).toThrow('0 to 1')
})

it('preserves canonical event IDs through filtering, both strike orders, and bidirectional traces',()=>{
  const r={take:sample(),source:'simulation' as const,takeId:'run'}
  expect(query(r,{participant:'actor',partIds:['finish'],limit:1})).toMatchObject({total:2,nextOffset:1,
    events:[{eventId:'run:2',actorId:'finish',impulseNs:.12,positionMm:[0,120,30]}]})
  expect(query(r,{partIds:['bar','ball'],participant:'both',minImpulseNs:.25})).toMatchObject({events:[{eventId:'run:1'}]})
  expect(query(r,{type:'music',toSeconds:.3})).toMatchObject({events:[{eventId:'run:0',nominalHz:expect.any(Number)}]})
  expect(trace(r,'forward','run:0').steps.at(-1)).toHaveProperty('type','bell')
  expect(trace(r,'backward',undefined,'finish').steps.at(-1)).toHaveProperty('type','chime')
  expect(()=>query(r,{eventId:'stale:3'})).toThrow('eventId')
})

it('uses completed rate bins and never treats unrecorded readings as zero',()=>{
  const t=sample(),p=part('tank','tank',[0,0,0])
  expect(waterMeter(t,p,0)).toBeUndefined()
  t.water={levels:[{id:p.id,rows:[5000,0,0,4000,150,15,3000,150,30]}],initial:.0004,held:.0004,absorbed:0,flying:0,drained:0,spilled:0}
  expect(waterMeter(t,p,.1)).toMatchObject({levelFraction:.35,estimatedOutMl:10,estimatedOverflowMl:1})
  expect(waterMeter(t,p,1)).toMatchObject({estimatedOutMl:20,estimatedOverflowMl:3})
})

it('binds filters and measurements to the granted take and rejects unknown references',async()=>{
  const take=sample(),{s,tools,call}=await siteHost('inspect',take.machine)
  s.take=take
  s.mode='watch'
  const takeId=tools.recording()!.takeId
  expect(call('get_state_at_time',{takeId,partIds:['ball'],timeSeconds:0})).toHaveProperty('totalBodies',1)
  expect(call('get_state_at_time',{takeId,timeSeconds:1.02})).toHaveProperty('error','INVALID_OPERATION')
  expect(call('query_events',{takeId,partIds:['nope']})).toHaveProperty('error','UNKNOWN_PART')
  expect(call('trace_chain',{takeId,direction:'backward',eventId:'fake'})).toHaveProperty('error')
  expect(call('get_trajectory',{takeId,partId:'ball',samples:33})).toHaveProperty('error','INVALID_INPUT')
  expect(call('get_trajectory',{takeId,partId:'ball',toSeconds:.1,fromSeconds:.5})).toHaveProperty('error')
  expect(call('query_events',{takeId:'other'})).toHaveProperty('error','STALE_TAKE')
})

it('separates missing and repeated events from calculated proximity and possible causes',()=>{
  const take=sample()
  const p=part('chime','silent',[.5,.4,0])
  take.machine.parts.push(p)
  const report=diagnose(take,['finish','silent'])
  expect(report.recorded).toMatchObject({missingOutcomes:['silent'],repeated:[{partId:'finish',count:2}]})
  expect(approach(take,'ball',undefined,p)).toMatchObject({minDistanceMm:expect.closeTo(0),timeSeconds:.5})
  expect(report.hypotheses).toHaveLength(1)
  expect(()=>diagnose(take,[],2)).toThrow('time')
})
