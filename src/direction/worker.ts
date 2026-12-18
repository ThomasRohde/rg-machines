import { planDirection, diagnose } from './planner.ts'
import type { Take } from '../model.ts'
import type { FilmShot } from '../cinema/filmPlan.ts'
import type { Style, Preferences, Timing } from './types.ts'

export type Job = {take:Take} & ({style:Style; preferences:Preferences}|{timing:Timing; shots:FilmShot[]})
self.onmessage=({data}:MessageEvent<Job>)=>{
  try{
    const result='style' in data ? planDirection(data.take,data.style,data.preferences)
      :diagnose(data.take,data.timing,data.shots)
    self.postMessage({result})
  }catch(error){self.postMessage({error:error instanceof Error?error.message:'Could not plan this performance.'})}
}
