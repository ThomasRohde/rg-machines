import { afterEach, describe, expect, it, vi } from 'vitest'
import { Workshop } from './workshop'
import { makeAWish } from './collection/wish'
import { makePart } from './catalog/mechanisms'
import type { Take } from './model'
import { permitted } from './site-tools/access'

type Call = (input:unknown, options?:{signal:AbortSignal}) => Record<string,unknown>

function setup(register?:(name:string)=>Promise<void>) {
  const calls = new Map<string,Call>()
  const signals:AbortSignal[] = []
  const modelContext = {
    registerTool(tool:{name:string;execute:Call}, options:{signal:AbortSignal}) {
      calls.set(tool.name,tool.execute)
      signals.push(options.signal)
      return register?.(tool.name)
    },
  }
  vi.stubGlobal('isSecureContext',true)
  vi.stubGlobal('window',globalThis)
  vi.stubGlobal('top',globalThis)
  vi.stubGlobal('document',{modelContext})
  const s = new Workshop(makeAWish())
  s.ready = true
  const tools = s.siteTools
  return {s,tools,calls,signals}
}

afterEach(()=>vi.unstubAllGlobals())

describe('Site tools',()=>{
  it('uses the document API once, or the draft ToolManager shape with the same revocable callbacks',async()=>{
    const {tools,calls}=setup()
    const registerTool=vi.fn()
    vi.stubGlobal('toolManager',{registerTool})
    await tools.enable()
    expect(registerTool).not.toHaveBeenCalled()
    tools.stop()
    vi.stubGlobal('document',{})
    await tools.enable()
    expect(registerTool).toHaveBeenCalledTimes(calls.size)
    const [inspect,{signal}]=registerTool.mock.calls.find(([d])=>d.name==='rg_inspect_machine')!
    expect(inspect.naturalLanguageProperties).toMatchObject({
      description:expect.any(String),inputSchema:{type:'object'},outputSchema:{type:'object'},
      annotations:{readOnlyHint:true,untrustedContentHint:true},
    })
    expect(inspect.execute({})).toMatchObject({mode:'build'})
    tools.stop()
    expect(signal.aborted).toBe(true)
    expect(inspect.execute({})).toMatchObject({error:'INACTIVE'})
  })

  it('discovers a late host without granting access or reopening a stopped grant',async()=>{
    const {s,tools}=setup()
    const host=Object.assign(new EventTarget(),{setTimeout,clearTimeout})
    const doc=new EventTarget()
    vi.stubGlobal('window',Object.assign(host,{top:host}))
    vi.stubGlobal('document',doc)
    const registerTool=vi.fn()
    const initial=s.snapshot()
    const detach=tools.watchSupport(tools.supported)
    try{
      Object.assign(doc,{modelContext:{registerTool}})
      host.dispatchEvent(new Event('focus'))
      expect(s.snapshot()).toBeGreaterThan(initial)
      expect(tools.supported).toBe(true)
      expect(registerTool).not.toHaveBeenCalled()
      await tools.enable('inspect')
      expect(tools.registeredCount).toBe(permitted('inspect').length)
      tools.stop()
      host.dispatchEvent(new Event('pageshow'))
      doc.dispatchEvent(new Event('visibilitychange'))
      expect(registerTool).toHaveBeenCalledTimes(permitted('inspect').length)
      expect(tools.registeredCount).toBe(0)
    }finally{detach()}
    const end=s.snapshot()
    Object.assign(doc,{modelContext:undefined})
    host.dispatchEvent(new Event('focus'))
    expect(s.snapshot()).toBe(end)
  })

  it('reports the live count only when all registrations for the current grant complete',async()=>{
    let finish!:()=>void
    const wait=new Promise<void>(resolve=>{finish=resolve})
    let first=true
    const {s,tools,calls}=setup(async name=>{
      if(first&&name==='rg_get_context')await wait
    })
    const pending=tools.enable('simulate')
    const stale=calls.get('rg_get_context')!
    expect(tools.registering).toBe(true)
    expect(tools.authoring).toBe(false)
    expect(tools.registeredCount).toBe(0)
    expect(stale({})).toHaveProperty('error','INACTIVE')
    first=false
    await tools.setAccess('inspect')
    expect(tools.registeredCount).toBe(permitted('inspect').length)
    finish()
    await pending
    expect(tools.registeredCount).toBe(permitted('inspect').length)
    expect(stale({})).toHaveProperty('error','INACTIVE')
    for(const level of ['replay','draft','simulate','prepare'] as const){
      const update=tools.setAccess(level)
      const pendingVersion=s.snapshot()
      expect(tools.registering).toBe(true)
      await update
      expect(s.snapshot()).toBeGreaterThan(pendingVersion)
      expect(tools.registeredCount).toBe(permitted(level).length)
      expect(tools.registering).toBe(false)
      expect(calls.get('rg_get_context')!({}).tools).toEqual(permitted(level))
    }
    tools.stop()
    expect(tools.registeredCount).toBe(0)
    expect(tools.registering).toBe(false)
  })

  it('skips unsupported, embedded and insecure contexts',async()=>{
    const {tools,calls} = setup()
    vi.stubGlobal('top',{})
    await tools.enable()
    vi.stubGlobal('top',globalThis)
    vi.stubGlobal('isSecureContext',false)
    await tools.enable()
    vi.stubGlobal('isSecureContext',true)
    vi.stubGlobal('document',{get modelContext(){throw new Error('Blocked')}})
    await tools.enable()
    expect(calls.size).toBe(0)
    expect(tools.supported).toBe(false)
  })

  it('rolls back partial registration and invalidates pending and retained callbacks',async()=>{
    let finish!:()=>void
    const wait = new Promise<void>(resolve=>{finish=resolve})
    let first = true
    const {s,tools,calls,signals} = setup(async name=>{
      if (first && name==='rg_read_take') throw new Error('Blocked')
      if (!first) await wait
    })
    vi.spyOn(s,'toast').mockImplementation(()=>{})
    await tools.enable()
    expect(tools.enabled).toBe(false)
    expect(tools.registeredCount).toBe(0)
    expect(tools.registering).toBe(false)
    expect(signals).toHaveLength(permitted('replay').length)
    expect(signals.every(signal=>signal.aborted)).toBe(true)
    first = false
    const pending = tools.enable()
    const old = calls.get('rg_inspect_machine')!
    expect(old({})).toMatchObject({error:'INACTIVE'})
    tools.stop()
    finish()
    await pending
    await tools.enable()
    await tools.enable()
    expect(signals).toHaveLength(3*permitted('replay').length)
    expect(old({})).toMatchObject({error:'INACTIVE'})
    expect(calls.get('rg_inspect_machine')!({})).toMatchObject({mode:'build'})
    s.dispose()
    expect(signals.every(signal=>signal.aborted)).toBe(true)
  })

  it('validates input and exposes only the requested inspector fields',async()=>{
    const {s,tools,calls} = setup()
    await tools.enable()
    const inspect = calls.get('rg_inspect_machine')!
    for (const bad of [null, [], {file:'demo'}, {partIds:[]}, {partIds:['cup','cup']}, {partIds:[1]},
      {partIds:Array.from({length:17},(_,i)=>String(i))}, {cursor:-1}]) {
      expect(inspect(bad)).toMatchObject({error:'INVALID_INPUT'})
    }
    expect(inspect({partIds:['unknown']})).toMatchObject({error:'UNKNOWN_PART'})
    expect(inspect({partIds:['candle','tie']})).toMatchObject({
      parts:[
        {id:'tie',ends:[{partId:'cup'},{partId:'pump'}]},
        {id:'candle',positionMm:[217,0,-16],geometry:[{label:'Height',unit:'mm',value:69},{label:'Holder diameter'}]},
      ],
    })
    const info = inspect({partIds:['track']})
    expect(info.parts).toEqual([expect.not.objectContaining({massGrams:expect.anything()})])
    s.link = 'private link'
    s.library = [{name:'private file',id:'file',type:'design',saved:0,space:'table'}]
    expect(JSON.stringify(inspect({}))).not.toContain('private')
    expect(calls.get('rg_read_take')!({takeId:'absent'})).toMatchObject({error:'NO_TAKE'})
  })

  it('binds cursors and events to the design and take and guards the playhead',async()=>{
    const {s,tools,calls} = setup()
    const parts = Array.from({length:30},(_,i)=>makePart('bell','bell'+i))
    s.editor.commit({...s.doc,parts})
    await tools.enable()
    const inspect = calls.get('rg_inspect_machine')!
    const read = calls.get('rg_read_take')!
    const show = calls.get('rg_show_event')!
    const {nextCursor,revision} = inspect({})
    expect(inspect({cursor:nextCursor}).parts).toHaveLength(5)
    s.editor.commit({...s.doc,parts:parts.slice(1)})
    expect(inspect({cursor:nextCursor})).toMatchObject({error:'INVALID_CURSOR'})
    const recording:Take = {
      machine:structuredClone(s.doc),samples:new Float32Array(),keys:[],duration:4,hz:240,fps:60,computeMs:0,
      hits:Array.from({length:29},(_,i)=>({type:'bell',t:i/10,a:'bell'+(i+1),b:'',pos:[0,0,0],impulse:1})),
    }
    const current = inspect({})
    expect(current.revision).not.toBe(revision)
    s.mode='watch'
    s.take=recording
    s.clock.reset(recording)
    const {takeId} = inspect({})
    expect(inspect({}).revision).toBe(current.revision)
    const first = read({takeId})
    expect(first.events).toHaveLength(25)
    expect(first.outcomesTruncated).toBe(true)
    expect(first.outcomes).toHaveLength(16)
    const last = read({takeId,cursor:first.nextCursor,partIds:['bell29']})
    expect(last.events).toHaveLength(4)
    expect(last.outcomes).toMatchObject([{partId:'bell29',timeSeconds:2.8}])
    const eventId = (last.outcomes as {eventId:string}[])[0].eventId
    const seek = {takeId,eventId}
    expect(show({...seek,eventId:'other:28'})).toMatchObject({error:'UNKNOWN_EVENT'})
    expect(show(seek,{signal:AbortSignal.abort()})).toMatchObject({error:'INACTIVE'})
    s.recording=true
    expect(show(seek)).toMatchObject({error:'BUSY'})
    s.recording=false
    s.busy='Exporting…'
    expect(show(seek)).toMatchObject({error:'BUSY'})
    s.busy=''
    expect(s.clock.time()).toBe(0)
    expect(show(seek)).toMatchObject({paused:true,timeSeconds:2.8})
    s.take={...recording,samples:new Float32Array()}
    expect(show(seek)).toMatchObject({error:'STALE_TAKE'})
    expect(read({takeId:inspect({}).takeId,cursor:first.nextCursor})).toMatchObject({error:'INVALID_CURSOR'})
  })
})

