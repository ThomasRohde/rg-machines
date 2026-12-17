import type { Workshop } from '../workshop'
import type { Write } from './goal-tools'
import { experimentRequest, planExperiment, vary } from './sweep'
import { number, object, revision, string, tool } from './inputs'
import { detail, report, summary } from './experiment'

const experimentId=string(80,'Experiment ID from rg_run_experiment or this tool’s experiment list.')
const candidateId=string(24,'Candidate ID within this experiment, e.g. c2.')
const missing={error:'UNKNOWN_EXPERIMENT',message:'List the three most recent experiments with rg_compare_experiments.'}

export function experimentTools(s:Workshop,write:Write){
  return [
    tool('rg_run_experiment','Test the draft baseline and a bounded grid in a worker. First rg_define_goals. Use up to three numeric parameters, each with values or min, max and steps (point count). Default 12 grid points, explicit candidateBudget up to 36. Each signed perturbation offset is tested separately. Max 72 trials and 1200 simulated seconds. Does not edit.',false,
      experimentRequest,(a,signal)=>write(a.revision,d=>{
        if(!d.goalSet)throw new Error('Use rg_define_goals to specify success before running an experiment.')
        if(!d.validation.canSimulate)throw new Error('Invalid baseline. '+d.validation.error)
        const plan=planExperiment(d.doc,d.goalSet,a)
        return d.experiment(plan,signal)
      })),
    tool('rg_compare_experiments','List retained results with baseline and best scores. Only compare like goals and perturbations. Supply experimentId to page tested values or add candidateId for per-trial measurements.',true,
      object({},{experimentId,candidateId,offset:number(0,36,true)}),a=>{
        const draft=s.siteTools.draft
        if(!draft)return {error:'NO_DRAFT',message:'Start a draft and run an experiment.'}
        if(!a.experimentId){
          if(a.candidateId||a.offset!==undefined)throw new Error('Supply experimentId for a candidate or offset.')
          return {revision:draft.revision,experiments:draft.experiments.map(r=>({...summary(r),perturbations:r.adjustments,
            canApply:r.revision===draft.revision&&r.goalId===draft.goalSet?.goalId&&!draft.proposed&&!draft.running}))}
        }
        const run=draft.experiments.find(r=>r.experimentId===a.experimentId)
        if(!run)return missing
        if(!a.candidateId)return report(run,a.offset)
        if(a.offset!==undefined)throw new Error('Omit offset for one candidate.')
        const match=run.rows.find(r=>r.candidateId===a.candidateId)
        if(!match)throw new Error('Unknown candidate. Check tested IDs in this experiment.')
        return {experimentId:run.experimentId,revision:run.revision,goals:run.goals,
          perturbations:run.adjustments,candidate:detail(match)}
      }),
    tool('rg_apply_candidate','Apply one tested non-baseline candidate to the temporary draft only. Requires the same revision and goals. Check the result with rg_simulate before proposing. No automatic selection, acceptance or persistence.',false,
      object({revision,experimentId,candidateId}),a=>write(a.revision,d=>{
        const run=d.experiments.find(r=>r.experimentId===a.experimentId)
        if(!run)return missing
        if(run.revision!==d.revision||run.goalId!==d.goalSet?.goalId)
          return {error:'STALE_EXPERIMENT',message:'Design or goals changed. Re-run the experiment for this revision.'}
        const selected=run.rows.find(r=>r.candidateId===a.candidateId)
        if(!selected||!selected.changes||selected.errors)
          throw new Error('Choose a tested non-baseline candidate with no trial errors from rg_compare_experiments.')
        d.install(vary(d.doc,selected.settings))
        d.selectedCandidate={experimentId:run.experimentId,candidateId:a.candidateId}
        return {...d.status(),settings:selected.settings,next:'Run rg_simulate to verify the new draft.'}
      })),
  ]
}
