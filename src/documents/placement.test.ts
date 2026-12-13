import { describe, it, expect } from 'vitest'
import type { Machine, Part } from '../model'
import { makePart, worldPoint } from '../physics/layout'
import { suggestedPart, openMounts, placementProblem, overlap, rotate, translate, supportTop, units } from './placement'
import { breakfast,room } from '../physics/examples'

const doc: Machine = {version:1, name:'Test',space:'table',parts:[],duration:6,views:[]}
describe('placement', () => {
  it('warns about a removed mount and accepts the actual supports at either scale',()=>{
    for (const scene of [breakfast(),room()]) {
      expect(openMounts(scene).map(p=>p.name)).toEqual([])
      const parts=scene.parts.filter(p=>p.id!=='plinth')
      expect(openMounts({...scene,parts}).map(p=>p.id)).toEqual(['bell'])
    }
  })
  it('rejects local inversion of a swept ramp, including a mirrored bend',()=>{
    const chute={...makePart('ramp','chute'),height:.19,bend:.048}
    for(const bend of [.08,.10,-.1]) expect(placementProblem([{...chute,bend}])).toContain('bends too sharply')
    expect(placementProblem([chute])).toBeUndefined()
  })
  it('distinguishes a fastened overhang from a mount clear of the board edge',()=>{
    const support=makePart('support','foot')
    const overhang={...doc,parts:translate([support],[0,0,.26])}
    expect(openMounts(overhang)).toHaveLength(0)
    expect(openMounts({...doc,parts:translate([support],[0,0,.32])})).toHaveLength(1)
  })
  it('reserves separate lanes for either direction of a switchback',()=>{
    const chute=breakfast().parts[0]
    for (const sign of [-1,1]) {
      expect(placementProblem([{...chute,bend:sign*chute.bend}])).toBeUndefined()
      expect(placementProblem([{...chute,bend:sign*.04}])).toContain('half span')
    }
  })
  it('can assemble an independent machine from shelf defaults', () => {
    const parts: Part[] = []
    for (const kind of ['ramp','marble','domino','bell'] as const) {
      parts.push(suggestedPart({...doc, parts},kind))
    }
    expect(placementProblem(parts)).toBeUndefined()
    expect(parts[1].pos[1]).toBeGreaterThan(0.1)
    expect(overlap(parts[1], {...parts[1]})).toBe(true)
    expect(overlap(parts[0],parts[1])).toBe(false)
  })
  it('keeps millimetre nudges independent of view scale', () => {
    const p = makePart('weight','w')
    p.pos=[1.234,0,0]
    const [moved] = translate([p],[0.001,0,0])
    expect(moved.pos).toEqual([1.235,0,0])
    expect(rotate([moved],[0,0,0], Math.PI/2)[0].pos).toEqual([0,0,-1.235])
    expect(p.pos).toEqual([1.234,0,0])
    expect(units(moved.pos[0]-p.pos[0])).toBe('1 mm')
  })
  it('can place a weight on the lower bench and detects crossing the board at its edge',()=>{
    const w=makePart('weight','w')
    w.pos=[.7,supportTop([],.7,0),0]
    expect(w.pos[1]).toBeCloseTo(-.0335)
    expect(placementProblem([w])).toBeUndefined()
    expect(placementProblem(translate([w],[-.07,0,0]))).toContain('work surface')
    expect(placementProblem([w],undefined,'room')).toContain('floor')
  })
  it('accepts a resting part on a rotated support and detects a buried one', () => {
    const p = makePart('support','s')
    p.yaw = Math.PI/3
    const a = worldPoint(p,[0.085,0,0])
    const w = makePart('weight','w')
    w.pos=[a[0],supportTop([p],a[0],a[2]),a[2]]
    expect(w.pos[1]).toBe(p.height)
    expect(placementProblem([p,w])).toBeUndefined()
    expect(placementProblem([p,...translate([w],[0,-0.01,0])])).toContain('overlap')
  })
})
