import { test, expect, type Page } from '@playwright/test'
import { start, allowDrafts, useTools, click, inspect, draft } from './native-workshop'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

test('WebMCP · optimize the first drum beat against explicit perturbations without changing the draft',async({page})=>{
  await start(page,'wish')
  await allowDrafts(page)
  const call=useTools(page)
  const original=await draft(page)
  const blank=await call('new_machine',{source:'blank',durationSeconds:1.2,name:'Downbeat'})
  const {revision}=await call('add_parts',{revision:blank.revision,parts:[
    {id:'drum',family:'snare',positionMm:[0,0,0]},
    {id:'striker',family:'marble',positionMm:[0,143,0]},
  ]})
  const goal={type:'event',partId:'drum',fromSeconds:.19,toSeconds:.21}
  const {goalId}=await call('define_goals',{revision,goals:[goal,{type:'changes',maxCount:1}]})
  const before=await call('simulate',{revision,partIds:['drum']})
  expect(before.outcomes[0].action).toBe('Snare tapped')
  expect(before.evaluation).toMatchObject({met:false,failed:[1]})
  const parameters=[{partId:'striker',key:'yMm',min:200,max:320,steps:4}]
  const perturbations=[-2,2].map(offset=>({partId:'striker',key:'xMm',offset}))
  const run=await call('run_experiment',{revision,goalId,parameters,perturbations})
  expect(run).toMatchObject({totalTrials:15,simulations:15,candidates:4,
    baseline:{passed:0,met:false},best:{met:true,passed:3,errors:0},improvement:{metAll:true}})
  expect((await inspect(page,['striker']))).toMatchObject({revision,takeId:before.takeId,parts:[{positionMm:[0,143,0]}]})
  await page.getByText('Inspect candidates',{exact:false}).click()
  await expect(page.getByRole('combobox',{name:'Candidate'})).toHaveValue(run.best.candidateId)
  await page.getByRole('combobox',{name:'Candidate'}).selectOption('baseline')
  expect((await inspect(page)).revision).toBe(revision)
  const choice={experimentId:run.experimentId,candidateId:run.best.candidateId}
  const comparison=await call('compare_experiments',choice)
  expect(comparison.candidate.perturbed).toMatchObject([{met:true},{met:true}])
  expect((await call('compare_experiments')).experiments[0].canApply).toBe(true)
  const selected=await call('apply_candidate',{revision,...choice})
  expect(selected).toMatchObject({takeId:null,selectedCandidate:choice})
  expect(selected.revision).not.toBe(revision)
  expect(await page.webmcp.callTool('rg_apply_candidate',{revision:selected.revision,...choice})).toHaveProperty('error','STALE_EXPERIMENT')
  const after=await call('simulate',{revision:selected.revision,partIds:['drum']})
  expect(after.evaluation).toEqual(run.best.nominal.evaluation)
  expect(after.evaluation.met).toBe(true)
  console.info('Downbeat',JSON.stringify({height:run.best.values,before:before.outcomes[0].timeSeconds,after:after.outcomes[0].timeSeconds,
    perturbed:run.best.perturbed.map((item:{measured:string[]})=>item.measured[0]),improvement:run.improvement}))
  await call('propose_machine',{revision:selected.revision,reason:'Matched the opening beat across both offsets.'})
  await click(page,'Review changes')
  const dialog=page.getByRole('dialog')
  await expect(dialog).toContainText('All requirements met')
  await expect(dialog).toContainText('15 simulations')
  await expect(dialog).toContainText('Matched the opening beat')
  expect(await draft(page)).toBe(original)
})

async function heavy(page:Page) {
  await start(page,'water')
  await allowDrafts(page)
  const call=useTools(page)
  const {revision}=await call('new_machine',{source:'current',durationSeconds:20})
  await call('define_goals',{revision,goals:[{type:'event',partId:'chime'}]})
  const params={revision,parameters:[{partId:'tap',key:'settings.open',min:15,max:99,steps:12}]}
  return {params,revision}
}

test('WebMCP · cancelling an experiment stops its worker, keeps the revision and stores no incomplete results',async({page})=>{
  const {params,revision}=await heavy(page)
  const pending=page.webmcp.callTool('rg_run_experiment',params)
  await expect(page.getByRole('progressbar',{name:'Experiment trials'})).toBeVisible()
  expect(await page.webmcp.callTool('rg_update_parts',{revision,name:'Conflict'})).toHaveProperty('error','BUSY')
  await click(page,'Cancel run')
  expect(await pending).toHaveProperty('error','CANCELLED')
  expect(await inspect(page)).toMatchObject({revision,running:false,takeId:null})
  expect(await page.webmcp.callTool('rg_compare_experiments',{})).toHaveProperty('experiments',[])
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
})

test('WebMCP · a permission change revokes a running experiment and its draft',async({page})=>{
  const {params}=await heavy(page)
  const saved=await draft(page)
  const pending=page.webmcp.callTool('rg_run_experiment',params).catch((e:Error)=>({hostError:e.message}))
  await expect(page.getByRole('progressbar',{name:'Experiment trials'})).toBeVisible()
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
  const reply=await pending
  if('hostError' in reply)expect(reply.hostError).toMatch(/cancel|remov|abort|no longer|unregister/i)
  else expect(reply).toHaveProperty('error','CANCELLED')
  await expect(page.getByRole('button',{name:'Run',exact:true})).toBeVisible()
  expect(await draft(page)).toBe(saved)
})

test('WebMCP · lowering simulation access cancels an active sweep without throwing away authorized work',async({page})=>{
  const {params,revision}=await heavy(page)
  const pending=page.webmcp.callTool('rg_run_experiment',params).catch((e:Error)=>({hostError:e.message}))
  await expect(page.getByRole('progressbar',{name:'Experiment trials'})).toBeVisible()
  await click(page,'Manage site tools')
  await page.getByRole('checkbox',{name:/Run simulations/}).uncheck()
  await click(page,'Update access')
  await expect.poll(async()=>(await page.webmcp.tools()).some(t=>t.name==='rg_run_experiment')).toBe(false)
  const reply=await pending
  if('hostError' in reply)expect(reply.hostError).toMatch(/cancel|remov|abort|no longer|unregister/i)
  else expect(reply).toHaveProperty('error','CANCELLED')
  expect(await inspect(page)).toMatchObject({revision,running:false,takeId:null,draft:true})
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
})
