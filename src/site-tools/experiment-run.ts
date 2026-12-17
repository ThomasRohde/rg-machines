import type { Plan } from './sweep'
import type { Experiment } from './experiment'

export async function runExperiment(plan:Plan,signal:AbortSignal,progress:(done:number)=>void):Promise<Experiment>{
  signal.throwIfAborted()
  const worker=new Worker(new URL('./experiment.worker.ts',import.meta.url),{type:'module'})
  let cancel:()=>void
  try{
    return await new Promise<Experiment>((resolve,reject)=>{
      cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      worker.onmessage=({data})=>{
        if(signal.aborted)return
        if(data.error)reject(new Error(data.error))
        else if(data.run)resolve(data.run)
        else progress(data.done)
      }
      worker.onerror=e=>reject(new Error(e.message||'The experiment worker could not start.'))
      worker.onmessageerror=()=>reject(new Error('Cannot read experiment results.'))
      worker.postMessage(plan)
    })
  }finally{
    signal.removeEventListener('abort',cancel!)
    worker.terminate()
  }
}
