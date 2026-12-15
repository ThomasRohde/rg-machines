import { expect,it } from 'vitest'
import { workshopMeshes } from '../renderer/mesh'
import { makePart } from '../src/catalog/mechanisms'
import { bodies } from '../src/physics/layout'
import type { Machine, Take } from '../src/model'

it('stages local rigid roots and world-space spring geometry in exposure order',()=>{
  const jack=makePart('jackbox','toy')
  jack.pos=[.22,.04,-.11]
  jack.yaw=.79
  const machine:Machine={version:1,space:'table',name:'Probe',duration:1,parts:[jack],views:[]}
  const roots=bodies(jack)
  const moving=roots.filter(b=>b.motion!=='fixed')
  const poses=moving.flatMap(b=>[...b.pos,...b.rot])
  const lifted=[...poses]
  lifted[2*7+1]+=.08
  const take:Take={machine,keys:moving.map(b=>b.key),fps:1,hz:240,duration:1,
    samples:new Float32Array([...poses,...lifted]),computeMs:0,hits:[]}
  const flex:Float32Array[]=[]
  let bytes=0
  const sections=workshopMeshes(take,new Set(['toy']),[1,0,.5,1],(stream,data)=>{
    if(stream==='flex')flex.push(data as Float32Array)
    else bytes+=data.byteLength
  })
  expect([...sections.keys()]).toEqual(roots.map(b=>b.key))
  const all=[...sections.values()].flat()
  expect(all.reduce((n,s)=>n+s.vertices*32+s.triangles*12,0)).toBe(bytes)
  expect(all.map(s=>s.finish)).toEqual(expect.arrayContaining(['brass','maple','teal','steel']))
  expect(all.filter(s=>s.flex)).toHaveLength(1)
  expect(flex).toHaveLength(4)
  expect(Buffer.from(flex[0].buffer)).toEqual(Buffer.from(flex[3].buffer))
  const high=flex.map(data=>Math.max(...data.filter((_,i)=>i%8===1)))
  expect(high[0]-high[1]).toBeCloseTo(.08,3)
  expect(high[2]-high[1]).toBeCloseTo(.04,3)
  expect(flex[0][0]).toBeCloseTo(.22,1)
})
