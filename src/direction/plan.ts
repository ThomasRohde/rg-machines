import type { Job } from './worker.ts'
import type { Automatic, Finding } from './types.ts'

export function plan(job:Extract<Job,{style:unknown}>,signal:AbortSignal):Promise<Automatic>
export function plan(job:Extract<Job,{shots:unknown}>,signal:AbortSignal):Promise<Finding[]>
export function plan(job:Job,signal:AbortSignal):Promise<Automatic|Finding[]> {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
    const done=()=>{signal.removeEventListener('abort',cancel);worker.terminate()}
    const cancel=()=>{done();reject(signal.reason)}
    signal.addEventListener('abort',cancel,{once:true})
    worker.onmessage=({data})=>{done();if(data.error)reject(new Error(data.error));else resolve(data.result)}
    worker.onerror=event=>{done();reject(new Error(event.message||'The camera planner could not start.'))}
    try {
      // Only the recorded planning samples are needed. Never transfer or
      // detach the original buffers, which may still be playing in Watch.
      worker.postMessage({...job,take:{...job.take,solverSamples:undefined}})
    }catch(error){done();reject(error)}
  })
}