async function author() {
  const {s,tools,calls,signals}=setup()
  await tools.enable(true)
  const call=(name:string,input:unknown={})=>calls.get('rg_'+name)!(input)
  const start=(source='current')=>call('new_machine',{source})
  const edit=(name:string,args:object)=>call(name,{revision:tools.draft!.revision,...args})
  return {s,tools,calls,signals,call,start,edit}
}

describe('Machine authoring',()=>{
  it('requires an explicit grant and revokes all callbacks on partial failure',async()=>{
    const {s,tools,calls,signals}=setup(async name=>{
      if (name==='rg_connect_parts') throw new Error('Blocked')
    })
    vi.spyOn(s,'toast').mockImplementation(()=>{})
    await tools.enable()
    expect([...calls.keys()].sort()).toEqual(permitted('replay').sort())
    expect(calls.has('rg_new_machine')).toBe(false)
    tools.stop()
    await tools.enable(true)
    expect(tools.enabled).toBe(false)
    expect(tools.authoring).toBe(false)
    expect(signals.every(signal=>signal.aborted)).toBe(true)
    expect(calls.get('rg_new_machine')!({source:'blank'})).toHaveProperty('error','INACTIVE')
  })

  it('discovers and instantiates every catalog family without touching the original',async()=>{
    const {s,tools,call,start,edit}=await author()
    const original=s.doc
    const found:string[]=[]
    for (let offset=0;offset<s.catalog.families.length;offset+=25) {
      const result=call('list_parts',{offset})
      const page=result.families as {family:string}[]
      expect(page.length).toBeLessThanOrEqual(25)
      found.push(...page.map(p=>p.family))
    }
    expect(new Set(found)).toEqual(new Set(s.catalog.families.map(f=>f.id)))
    for (const family of found) {
      const info=call('describe_part',{family})
      expect(info).toMatchObject({family,values:expect.any(Array),anchors:expect.any(Array)})
      start('blank')
      expect(edit('add_parts',{parts:[{family,id:'p',positionMm:[0,0,0]}]})).toMatchObject({partCount:1})
      expect(call('describe_part',{partId:'p'})).toMatchObject({family,kind:info.kind})
      tools.discard()
    }
    expect(s.doc).toBe(original)
    expect(s.editor.canUndo).toBe(false)
  })

  it('rejects unknown fields, malformed drafts and stale or partial batches atomically',async()=>{
    const {s,call,tools,start,edit}=await author()
    s.panel='project'
    expect(start()).toHaveProperty('error','BUSY')
    s.panel=null
    const initial=start('blank')
    const original=s.doc
    const check=tools.draft!.doc
    expect(start()).toHaveProperty('error','DRAFT_EXISTS')
    for (const bad of [
      [],Array(17).fill({id:'m',family:'marble'}),[{id:'m',family:'marble',url:'file'}],
      [{id:'m',family:'marble',positionMm:[0,NaN,0]}],[{id:'m',family:'marble',positionMm:[0,0]}],
      [{id:'m',family:'marble',values:{mass:Infinity}}],[{id:'bad id',family:'marble'}],
    ]) expect(edit('add_parts',{parts:bad})).toHaveProperty('error','INVALID_INPUT')
    for (const bad of [
      {id:'m',family:'marble'},{id:'p',family:'unknown'},{id:'p',family:'domino',values:{count:1.5}},
      {id:'p',family:'bell',values:{mass:80}},{id:'p',family:'candle',settings:{wind:99}},
      {id:'p',family:'marble',snapTo:'m'},{id:'p',family:'marble',values:{constructor:12}},
      {id:'p',family:'candle',settings:JSON.parse('{"__proto__":1}')},
    ]) {
      expect(edit('add_parts',{parts:[{id:'m',family:'marble'},bad]})).toHaveProperty('error','INVALID_OPERATION')
      expect(tools.draft!.doc).toBe(check)
      expect(tools.draft!.revision).toBe(initial.revision)
    }
    edit('add_parts',{parts:[{id:'desk',family:'support'}]})
    expect(call('remove_parts',{revision:initial.revision,partIds:['desk']})).toHaveProperty('error','STALE_REVISION')
    expect(edit('remove_parts',{partIds:['desk','absent']})).toHaveProperty('error','INVALID_OPERATION')
    expect(tools.draft!.doc.parts).toHaveLength(1)
    expect(s.doc).toBe(original)
  })

  it('checks placement and mechanism limits before a run and keeps proposals tied to a revision',async()=>{
    const {tools,start,edit}=await author()
    start('blank')
    expect(edit('add_parts',{parts:[
      {id:'m',family:'marble',positionMm:[0,0,0]},{id:'n',family:'marble',positionMm:[0,0,0]},
    ]})).toMatchObject({validation:{canSimulate:false,error:expect.stringMatching(/overlaps/)}})
    expect(await edit('simulate',{})).toHaveProperty('error','INVALID_DESIGN')
    expect(edit('update_parts',{parts:[{id:'n',positionMm:[200,0,0],values:{length:24,mass:18}}],durationSeconds:8}))
      .toMatchObject({validation:{canSimulate:true},durationSeconds:8,parts:[{massGrams:18,positionMm:[200,0,0]}]})
    const doc=tools.draft!.doc
    expect(edit('update_parts',{name:'Do not apply',parts:[{id:'m',values:{height:1}}]})).toHaveProperty('error')
    expect(tools.draft!.doc).toBe(doc)
    expect(edit('propose_machine',{})).toHaveProperty('error','SIMULATE_FIRST')
    expect(edit('add_parts',{parts:[1,2,3].map(n=>({id:'row'+n,family:'domino',positionMm:[0,0,n*60],values:{count:200}}))}))
      .toMatchObject({error:'INVALID_OPERATION',message:expect.stringMatching(/moving pieces/)})
    expect(tools.draft!.doc).toBe(doc)
  })

  it('fits a light striker by default while retaining explicit presets',async()=>{
    const {tools,start,edit}=await author()
    for (const variant of [undefined,'standard']) {
      start('blank')
      const row={id:'row',family:'domino',positionMm:[-300,0,0]}
      const pendulum={id:'bob',family:'pendulum',snapTo:'lever',...(variant && {variant})}
      edit('add_parts',{parts:[row,{id:'lever',family:'lever',snapTo:'row'},pendulum]})
      expect(tools.draft!.doc.parts[2]).toMatchObject(variant ? {mass:.036,material:'brass'} : {mass:.014,material:'maple'})
      tools.discard()
    }
  })

  it('uses the editor shaft and eyelet rules, remaps duplicates and rejects cycles',async()=>{
    const {tools,start,edit}=await author()
    start('blank')
    edit('add_parts',{parts:[
      {family:'clockmotor',id:'winder',positionMm:[-400,0,0]},
      {family:'spur',id:'gears',positionMm:[0,0,0]},
      {family:'crank',id:'drive',positionMm:[400,0,0]},
    ]})
    const link=(partId:string,targetId:string)=>({partId,end:'drive',targetId})
    expect(edit('connect_parts',{connections:[link('gears','winder'),link('drive','gears')]}))
      .toMatchObject({parts:[{ends:[{partId:'winder',body:'0'},null]},{ends:[{partId:'gears',body:'1'},null]}]})
    const doc=tools.draft!.doc
    expect(edit('connect_parts',{connections:[link('gears','drive')]})).toHaveProperty('error')
    expect(tools.draft!.doc).toBe(doc)
    edit('duplicate_parts',{partIds:['gears','drive'],offsetMm:[0,0,180]})
    const parts=tools.draft!.doc.parts
    expect(parts[3].ends).toEqual([null,null])
    expect(parts[4].ends?.[0]?.part).toBe(parts[3].id)
    tools.discard()
    start()
    const end={partId:'tie',end:'A'}
    expect(edit('connect_parts',{connections:[{...end,disconnect:true}]})).toMatchObject({validation:{openEnds:['tie']}})
    expect(edit('connect_parts',{connections:[{...end,targetId:'pump'}]})).toHaveProperty('error')
    expect(edit('connect_parts',{connections:[{...end,targetId:'cup',anchor:0}]})).toMatchObject({validation:{openEnds:[]}})
  })

  it('cancels the worker on host abort, discard and stop, and rejects concurrent edits',async()=>{
    const terminate=vi.fn()
    vi.stubGlobal('Worker',class { postMessage() {} terminate=terminate })
    const {s,calls,tools,start,edit}=await author()
    const original=s.doc
    start()
    const simulate=calls.get('rg_simulate')!
    const controller=new AbortController()
    const pending=simulate({revision:tools.draft!.revision},{signal:controller.signal})
    expect(tools.draft!.running).toBe(true)
    expect(edit('simulate',{})).toHaveProperty('error','BUSY')
    expect(edit('remove_parts',{partIds:['cup']})).toHaveProperty('error','BUSY')
    controller.abort()
    expect(await pending).toHaveProperty('error','CANCELLED')
    expect(tools.draft!.running).toBe(false)
    const second=edit('simulate',{})
    tools.discard()
    expect(await second).toHaveProperty('error','CANCELLED')
    start()
    const third=edit('simulate',{})
    tools.stop()
    expect(await third).toHaveProperty('error','CANCELLED')
    expect(terminate).toHaveBeenCalledTimes(3)
    expect(s.doc).toBe(original)
    expect(tools.draft).toBeUndefined()
    await tools.enable(true)
    expect(simulate({revision:'old'})).toHaveProperty('error','INACTIVE')
  })

  it('keeps only two trials, blocks stale acceptance and evicts results after discard',async()=>{
    const {s,start,edit,call,tools}=await author()
    const trial=vi.fn(async(doc:typeof s.doc):Promise<Take>=>({
      machine:doc,keys:[],samples:new Float32Array(),fps:60,duration:doc.duration,hits:[],hz:240,computeMs:1,
    }))
    vi.stubGlobal('Worker',class {
      onmessage!:(e:{data:{take:Take}})=>void
      postMessage(doc:typeof s.doc) { void trial(doc).then(take=>this.onmessage({data:{take}})) }
      terminate() {}
    })
    start()
    const first=await edit('simulate',{})
    edit('remove_parts',{partIds:['candle']})
    const second=await edit('simulate',{})
    expect(call('compare_takes',{beforeTakeId:first.takeId,afterTakeId:second.takeId,partIds:['candle']}))
      .toMatchObject({outcomes:[{before:{status:'not_recorded'},after:null}]})
    expect(await edit('simulate',{})).toHaveProperty('previousTakeId',second.takeId)
    expect(call('read_take',{takeId:first.takeId})).toHaveProperty('error','STALE_TAKE')
    expect(edit('propose_machine',{})).toHaveProperty('awaitingUserReview',true)
    s.editor.commit({...s.doc,name:'Later local edit'})
    s.acceptDraft()
    expect(s.doc.name).toBe('Later local edit')
    tools.discard()
    expect(call('read_take',{takeId:second.takeId})).toHaveProperty('error')
  })
})
