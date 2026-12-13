import { describe, it, expect } from 'vitest'
import type { Machine, Take } from '../model'
import { makePart } from '../physics/layout'
import { checkedTake, designFile, designLink, machineFrom, openFile, readLink, takeFile } from './format'

const machine: Machine = {version:1, name:'Øresund · 石',space:'room',parts:[makePart('marble','ball')],views:[],duration:2}
machine.parts[0].pos[1]=5-machine.parts[0].length/2
const take: Take = {
  machine, duration: 2, hz: 120, fps: 1, computeMs: 1.33, hits: [{t:1,a:'ball',b:'',type:'impact',impulse:0.11,pos:[0,0,0]}],
  keys:['ball:0'], samples:new Float32Array([0,5,0,0,0,0,1, 0,1,0,0,0,0,1, 0,0.3,1,0.707107,0,0,0.707107])
}
describe('portable designs and recordings', () => {
  it('round trips a design with Unicode and no local dependencies', async () => {
    const link = new URL(await designLink(machine, 'https://example.test/rg/?gpu=gl#old'))
    expect(link.search).toBe('')
    expect(link.pathname).toBe('/rg/')
    expect(link.hash).toMatch(/^#m=[a-zA-Z0-9_-]+$/)
    expect(await readLink(link.hash)).toEqual(machine)
    expect(await openFile(designFile(machine))).toEqual(machine)
  })
  it('preserves every frame and hit in a portable take', async () => {
    const bytes = await takeFile(take)
    expect(await openFile(bytes)).toEqual(take)
    await expect(openFile(bytes.slice(0, -6))).rejects.toThrow()
  })
  it('rejects unknown data and excessive costs', async () => {
    expect(() => machineFrom({...machine, version: 2})).toThrow()
    expect(() => machineFrom({...machine, parts: [...machine.parts, ...machine.parts]})).toThrow()
    expect(() => machineFrom({...machine, parts: [{...machine.parts[0],mass: Infinity}]})).toThrow()
    expect(() => machineFrom({...machine, parts: [{...makePart('domino','d'),count: 1e6}]})).toThrow()
    await expect(readLink('#m=*.')).rejects.toThrow()
    await expect(openFile(new Blob(['bad file']))).rejects.toThrow()
    expect(() => checkedTake(take,take.samples.subarray(0,4))).toThrow()
    expect(() => checkedTake(take,take.samples.slice().fill(NaN))).toThrow()
  })
  it('rejects inconsistent takes before opening the editor or replacing a draft',async()=>{
    const hit=take.hits[0]
    for (const patch of [
      {duration:1}, {keys:[]}, {keys:['ball:8']},
      {hits:[hit,{...hit,t:.75}]}, {hits:[{...hit,type:'bell'}]}, {hits:[{...hit,a:'lost'}]},
    ]) {
      expect(()=>checkedTake({...take,...patch},take.samples)).toThrow()
    }
    const encoded=await takeFile({...take,keys:['unknown:0']})
    await expect(openFile(encoded)).rejects.toThrow('does not match')
    const moved=take.samples.slice()
    moved[0]=.005
    expect(()=>checkedTake(take,moved)).toThrow('Initial')
    const bell=makePart('bell','chime')
    bell.pos[0]=1
    const impossible=await takeFile({...take,machine:{...machine,parts:[...machine.parts,bell]},
      hits:[{...hit,type:'bell',b:'chime'}]})
    await expect(openFile(impossible)).rejects.toThrow('outside the bell')
  })
  it('keeps large designs portable when the link budget runs out',async()=>{
    const parts=Array.from({length:192},(_,i)=>({
      ...makePart('support',crypto.randomUUID()+crypto.randomUUID()),name:crypto.randomUUID()+crypto.randomUUID(),
      group:crypto.randomUUID()+crypto.randomUUID(),pos:[i*.25,0,0] as [number,number,number],
      yaw:i*.002536411924817, friction:.3+i*.001236481234684,
    }))
    const large={...machine,parts}
    expect(await openFile(designFile(large))).toEqual(large)
    await expect(designLink(large,'https://example.test/')).rejects.toThrow('Too large')
  })
})
