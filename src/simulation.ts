import type { Machine, Take } from './model'

/** One isolated physics world per run, whether requested by Run or by a site tool. */
export async function runSimulation(doc:Machine, signal:AbortSignal):Promise<Take> {
  signal.throwIfAborted()
  const worker=new Worker(new URL('./simulation.worker.ts', import.meta.url), {type:'module'})
  let cancel:()=>void
  try {
    return await new Promise<Take>((resolve,reject)=>{
      cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>data.error ? reject(new Error(data.error)) : resolve(data.take)
      worker.onerror=event=>reject(new Error(event.message || 'The physics worker could not start.'))
      worker.onmessageerror=()=>reject(new Error('Could not read the simulation result.'))
      worker.postMessage(doc)
    })
  } finally {
    signal.removeEventListener('abort',cancel!)
    worker.terminate()
  }
}
