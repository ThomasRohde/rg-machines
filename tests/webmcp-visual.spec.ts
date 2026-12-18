import { test, expect } from '@playwright/test'
import { start, allowDrafts, useTools, click, inspect, draft, allow, watchReady } from './native-workshop'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

test('WebMCP · highlight and measure two components then restore the camera and local selection',async({page})=>{
  await start(page,'wish')
  await allow(page)
  const call=useTools(page)
  const before=await call('get_context'),saved=await draft(page)
  const pair=['pump','candle']
  expect(await call('present',{partIds:pair,isolate:true,focus:true,annotation:'distance'})).toMatchObject({
    active:true,highlightedIds:pair,isolatedIds:pair,pointsMm:[[-118,0,-30],[217,0,-16]],
  })
  await expect(page.getByText(/mm · authored points/)).toBeVisible()
  expect((await call('get_context')).camera).not.toEqual(before.camera)
  if(process.env.RG_GUIDE_SHOTS)await page.screenshot({path:'output/webmcp/distance.png'})
  const beforeError=(await call('get_context')).camera
  for(const options of [{eyeMm:[100,0,50],targetMm:[100,0,50]},{partIds:['missing']},{annotation:'distance',partIds:['cup']}]){
    expect(await page.webmcp.callTool('rg_present',options)).toHaveProperty('error')
    expect((await call('get_context')).camera).toEqual(beforeError)
  }
  await click(page,'Restore previous view')
  expect(await call('get_context')).toMatchObject({revision:before.revision,selectedIds:before.selectedIds,
    presentation:{active:false},camera:before.camera})
  expect(await call('present',{partIds:['cup'],annotation:'envelope',focus:true,angle:'above'}))
    .toMatchObject({highlightedIds:['cup'],annotation:expect.stringMatching(/bounds/)})
  expect(await call('present',{action:'clear'})).toMatchObject({active:true,highlightedIds:[],annotation:null})
  await call('present',{eyeMm:[0,520,1150],targetMm:[0,110,0],fovDegrees:32})
  await click(page,'Stop site tools')
  await expect(page.getByRole('button',{name:'Restore previous view'})).toHaveCount(0)
  await allow(page)
  expect((await call('get_context')).camera).toEqual(before.camera)
  expect(await draft(page)).toBe(saved)
})

test('WebMCP · preview a draft trajectory, follow a marble, mark the strike and return to build',async({page})=>{
  await start(page,'wish')
  await allowDrafts(page)
  const call=useTools(page),saved=await draft(page)
  const blank=await call('new_machine',{source:'blank',durationSeconds:3})
  const {revision}=await call('add_parts',{revision:blank.revision,parts:[
    {id:'track',family:'ramp'},{id:'ball',family:'marble',snapTo:'track'},
    {id:'row',family:'domino',snapTo:'track',values:{count:8}},{id:'finish',family:'bell',snapTo:'row'},
  ]})
  const {takeId,outcomes}=await call('simulate',{revision,partIds:['finish']})
  const {eventId,timeSeconds}=outcomes[0]
  const control=(options:object)=>call('control_playback',{takeId,...options})
  expect(await control({action:'preview'})).toMatchObject({mode:'watch',playing:false})
  await watchReady(page)
  expect(await call('present',{partIds:['ball'],annotation:'trajectory',takeId,focus:true}))
    .toMatchObject({annotation:expect.stringContaining('ball:0 path')})
  await expect(page.getByText(/ball:0 path/)).toBeVisible()
  if(process.env.RG_GUIDE_SHOTS)await page.screenshot({path:'output/webmcp/path.png'})
  expect(await control({action:'replay',fromSeconds:0,toSeconds:.4,speed:.5,followPartId:'ball'}))
    .toMatchObject({playing:true,camera:'Free',following:'ball:0'})
  await expect.poll(async()=>(await call('get_context')).playback).toMatchObject({playing:false,seconds:.4})
  expect(await control({action:'seek',eventId,leadSeconds:.06,camera:'Director'})).toMatchObject({
    playing:false,following:null,timeSeconds:expect.closeTo(timeSeconds-.06)})
  const mark=await call('present',{takeId,annotation:'event',eventId,focus:true})
  expect(mark.highlightedIds.sort()).toEqual(['finish','row'])
  expect(mark.pointsMm[0]).toEqual((await call('query_events',{takeId,eventId})).events[0].positionMm)
  const samples=await call('inspect_film',{takeId,partIds:['row','finish'],frame:'workshop',sampleSeconds:[timeSeconds-.06,timeSeconds]})
  expect(samples.samples).toHaveLength(2)
  expect(samples.samples[1].framing).toEqual((await call('inspect_film',{takeId,partIds:['row','finish'],frame:'workshop',timeSeconds})).framing)
  expect(samples).not.toHaveProperty('shots')
  expect(samples).not.toHaveProperty('export')
  for(const sampleSeconds of [[1,1],[4],[0,.1,.2,.3,.4,.5,.6,.7,.8]]){
    const error=await page.webmcp.callTool('rg_inspect_film',{takeId,partIds:['row'],sampleSeconds}).catch(()=>({error:'HOST'}))
    expect(error).toHaveProperty('error')
  }
  expect(await control({action:'restore'})).toMatchObject({mode:'build',active:false})
  expect(await inspect(page)).toMatchObject({draft:true,revision,takeId})
  await control({action:'seek',eventId,speed:.25})
  await call('present',{takeId,annotation:'event',eventId,focus:true})
  expect(await page.webmcp.callTool('rg_update_parts',{revision,name:'Blocked'})).toHaveProperty('error','BUSY')
  expect(await call('propose_machine',{revision,reason:'Watch the last handoff.'})).toHaveProperty('awaitingUserReview',true)
  expect(await call('get_context')).toMatchObject({mode:'watch',takeId,playback:{playing:false,speed:.25},
    presentation:{active:true,highlightedIds:expect.arrayContaining(['row','finish'])}})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('Watch the last handoff.')
  await click(page,'Return for changes')
  expect(await call('get_context')).toMatchObject({mode:'build',draft:{proposed:false}})
  expect(await draft(page)).toBe(saved)
})

test('WebMCP · restore Watch and remove preview marks before a manual film export',async({page})=>{
  await start(page,'wish')
  await allow(page)
  await click(page,'Run')
  await watchReady(page)
  const call=useTools(page)
  if(await page.getByRole('button',{name:'Pause',exact:true}).isVisible())await click(page,'Pause')
  const before=await call('get_context'),takeId=before.takeId
  await call('control_playback',{takeId,action:'seek',timeSeconds:.91,camera:'Wide',speed:.25})
  await call('present',{partIds:['pump','candle'],focus:true,isolate:true,annotation:'distance'})
  await click(page,'Share')
  const dialog=page.getByRole('dialog')
  await expect(dialog).toContainText('One Take · Edited speed')
  expect(before.director).toMatchObject({timeUnit:'film seconds',active:expect.any(String)})
  expect(await call('get_context')).toMatchObject({presentation:{active:false,isolatedIds:[],highlightedIds:[]},
    playback:{speed:1,playing:false},camera:{mode:'Director'}})
  await click(page,'Close')
  const restored=await call('get_context')
  expect(restored.director.active).toBe(before.director.active)
  expect(restored.playback.seconds).toBeCloseTo(before.playback.seconds,2)
  expect(restored.takeId).toBe(takeId)
})
