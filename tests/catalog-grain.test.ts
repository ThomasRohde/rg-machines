import { expect,it } from 'vitest'
import { machine,part } from '../src/collection/tools'
import { simulate } from '../src/physics/simulate'
import { toastGrain } from '../src/art/maps'
import { workshopMeshes } from '../renderer/mesh'

it('passes the workshop tile once for both faces, two loaves and the egg freckle',async()=>{
  const take=await simulate(machine('Toast rack',[
    part('toast','a',[-.14,0,0]),
    part('toast','b',[0,0,0],{material:'walnut'}),
    part('egg','c',[.14,0,0],{material:'maple'}),
  ],1))
  const tiles:Buffer[]=[]
  const map=workshopMeshes(take,new Set(['a','b','c']),[1,0,1],(kind,data)=>{
    if(kind==='grain')tiles.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength))
  })
  const tile=toastGrain()
  expect(tiles).toHaveLength(1)
  expect(tiles[0].length).toBe(256*256*4)
  expect(tiles[0].equals(Buffer.from(tile.image.data as Uint8Array))).toBe(true)
  tile.dispose()
  const coats=(key:string)=>map.get(key+':0')!.filter(s=>s.porous).map(s=>s.finish)
  expect(coats('a')).toEqual(expect.arrayContaining(['crust','crumb']))
  expect(coats('b')).toEqual(expect.arrayContaining(['toastDark','crumbDark']))
  expect(coats('c')).toEqual(['crust'])
})
