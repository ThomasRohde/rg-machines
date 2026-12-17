import { afterEach, expect, it, vi } from 'vitest'
import { siteHost } from './site-host'

afterEach(()=>vi.unstubAllGlobals())

it('uses earlier IDs, preserves polarity on replacement and aborts a failed transaction in full',async()=>{
  const {s,call,edit,tools}=await siteHost('draft')
  const base=s.doc
  call('new_machine',{source:'blank'})
  const result=edit('assemble',{steps:[
    {add:[{family:'battery',id:'source',positionMm:[0,0,0]},
      {family:'lamp',id:'light',relativeTo:'source',localMm:[150,0,0]},{family:'lead',id:'wire'}]},
    {connect:[{partId:'wire',end:'A',targetId:'source',terminal:'A'},
      {partId:'wire',end:'B',targetId:'light',terminal:'B'}]},
    {replace:{partId:'light',family:'sign'}},{update:[{id:'light',message:'on'}]},
  ],reason:'Show a message when powered.'})
  expect(result).toMatchObject({detached:[],partCount:3})
  expect(s.current.parts[1]).toMatchObject({id:'light',kind:'sign',message:'ON',pos:[.15,0,0]})
  expect(call('get_machine_graph',{evidence:'designed'})).toMatchObject({
    edges:[{from:'source',terminal:'A'},{from:'light',terminal:'B'}],
  })
  const before=s.current
  const proposed={steps:[{update:[{id:'light',message:'stop'}]},{replace:{partId:'light',family:'marble'}}]}
  expect(edit('assemble',proposed)).toMatchObject({error:'INVALID_OPERATION',message:expect.stringContaining('Step 2')})
  expect(s.current).toBe(before)
  expect(tools.draft?.revision).toBe(result.revision)
  expect(call('compare_draft')).toMatchObject({reason:'Show a message when powered.'})
  expect(edit('assemble',{steps:[{replace:{partId:'light',family:'marble',detachIncompatible:true}}]}))
    .toMatchObject({detached:['wire end B']})
  expect(s.current.parts[2].ends![1]).toBeNull()
  expect(s.doc).toBe(base)
  expect(s.editor.canUndo).toBe(false)
})

it('rotates a grouped assembly around an explicit pivot, duplicates, compares and restores without reusing revisions',async()=>{
  const {s,call,edit,tools}=await siteHost()
  call('new_machine',{source:'blank'})
  const original=edit('assemble',{steps:[
    {add:[{id:'a',family:'domino',variant:'single',positionMm:[50,0,0]},
      {id:'b',family:'domino',variant:'single',relativeTo:'a',localMm:[36,0,0]}]},
    {transform:{partIds:['a','b'],pivotMm:[50,0,0],yawDegrees:90,offsetMm:[0,0,10],group:'group'}},
  ]})
  expect(original).toMatchObject({parts:[{positionMm:[50,0,10],yawDegrees:90},{positionMm:[50,0,-26]}]})
  expect(s.current.parts[0].group).toBeTruthy()
  expect(s.current.parts[0].group).toBe(s.current.parts[1].group)
  const {checkpointId}=edit('checkpoint',{action:'save',label:'Turned'})
  expect(edit('assemble',{steps:[
    {duplicate:{partIds:['a','b'],newIds:['c','d'],offsetMm:[150,0,0]}},
    {remove:['b']},{update:[{id:'d',name:'Last tile'}]},
  ]})).toMatchObject({partCount:3})
  expect(call('compare_draft',{checkpointId})).toMatchObject({total:3,changes:[
    {id:'b',action:'removed'},{id:'c',action:'added'},{id:'d',name:'Last tile',action:'added'},
  ]})
  expect(edit('update_parts',{space:'room'})).toHaveProperty('space','room')
  const restored=edit('checkpoint',{action:'restore',checkpointId})
  expect(restored).toMatchObject({space:'table',partCount:2,takeId:null})
  expect(restored.revision).not.toBe(original.revision)
  expect(call('compare_draft',{checkpointId})).toHaveProperty('total',0)
  expect(call('update_parts',{revision:original.revision,name:'stale'})).toHaveProperty('error','STALE_REVISION')
  expect(edit('checkpoint',{action:'remove',checkpointId})).toMatchObject({checkpoints:[]})
  expect(tools.draft?.proposed).toBe(false)
})

it('bounds checkpoint memory and step count and rejects ambiguous inputs',async()=>{
  const {call,edit}=await siteHost()
  call('new_machine',{source:'current'})
  for(let i=0;i<6;i++)expect(edit('checkpoint',{action:'save',label:'Version '+i})).toHaveProperty('checkpointId')
  expect(edit('checkpoint',{action:'save',label:'Extra'})).toHaveProperty('error')
  expect(edit('assemble',{steps:[{remove:['pump'],add:[{id:'a',family:'marble'}]}]})).toHaveProperty('error')
  expect(edit('assemble',{steps:Array(17).fill({remove:['pump']})})).toHaveProperty('error','INVALID_INPUT')
  expect(edit('add_parts',{parts:[{id:'a',family:'marble',positionMm:[0,0,0],relativeTo:'pump'}]})).toHaveProperty('error')
  expect(call('compare_draft')).toHaveProperty('total',0)
})
