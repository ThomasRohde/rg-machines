import { afterEach, expect, it, vi } from 'vitest'
import { siteHost } from './site-host'
import { clockmaker } from '../src/collection/clock'
import { highWire } from '../src/collection/wire'
import { catalog } from '../src/catalog/inventory'
import { machine, part } from '../src/collection/tools'
import { cableReport } from '../src/site-tools/geometry'
import { kinds } from '../src/model'

afterEach(()=>vi.unstubAllGlobals())

it('measures a rotated local frame, seats a part at a surface, and offers a ramp exit without editing',async()=>{
  const {s,call,edit}=await siteHost()
  call('new_machine',{source:'blank'})
  edit('add_parts',{parts:[
    {id:'platform',family:'support',positionMm:[100,0,20],yawDegrees:90},
    {id:'ball',family:'marble',positionMm:[100,300,20]},
    {id:'slope',family:'ramp',positionMm:[-300,0,0]},
  ]})
  const doc=s.current
  const m=call('measure',{partId:'platform',localMm:[40,20,10],targetId:'ball',detail:true})
  expect(m).toMatchObject({worldMm:[110,20,-20],deltaMm:[-10,280,40],shapeCount:1,
    bounds:{sizeMm:[100,80,240]},shapes:[{primitive:'box'}]})
  expect(call('measure',{partId:'platform',worldMm:m.worldMm})).toMatchObject({localMm:[40,20,10]})
  expect(call('measure',{partId:'platform',anchor:999})).toHaveProperty('error')
  expect(call('find_placement',{partId:'ball',mode:'drop'})).toMatchObject({candidates:[
    {valid:true,positionMm:[100,80,20]},
  ]})
  expect(call('find_placement',{family:'marble',targetId:'slope'})).toMatchObject({
    candidates:expect.arrayContaining([expect.objectContaining({valid:true,apply:expect.objectContaining({snapTo:'slope'})})]),
  })
  const results=call('find_placement',{family:'bell',mode:'exit',targetId:'slope'})
  expect((results.candidates as object[]).length).toBeGreaterThanOrEqual(3)
  expect(call('find_placement',{family:'roller',mode:'free'})).toMatchObject({candidates:[{valid:true}]})
  expect(call('find_placement',{family:'bell',mode:'snap',targetId:'ball'})).toMatchObject({
    requestedPlacementFound:false,candidates:[{alternative:true}],failures:expect.any(Array),
  })
  expect(s.current).toBe(doc)
  expect(edit('assemble',{steps:[{transform:{partIds:['ball'],drop:true}}]})).toMatchObject({parts:[{positionMm:[100,80,20]}]})
})

it('computes aligned drive geometry, transmission direction and clearances of a real clock train',async()=>{
  const {call}=await siteHost('inspect',clockmaker())
  expect(call('measure',{partId:'pair',targetId:'wheel'})).toMatchObject({
    drive:{connected:true,aligned:true,perpendicularMm:0,mesh:{engaged:true,ratio:-.75}},
  })
  expect(call('find_placement',{family:'cam',targetId:'pair',mode:'drive'})).toMatchObject({
    candidates:expect.arrayContaining([expect.objectContaining({alignment:expect.objectContaining({aligned:true})})]),
  })
  expect(call('check_clearance',{partIds:['pair','wheel']})).toMatchObject({placementError:null,
    checks:[{sweptBounds:expect.any(Object)},{sweptBounds:expect.any(Object)}]})
})

it('uses routed length for the high wire and flags a cord passing through a support',async()=>{
  const {call}=await siteHost('inspect',highWire())
  expect(call('check_clearance',{partIds:['pulley']})).toMatchObject({checks:[{cable:{slackMm:44,missing:[]}}]})
  const rail=part('cord','a',[0,.1,0],{ends:[
    {part:'l',body:'0',local:[0,0,0]},{part:'r',body:'0',local:[0,0,0]},
  ]})
  const doc=machine('Block',[rail,part('weight','l',[-.2,.03,0]),part('weight','r',[.2,.03,0]),part('support','wall',[0,0,0])],1)
  expect(cableReport(doc,rail)?.possibleObstructions).toContain('wall')
})

it('measures authored bounds and clearance without non-finite numbers on every catalog kind',async()=>{
  const {call,edit,tools}=await siteHost()
  for(const kind of kinds) {
    call('new_machine',{source:'blank'})
    const family=catalog.families.find(f=>f.kind===kind)!.id
    expect(edit('add_parts',{parts:[{id:'p',family,positionMm:[0,0,0]}]})).toHaveProperty('partCount',1)
    for(const result of [call('measure',{partId:'p',detail:true}),call('check_clearance',{partIds:['p']})]){
      expect(result,kind).not.toHaveProperty('error')
      JSON.stringify(result,(_,value)=>{
        if(typeof value==='number'&&!Number.isFinite(value))throw new Error('Non-finite measurement '+kind)
        return value
      })
    }
    tools.discard()
  }
},20000)
