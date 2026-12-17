import { vi } from 'vitest'
import type { Access } from '../src/site-tools/access'
import { Workshop } from '../src/workshop'
import { makeAWish } from '../src/collection/wish'
import type { Machine } from '../src/model'

type Callback=(input:unknown, options?:{signal?:AbortSignal})=>object

/** Simulated registration only. Browser specs invoke page.webmcp instead. */
export async function siteHost(level:Access='simulate',doc:Machine=makeAWish()) {
  const calls=new Map<string,Callback>()
  vi.stubGlobal('isSecureContext',true)
  vi.stubGlobal('window',globalThis)
  vi.stubGlobal('top',globalThis)
  vi.stubGlobal('document',{modelContext:{
    registerTool({name,execute}:{name:string;execute:Callback},{signal}:{signal:AbortSignal}){
      if(calls.has(name)) throw new Error('Duplicate registration '+name)
      calls.set(name,execute)
      signal.addEventListener('abort',()=>calls.delete(name),{once:true})
    },
  }})
  const s=new Workshop(doc)
  s.ready=true
  await s.siteTools.enable(level)
  const call=(name:string,args:unknown={},signal?:AbortSignal)=>{
    const callback=calls.get('rg_'+name)
    if(!callback)throw new Error('Not registered '+name)
    return callback(args,{signal}) as Record<string,unknown>
  }
  const edit=(name:string,args:object={},signal?:AbortSignal)=>call(name,{revision:s.siteTools.draft?.revision,...args},signal)
  return {s,tools:s.siteTools,calls,call,edit}
}
