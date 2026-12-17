import {expect,it} from 'vitest'
import {kinds} from '../src/model'
import {choiceId} from '../src/catalog/catalog'
import {catalog,families} from '../src/catalog/inventory'
import {PerspectiveCamera} from 'three/webgpu'
import {volume} from '../src/documents/placement'
import {count,onDeck,shelf} from './catalog-shelf'

it('gives every catalog choice one place in the worker comparisons',()=>{
  const keys:string[]=[],ids:string[]=[],parts=new Set<string>()
  for(let i=0;i<count;i++){
    const {cases,design}=shelf(i)
    expect(design.parts).toHaveLength(cases.length)
    expect(cases.length).toBeGreaterThan(0)
    expect(cases.length).toBeLessThanOrEqual(9)
    for(const [j,{choice,key}] of cases.entries()){
      const part=design.parts[j]
      expect(part,key).toEqual({...catalog.sample(choice),id:part.id,pos:part.pos})
      expect(volume(part).aabb.min.y,key).toBeCloseTo(0,8)
      expect(key).toBe(choiceId(choice))
      keys.push(key)
      ids.push(part.id)
      parts.add(part.kind)
    }
  }
  expect([...parts].sort()).toEqual([...kinds].sort())
  expect(new Set(ids).size).toBe(ids.length)
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys.sort()).toEqual(families.flatMap(f=>f.variants.flatMap(v=>
    f.finishes.map(finish=>[f.id,v.id,finish].join('/')))).sort())
  expect(()=>shelf(count)).toThrow('Empty shelf')
})

it('requires floor beneath all four corners, including the uphill edge of a low shot',()=>{
  const lens=new PerspectiveCamera(21,16/9,.001,100)
  function view(x:number,y:number,z:number){
    lens.position.set(x,y,z+1)
    lens.lookAt(x,0,z)
    lens.updateMatrixWorld()
    return onDeck(lens)
  }
  expect(view(0,.61,.44)).toBe(true)
  expect(view(0,.14,.44)).toBe(false)
  expect(view(0,.61,-2.36)).toBe(false)
  expect(view(4.01,.61,.44)).toBe(false)
  expect(view(-4.01,.61,.44)).toBe(false)
})
