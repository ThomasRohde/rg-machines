import { afterEach, describe, expect, it, vi } from 'vitest'
import { Workshop } from './workshop'
import { makeAWish } from './collection/wish'
import { makePart } from './catalog/mechanisms'
import type { Take } from './model'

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
    expect(signals).toHaveLength(3)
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
    expect(signals).toHaveLength(9)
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
