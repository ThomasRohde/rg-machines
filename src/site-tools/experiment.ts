import type { Machine, Take } from '../model'
import { machineFrom } from '../documents/format'
import { evaluate, type Evaluation } from './goals'
import { type Plan, type Setting, perturb, settingsFor, vary } from './sweep'
import { rounded } from './motion'
import { validate } from './validation'

type Simulation=(doc:Machine)=>Promise<Take>
type Trial={evaluation:Evaluation;error?:undefined}|{error:string;evaluation?:undefined}

export interface Candidate {
  candidateId:string
  values:number[]
  settings:Setting[]
  trials:Trial[]
  changes:number
  normalizedDistance:number
  successfulTrials:number
  met:boolean
  worstScore:number
  failed:number[]
  errors:number
}

export type Experiment=Awaited<ReturnType<typeof experiment>>
export const compareCandidates=(a:Candidate,b:Candidate)=>
  a.errors-b.errors||b.successfulTrials-a.successfulTrials||a.failed.length-b.failed.length||
  b.worstScore-a.worstScore||(b.trials[0].evaluation?.score??0)-(a.trials[0].evaluation?.score??0)||
  a.changes-b.changes||a.normalizedDistance-b.normalizedDistance

/** Sequential runs share the worker, never poses. An invalid design cannot be a winner. */
export async function experiment(plan:Plan,simulate:Simulation,progress:(done:number)=>void) {
  const {goalSet,axes,adjustments,baseline,doc}=plan
  const rows:Candidate[]=[]
  let simulations=0,done=0
  for(const [index,values] of [baseline,...plan.candidates].entries()){
    const settings=settingsFor(plan,values)
    const changes=settings.filter((s,i)=>Math.abs(s.value-baseline[i])>1e-9).length
    const distance=axes.reduce((sum,a,i)=>{
      const range=[a.base,...a.values]
      return sum+Math.abs(values[i]-a.base)/(Math.max(...range)-Math.min(...range)||1)
    },0)
    const trials:Trial[]=[]
    for(const offset of [undefined,...adjustments]){
      try{
        const nominal=index?vary(doc,settings):doc
        const trial=machineFrom(offset?perturb(nominal,offset):nominal)
        const valid=validate(trial)
        if(!valid.canSimulate)throw new Error(valid.error??'Invalid placement.')
        simulations++
        const take=await simulate(trial)
        trials.push({evaluation:evaluate(take,goalSet.goals,goalSet.base,nominal)})
      }catch(error){
        trials.push({error:(error as Error).message})
      }
      progress(++done)
    }
    const successfulTrials=trials.filter(t=>t.evaluation?.met).length
    const failed=[...new Set(trials.flatMap(t=>t.evaluation?.failed??[]))].sort((a,b)=>a-b)
    const worstScore=Math.min(...trials.map(t=>t.evaluation?.score??0))
    rows.push({candidateId:index?'c'+index:'baseline',values,settings,trials,changes,normalizedDistance:rounded(distance),
      successfulTrials,met:successfulTrials===trials.length,worstScore,failed,errors:trials.filter(t=>!t.evaluation).length})
  }
  if(rows[0].trials[0].error)throw new Error('Baseline failed. '+rows[0].trials[0].error)
  const best=rows.filter(c=>!c.errors).sort(compareCandidates)[0]
  return {experimentId:crypto.randomUUID(),revision:plan.revision,goalId:goalSet.goalId,goals:goalSet.goals,
    axes,adjustments,simulations,totalTrials:plan.trials,rows,bestId:best?.candidateId??null}
}

function row(c:Candidate) {
  const trial=c.trials[0],evaluation=trial.evaluation
  return {candidateId:c.candidateId,values:c.values,met:c.met,score:evaluation?.score??null,worstScore:c.worstScore,
    passed:c.successfulTrials,trials:c.trials.length,failed:c.failed,errors:c.errors,
    ...(c.errors&&{error:c.trials.find(t=>t.error)?.error}),
    measured:evaluation?.results.map(r=>r.summary)}
}

export function detail(c:Candidate) {
  return {...row(c),settings:c.settings,changes:c.changes,normalizedDistance:c.normalizedDistance,
    nominal:c.trials[0],perturbed:c.trials.slice(1).map((t,index)=>({offsetIndex:index,met:t.evaluation?.met??false,
      score:t.evaluation?.score??null,failed:t.evaluation?.failed,error:t.error,measured:t.evaluation?.results.map(r=>r.summary)}))}
}

export function summary(run:Experiment) {
  const best=run.rows.find(r=>r.candidateId===run.bestId)
  const base=run.rows[0]
  return {experimentId:run.experimentId,revision:run.revision,goalId:run.goalId,simulations:run.simulations,
    totalTrials:run.totalTrials,candidates:run.rows.length-1,baseline:row(base),best:best?row(best):null,
    improvement:best?{worstScore:rounded(best.worstScore-base.worstScore),successfulTrials:best.successfulTrials-base.successfulTrials,
      metAll:best.met&&!base.met}:null}
}

export function report(run:Experiment,offset=0) {
  const best=run.rows.find(r=>r.candidateId===run.bestId)
  if(offset>=run.rows.length)throw new Error('Use an offset from nextOffset or omit it.')
  return {...summary(run),goals:run.goals,parameters:run.axes,perturbations:run.adjustments,
    tested:run.rows.slice(offset,offset+12).map(row),nextOffset:offset+12<run.rows.length?offset+12:null,
    best:best?detail(best):null,
    method:'Grid plus original baseline, with each signed offset tested separately. Changed-part goals use the nominal design only. Exclude errors. Rank by successful trials, fewer failed goals, worst then nominal score, fewer changed inputs and smaller range-normalized change.',
    next:'No design changed. Inspect candidate details in rg_compare_experiments. Choose a non-baseline candidate explicitly with rg_apply_candidate, then simulate and review.'}
}
