import { afterEach, expect, it, vi } from 'vitest'
import { kinds, materials, type Part } from '../src/model'
import { catalog } from '../src/catalog/inventory'
import { mechanisms } from '../src/catalog/mechanisms'
import { geometryFields, property } from '../src/documents/fields'
import { machineFrom } from '../src/documents/format'
import { builtIns } from '../src/collection/examples'
import { access, permitted, scopes } from '../src/site-tools/access'
import { describe } from '../src/site-tools/parts'
import { graph } from '../src/site-tools/discovery'
import { siteHost } from './site-host'

afterEach(()=>vi.unstubAllGlobals())

it('registers exactly the granted tools and no unclassified handlers',async()=>{
  for(const level of access) {
    const {calls,tools,call}=await siteHost(level)
    expect(tools.definitions().map(t=>t.name).sort()).toEqual(permitted('prepare').sort())
    expect([...calls.keys()].sort()).toEqual(permitted(level).sort())
    const {revision,projectId}=call('get_context')
    expect(call('inspect_machine')).toMatchObject({revision})
    expect(call('get_context')).toMatchObject({access:level,projectId,intent:{slug:'wish'}})
    expect(calls.has('rg_show_event')).toBe(level!=='inspect')
    for(const t of tools.definitions()) {
      expect(t.description.trim()).toBeTruthy()
      expect(t.inputSchema).toMatchObject({type:'object',additionalProperties:false})
      expect(t.annotations.untrustedContentHint).toBe(true)
      if(scopes.inspect.includes(t.name))expect(t.annotations.readOnlyHint).toBe(true)
    }
    const old=calls.get('rg_get_context')!
    tools.stop()
    expect(calls.size).toBe(0)
    await tools.enable('inspect')
    expect(old({})).toMatchObject({error:'INACTIVE'})
    expect(call('get_context').projectId).not.toEqual(projectId)
    tools.stop()
  }
})

it('round trips every shelf preset, supported finish, inspector key and mechanism setting through the adapters',async()=>{
  const {s,call,edit,tools}=await siteHost()
  expect(new Set(catalog.families.map(f=>f.kind))).toEqual(new Set(kinds))
  expect(kinds.length).toBeGreaterThanOrEqual(130)
  let choices=0,variants=0,finishes=0
  for(const f of catalog.families) for(const v of f.variants) {
    const options={family:f.id,variant:v.id}
    const base=catalog.sample(catalog.choose(f.id,v.id))
    const info=call('describe_part',options) as unknown as ReturnType<typeof describe>
    const m=mechanisms[f.kind]
    expect(info,JSON.stringify(options)).toMatchObject({kind:f.kind,summary:f.summary,actions:f.actions,behavior:f.summary,
      materials:m.finishes??materials,shelfFinishes:f.finishes,checks:expect.any(Array)})
    const editable=[...geometryFields(base),...(m.motion!=='fixed'?['mass']:[]),'friction','bounce']
    expect(info.values.map(field=>field.key)).toEqual(editable)
    const values=Object.fromEntries(info.values.map(field=>{
      const {factor,min,max,unit}=property(base,field.key)
      expect(field).toMatchObject({min,max,unit,value:expect.closeTo(base[field.key]*factor,5)})
      return [field.key,field.value]
    }))
    expect(info.settings.map(field=>field.key).sort()).toEqual(Object.keys(m.parameters??{}).sort())
    const settings=Object.fromEntries(info.settings.map(field=>{
      expect(field.value).toBe(base.tune![field.key])
      expect(field).toMatchObject({unit:m.parameters![field.key].unit,min:m.parameters![field.key].min,max:m.parameters![field.key].max})
      return [field.key,field.value]
    }))
    variants++
    const all=m.finishes??materials
    choices+=f.finishes.length
    finishes+=all.length
    call('new_machine',{source:'blank'})
    const rows=all.map((material,i)=>({id:'piece'+i,...options,material,positionMm:[i*3000,0,0],values,
      ...(info.settings.length&&{settings})}))
    const added=edit('add_parts',{parts:rows})
    expect(added,JSON.stringify({options,added:added.message})).toMatchObject({partCount:rows.length})
    const parts=machineFrom(s.current).parts
    expect(parts.map((p:Part)=>p.material)).toEqual([...all])
    tools.discard()
  }
  console.info({kinds:kinds.length,families:catalog.families.length,variants,choices,finishes})
},30000)

it('finds by engineering purpose, uses every public example, preserves the active machine and does not consult the library',async()=>{
  const {s,tools,call}=await siteHost()
  const original=s.doc
  s.library=[{id:'secret',name:'other machine',space:'room',type:'design',saved:0}]
  expect(call('list_parts',{minLiftMm:200})).toMatchObject({families:expect.arrayContaining([expect.objectContaining({kind:'lift'})])})
  expect(call('list_parts',{capability:'linear-to-rotary'})).toMatchObject({families:expect.arrayContaining([expect.objectContaining({kind:'lever'})])})
  expect(call('list_examples').examples).toHaveLength(builtIns.length)
  expect(JSON.stringify(call('list_examples'))).not.toContain('other machine')
  expect(call('new_machine',{source:'example',example:'secret'})).toHaveProperty('error')
  for(const e of builtIns){
    expect(call('new_machine',{source:'example',example:e.slug})).toMatchObject({name:e.build().name,startedFrom:'example'})
    expect(s.current).toEqual(machineFrom(e.build()))
    tools.discard()
    expect(s.doc).toBe(original)
  }
},15000)

it('exposes labelled terminals, drives and split-flap text, and keeps graph evidence separate',async()=>{
  const {s,call,edit}=await siteHost()
  call('new_machine',{source:'blank'})
  expect(edit('add_parts',{parts:[
    {family:'battery',id:'cell'},{family:'lead',id:'cable'},{family:'motor',id:'motor'},
    {family:'spur',id:'gear'},{family:'sign',id:'sign',message:'Bravo!'},
  ]})).toMatchObject({partCount:5})
  expect(call('describe_part',{partId:'sign'})).toMatchObject({message:'BRAVO!'})
  expect(edit('update_parts',{parts:[{id:'sign',message:'<bad>'}]})).toHaveProperty('error','INVALID_INPUT')
  expect(edit('connect_parts',{connections:[
    {partId:'cable',end:'A',targetId:'cell',terminal:'A'},{partId:'cable',end:'B',targetId:'motor',terminal:'B'},
    {partId:'gear',end:'drive',targetId:'motor'},
  ]})).toHaveProperty('revision')
  expect(call('get_machine_graph',{evidence:'designed',partIds:['cell'],hops:3})).toMatchObject({
    edgeCount:3,edges:[{from:'cell',terminal:'A'},{from:'motor',terminal:'B'},{from:'motor',to:'gear',relation:'drive'}],
  })
  const {edges}=graph(s.current,{source:'imported',takeId:'one',take:{machine:s.current,duration:1,hits:[
    {type:'impact',a:'cell',b:'sign',t:.2,impulse:.1,pos:[0,0,0]},
  ]}})
  expect(edges.filter(e=>e.evidence==='observed')).toMatchObject([{relation:'impact',firstEventId:'one:0'}])
})
