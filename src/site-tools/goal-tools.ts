import type { Workshop } from '../workshop'
import type { Draft } from './draft'
import { goalList, checkGoals, evaluate } from './goals'
import { object, revision, takeId, tool } from './inputs'
import { hasPoses, lookup, noPoses } from './evidence'
import { staleTake } from './report'

export type Write=(token:string,fn:(draft:Draft)=>object)=>object

export function goalTools(s:Workshop,write:Write) {
  return [
    tool('rg_define_goals','Set up to eight temporary goals for this draft. Event checks an actor’s first signal or strike time and whole-run count. Order checks a sequence. Also supports notes, water (mL), route proximity, impacts and design changes. Sets the comparison baseline. Does not edit or simulate.',false,
      object({revision,goals:goalList}),a=>write(a.revision,d=>{
        checkGoals(d.doc,a.goals)
        d.define(a.goals)
        return {revision:d.revision,goalId:d.goalSet!.goalId,goals:a.goals,evaluation:d.assessment??null,
          next:'Simulate, evaluate a recorded take, or run a bounded experiment. After edits use the latest revision.'}
      })),
    tool('rg_evaluate_goals','Score a take against the stored draft goals or supply goals for a one-off check. Returns measured values, one-based failed goal numbers and a 0–1 score. Lower impact and change counts are objectives unless capped. Changes require a definition baseline.',true,
      object({takeId},{goals:goalList}),a=>{
        const r=lookup(s,a.takeId)
        if(!r)return staleTake
        if(!hasPoses(r.take))return noPoses
        const set=s.siteTools.draft?.goalSet,goals=a.goals??set?.goals
        if(!goals)throw new Error('Provide goals or set them with rg_define_goals on a draft.')
        checkGoals(r.take.machine,goals,!!set)
        return {takeId:r.takeId,goalId:a.goals?null:set?.goalId,goals,...evaluate(r.take,goals,set?.base)}
      }),
  ]
}
