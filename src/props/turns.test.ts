import { describe, expect, it } from 'vitest'
import type { Part, Take } from '../model'
import { connection, openMounts, placementProblem } from '../documents/placement'
import { checkedTake } from '../documents/format'
import { Editor } from '../documents/editor'
import { simulate } from '../physics/simulate'
import { machine, part, onTrack } from '../collection/tools'
import { impossibleTurn } from '../collection/turns'
import { railPosition } from './turns-layout'
import { timeline } from '../cinema/timeline'

async function roll(...parts:Part[]) {
  expect(placementProblem(parts,undefined,'room')).toBeUndefined()
  return simulate(machine('Test',parts,3,'room'))
}
function xyz(t:Take,s:number) {
  const offset=(Math.round(s*t.fps)*t.keys.length+t.keys.indexOf('ball:0'))*7
  return t.samples.slice(offset,offset+3)
}
const event=(t:Take,id='guide')=>t.hits.find(h=>h.type==='signal' && h.a===id)
const guide=(kind:Part['kind'],y=0)=>part(kind,'guide',[0,y,0])
const start=(p:Part,d=.032)=>connection(part('marble','ball',[0,0,0],{length:d,mass:.045}),p)!.part

describe('Open guides',()=>{
  it.each(['tube','funnel'] as const)('a %s admits the small ball and catches an oversized one',async k=>{
    const p=guide(k,.57)
    const free=await roll(p,start(p,.035))
    const blocked=await roll(p,start(p,.107))
    expect(xyz(free,.9)[1]).toBeLessThan(.02)
    expect(xyz(blocked,1.8)[1]).toBeGreaterThan(.61)
    if(k==='funnel')expect(xyz(free,.21)[0]).toBeLessThan(.024)
  })
  it('the bank turns the marble through a quarter circle, a level lane cannot start it',async()=>{
    const p=guide('bank',.57),flat={...p,height:0,angle:0}
    const moving=await roll(p,start(p)),still=await roll(flat,start(flat))
    expect(xyz(moving,1)[2]).toBeGreaterThan(.20)
    expect(xyz(still,1)[2]).toBeLessThan(-.2)
  })
  it('the valley trades height and speed, a central start stays still',async()=>{
    const p=guide('halfpipe'),ball=start(p)
    const t=await roll(p,ball)
    expect(xyz(t,.6)[0]).toBeGreaterThan(.15)
    expect(xyz(t,1.2)[0]).toBeLessThan(-.15)
    expect(xyz(await roll(p,{...ball,pos:railPosition(p,ball.length,.5)}),2)[0]).toBeCloseTo(0,3)
  })
  it('a slalom takes longer than the unobstructed drop and only counts a real exit',async()=>{
    const p=guide('pegboard',.57),ball=start(p)
    const t=await roll(p,ball),miss=await roll(p,{...ball,pos:[.179,ball.pos[1],0]})
    expect(event(t)?.t).toBeGreaterThan(.65)
    expect(event(miss)).toBeUndefined()
    expect(xyz(t,.6)[1]-xyz(miss,.6)[1]).toBeGreaterThan(.5)
  })
  it('the spiral descends through opposite quadrants and needs an upper entry',async()=>{
    const p=guide('spiral'),ball=start(p)
    const t=await roll(p,ball)
    expect(xyz(t,.6)[0]).toBeGreaterThan(.12)
    expect(xyz(t,1.2)[0]).toBeLessThan(-.13)
    expect(event(t)?.t).toBeGreaterThan(2)
    expect(event(await roll(p,{...ball,pos:railPosition(p,ball.length,1)}))).toBeUndefined()
    expect(placementProblem([{...p,height:.12,tune:{turns:5}}])).toMatch(/descent/)
  })
  it('the one-way flap opens from the left and its stop holds from the right',async()=>{
    const p=guide('flap')
    for(const sign of [1,-1]){
      const lead=part('ramp','ramp',[-sign*.22,0,0],{length:.33,height:.115,profile:'straight',bend:0,yaw:sign>0?0:Math.PI})
      const t=await roll(p,lead,onTrack(lead,'ball',.032,.08))
      expect(Boolean(event(t))).toBe(sign===1)
      if(sign===1)expect(xyz(t,.8)[0]).toBeGreaterThan(.2)
      else expect(xyz(t,.8)[0]).toBeGreaterThan(0)
    }
  })
  it('a marble can descend all seven steps, a wider gap stops the handoff',async()=>{
    const p=guide('stairs')
    for(const gap of [.2,.22]){
      const lead=part('ramp','ramp',[-.162-gap,p.height,0],{length:.33,height:.115,profile:'straight',bend:0})
      const t=await roll(p,lead,onTrack(lead,'ball',.032,.08))
      expect(Boolean(event(t))).toBe(gap===.2)
      expect(xyz(t,1.8)[0]>0).toBe(gap===.2)
    }
  })
})
describe('The Impossible Turn',()=>{
  it('a second entrance needs a trip, both high starts clear the crown and each takes a different exit',async()=>{
    const doc=impossibleTurn()
    expect(openMounts(doc)).toEqual([])
    const t=await simulate(doc)
    expect(t.hits.filter(h=>h.type==='signal'&&h.a==='loop').map(h=>[h.b,h.result])).toEqual([['red',undefined],['blue',undefined]])
    expect(event(t,'switch')?.b).toBe('red')
    expect(t.hits.find(h=>h.result==='alternate')?.b).toBe('blue')
    expect(t.hits.some(h=>h.type==='bell' && h.a==='red')).toBe(true)
    const solo=await simulate({...doc,parts:doc.parts.filter(p=>p.id!=='red')})
    expect(solo.hits.some(h=>h.result==='alternate')).toBe(false)
    expect(solo.hits.some(h=>h.type==='bell' && h.a==='blue')).toBe(true)
  },12000)
  it('lowering the start keeps exact seats, records where support was lost and leaves hand edits alone',async()=>{
    const e=new Editor(impossibleTurn())
    const before=e.doc
    e.modify(e.doc.parts[0],{height:.85})
    expect(placementProblem(e.doc.parts,undefined,'room')).toBeUndefined()
    const t=await simulate(e.doc)
    const results=checkedTake(t,t.samples).hits.filter(h=>h.result==='lost')
    expect(results).toHaveLength(2)
    expect(results[0].pos[1]).toBeGreaterThan(1.7)
    expect(results[0].pos[0]).toBeGreaterThan(-1)
    expect(timeline(t).find(c=>c.kind==='loop')?.thumbnail).toBe(results[0].t)
    expect(event(t,'helix')).toBeUndefined()
    e.undo()
    expect(e.doc).toBe(before)
    const ball=e.doc.parts[1]
    e.modify(ball,{pos:[ball.pos[0]+.0001,ball.pos[1],ball.pos[2]]})
    e.modify(e.doc.parts[0],{height:.85})
    expect(e.doc.parts[1].pos[1]).toBe(ball.pos[1])
  },12000)
})
