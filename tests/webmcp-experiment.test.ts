import { afterEach, expect, it, vi } from 'vitest'
import { siteHost } from './site-host'
import { makeAWish } from '../src/collection/wish'
import { simulate } from '../src/physics/simulate'
import { experimentRequest, perturb, planExperiment, vary } from '../src/site-tools/sweep'
import { experiment, report } from '../src/site-tools/experiment'
import type { GoalSet } from '../src/site-tools/goals'

afterEach(()=>vi.unstubAllGlobals())

function plan(params:object) {
  const doc=makeAWish()
  const goalSet:GoalSet={revision:'r',goalId:'g',base:doc,goals:[{type:'event',partId:'candle'}]}
  return planExperiment(doc,goalSet,experimentRequest.read({revision:'r',...params},'args'))
}
const axis={partId:'candle',key:'zMm'}

it('rejects costly or ambiguous requests before a worker can start',async()=>{
  const {tools,call,edit}=await siteHost()
  call('new_machine',{source:'current'})
  edit('define_goals',{goals:[{type:'event',partId:'candle'}]})
  const original=tools.draft!.revision
  const p={...axis,min:-30,max:30,steps:13},offset={...axis,offset:2}
  const parameters=[{...axis,values:[0,2]}]
  for(const request of [
    {parameters:[p]},{parameters:[p],candidateBudget:37},{parameters:[p],candidateBudget:13,maxSimulations:13},
    {parameters:[p],candidateBudget:13,goalId:'old'},{parameters:[{...p,key:'values.__proto__'}]},
    {parameters:[{...axis,key:'settings.wind',values:[200000]}]},{parameters:[{...p,key:'settings.missing',steps:3}]},
    {parameters:[{...axis,values:[1,1]}]},{parameters:[...parameters,...parameters]},
    {parameters:[{...axis,values:[-16]}]},{parameters:[{...p,steps:3,values:[3]}]},
    {parameters,perturbations:[offset,offset]},{parameters,perturbations:[{...offset,offset:0}]},
    {parameters,perturbations:[{...offset,offset:60000}]},
  ])expect(edit('run_experiment',request),JSON.stringify(request)).toHaveProperty('error')
  expect(tools.draft).toMatchObject({revision:original,experiments:[],running:false})
  expect(plan({parameters:[p],candidateBudget:13}).trials).toBe(14)
})

it('replays a multi-parameter grid through editor rules, including a seated ball and a separate perturbation',()=>{
  const q=plan({parameters:[{partId:'track',key:'values.height',values:[65,85]},
    {partId:'candle',key:'settings.wind',values:[1.6,2.1]}],perturbations:[{partId:'marble',key:'xMm',offset:2}]})
  expect(q.candidates).toEqual([[65,1.6],[65,2.1],[85,1.6],[85,2.1]])
  expect(q.trials).toBe(10)
  const doc=vary(q.doc,[{partId:'track',key:'values.height',value:65}])
  expect(doc.parts[4].pos[1]).toBeGreaterThan(q.doc.parts[4].pos[1])
  const shifted=perturb(doc,q.adjustments[0])
  expect(shifted.parts[4].pos[0]-doc.parts[4].pos[0]).toBeCloseTo(.002,9)
})

it('uses a deterministic baseline and rejects placement failures as winners',async()=>{
  const grid=plan({parameters:[{...axis,values:[-14,104,55000]}]})
  const progress:number[]=[]
  const run=await experiment(grid,simulate,d=>progress.push(d))
  const result=report(run)
  expect(progress).toEqual([1,2,3,4])
  expect(result.best?.candidateId).toBe('baseline')
  expect(result.tested[3].errors).toBe(1)
  expect(result.simulations).toBe(3)
  expect(result.tested[2].met).toBe(false)
  expect(result.tested[1].met).toBe(true)
  expect(result.tested[0].measured).toEqual(result.tested[1].measured)
  expect(JSON.stringify(run)).not.toContain('samples')
},15000)

it('limits change costs to the candidate design while perturbing a different part',async()=>{
  const grid=plan({parameters:[{...axis,values:[0]}],perturbations:[{partId:'marble',key:'zMm',offset:2}]})
  grid.goalSet.goals=[{type:'changes',maxCount:1}]
  const run=await experiment(grid,simulate,()=>{})
  expect(run.simulations).toBe(4)
  expect(run.rows.map(c=>c.trials.map(t=>t.evaluation?.results[0].measurements)))
    .toEqual([[{count:0},{count:0}],[{count:1},{count:1}]])
},15000)

it('terminates an in-flight experiment for a host abort, access revocation or discard',async()=>{
  const {tools,call,edit}=await siteHost()
  const terminate=vi.fn()
  vi.stubGlobal('Worker',class {postMessage(){} terminate=terminate})
  for(const action of ['abort','discard','stop']){
    call('new_machine',{source:'current'})
    edit('define_goals',{goals:[{type:'event',partId:'candle'}]})
    const d=tools.draft!,controller=new AbortController()
    const promise=edit('run_experiment',{parameters:[{...axis,values:[0,2]}]},controller.signal)
    expect(d.running).toBe(true)
    if(action==='abort')controller.abort()
    else if(action==='discard')tools.discard()
    else tools.stop()
    expect(await promise).toMatchObject({error:'CANCELLED'})
    expect(d.running).toBe(false)
    expect(d.experiments).toHaveLength(0)
    tools.discard()
  }
  expect(terminate).toHaveBeenCalledTimes(3)
})
