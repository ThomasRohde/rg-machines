import { simulate } from '../physics/simulate'
import { experiment } from './experiment'
import type { Plan } from './sweep'

self.onmessage=async({data}:MessageEvent<Plan>)=>{
  try {
    const run=await experiment(data,simulate,done=>self.postMessage({done}))
    self.postMessage({run})
  }catch(error){
    self.postMessage({error:(error as Error).message})
  }
}
