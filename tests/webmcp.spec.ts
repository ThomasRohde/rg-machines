import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { permitted, scopes } from '../src/site-tools/access'

const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true})
const click = (page:Page,name:string) => button(page,name).click()
const inspect = (page:Page,partIds?:string[]) => page.webmcp.callTool('rg_inspect_machine',partIds ? {partIds} : {})
const read = (page:Page,takeId:string,partIds:string[]) => page.webmcp.callTool('rg_read_take',{takeId,partIds})
const draft = (page:Page) => page.evaluate(()=>localStorage.getItem('rg.workshop.draft.1'))

async function start(page:Page,example:string) {
  page.on('pageerror',error=>{throw error})
  // Resolve the fragment against the configured workshop, including its Pages subdirectory.
  await page.goto('#example='+example)
  await expect(button(page,'Run')).toBeEnabled({timeout:45000})
}

async function project(page:Page,item:string) {
  await click(page,'Project menu')
  await page.getByRole('dialog').getByRole('button',{name:item,exact:true}).click()
}

async function allow(page:Page) {
  await project(page,'Site tools')
  await expect(button(page,'Allow site tools')).toBeVisible()
  expect(await page.webmcp.tools()).toEqual([])
  await click(page,'Allow site tools')
  await expect(button(page,'Stop site tools')).toBeVisible()
  await expect.poll(async()=> (await page.webmcp.tools()).map(t=>t.name).sort())
    .toEqual(permitted('replay').sort())
}


test('WebMCP · inspection discovers context, a mechanism and graph edges without authoring or replay',async({page})=>{
  await start(page,'wish')
  await project(page,'Site tools')
  await page.getByRole('checkbox',{name:/Guide the replay/}).uncheck()
  await click(page,'Allow site tools')
  await expect.poll(async()=> (await page.webmcp.tools()).map(t=>t.name).sort()).toEqual([...scopes.inspect].sort())
  const call=(name:string,args:Record<string,unknown>={})=>page.webmcp.callTool('rg_'+name,args)
  const info=await call('get_context')
  expect(info).toMatchObject({access:'inspect',intent:{slug:'wish'},camera:{eyeMm:expect.any(Array)},takeId:null})
  expect(await inspect(page)).toMatchObject({revision:info.revision})
  expect((await call('list_examples',{query:'invisible'})).examples).toMatchObject([{slug:'power'}])
  expect(await call('list_parts',{minLiftMm:200})).toMatchObject({families:expect.arrayContaining([expect.objectContaining({kind:'lift'})])})
  expect(await call('describe_part',{family:'lift'})).toMatchObject({travel:{key:'height'}})
  expect(await call('get_machine_graph',{partIds:['cup'],hops:2,evidence:'designed'})).toMatchObject({
    edges:[{from:'cup',to:'tie',port:'A'},{from:'pump',to:'tie',port:'B'}],
  })
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
})

test('WebMCP · apply a mixed assembly, return it for revision, accept and restore with one undo',async({page})=>{
  await start(page,'wish')
  await allowDrafts(page)
  const call=(name:string,args:Record<string,unknown>={})=>page.webmcp.callTool('rg_'+name,args)
  const original=await inspect(page)
  const d=await call('new_machine',{source:'blank',name:'The last tile',durationSeconds:4})
  const built=await call('assemble',{revision:d.revision,steps:[
    {add:[{id:'track',family:'ramp'},{id:'ball',family:'marble',snapTo:'track'}]},
    {add:[{id:'row',family:'domino',snapTo:'track',values:{count:8}},{id:'finish',family:'bell',snapTo:'row'}]},
    {transform:{partIds:['row','finish'],group:'group'}},
  ]})
  expect(built).toMatchObject({partCount:4,validation:{canSimulate:true}})
  const {revision}=built
  const checkpoint=await call('checkpoint',{revision,action:'save',label:'First draft'})
  expect(await call('assemble',{revision,steps:[{remove:['row']},{remove:['nobody']}]})).toHaveProperty('error')
  expect(await call('compare_draft',{checkpointId:checkpoint.checkpointId})).toMatchObject({total:0,revision})
  const run=await call('simulate',{revision,partIds:['finish']})
  expect(run.outcomes[0].action).toBe('Bell struck')
  expect(await call('propose_machine',{revision,reason:'First test'})).toHaveProperty('awaitingUserReview',true)
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('First test')
  await click(page,'Return for changes')
  const change=await call('update_parts',{revision,parts:[{id:'finish',name:'Final bell'}]})
  expect(change.revision).not.toBe(revision)
  expect(await call('compare_draft',{checkpointId:checkpoint.checkpointId})).toMatchObject({total:1,changes:[{id:'finish'}]})
  expect(await call('simulate',{revision:change.revision,partIds:['finish']})).toMatchObject({outcomes:[{action:'Bell struck'}]})
  await call('propose_machine',{revision:change.revision,reason:'Named the finish for replay.'})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('Final bell')
  await click(page,'Accept machine')
  expect((await inspect(page)).name).toBe('The last tile')
  await page.keyboard.press('Control+z')
  expect(await inspect(page)).toMatchObject({name:original.name,parts:original.parts,revision:original.revision})
})

test('WebMCP · align and drive a spur pair and a travelling rack',async({page})=>{
  await start(page,'clock')
  await allowDrafts(page)
  const call=(name:string,args:Record<string,unknown>={})=>page.webmcp.callTool('rg_'+name,args)
  const d=await call('new_machine',{source:'blank',durationSeconds:3,name:'Transfer press'})
  let built=await call('add_parts',{revision:d.revision,parts:[
    {id:'motor',family:'clockmotor',positionMm:[-180,0,-200],values:{height:184},settings:{wind:4}},
    {id:'rack',family:'rack',positionMm:[300,0,180],values:{height:184}},
  ]})
  expect(built).toHaveProperty('partCount',2)
  for(const [id,targetId] of [['gear','motor'],['rack','gear']]) {
    const add=id==='gear'
    const plan=await call('find_placement',{mode:'drive',targetId,...(add?{family:'spur'}:{partId:id})})
    expect(plan).toHaveProperty('requestedPlacementFound',true)
    const valid=plan.candidates.find((c:{valid:boolean})=>c.valid)
    expect(valid.alignment).toMatchObject({aligned:true,perpendicularMm:0})
    built=await call(add?'add_parts':'update_parts',{revision:built.revision,parts:[{...valid.apply,id}]})
    expect(built).toHaveProperty('partCount',3)
    built=await call('connect_parts',{revision:built.revision,connections:[{partId:id,end:'drive',targetId}]})
    expect(built).toHaveProperty('partCount',3)
    const measured=await call('measure',{partId:id,targetId})
    expect(measured.drive).toMatchObject({aligned:true,connected:true})
    if(add)expect(measured.drive.mesh.ratio).toBeCloseTo(-2/3)
  }
  const partIds=['gear','rack']
  expect(await call('check_clearance',{partIds})).toMatchObject({placementError:null})
  const run=await call('simulate',{revision:built.revision,partIds})
  expect(run.outcomes).toMatchObject([{action:'Spur pair turning'},{action:'Rack travelling'}])
  const rotation=await call('get_state_at_time',{takeId:run.takeId,timeSeconds:.08,partIds:['gear']})
  const wheels=rotation.bodies.filter((b:{motion:string})=>b.motion==='hinge')
  expect(wheels).toHaveLength(2)
  expect(wheels[0].angularRadPerSecond[2]*wheels[1].angularRadPerSecond[2]).toBeLessThan(0)
  const travel=await call('get_trajectory',{takeId:run.takeId,partId:'rack',bodyId:'rack:1'})
  expect(travel.maxDisplacementMm).toBeGreaterThan(20)
  console.info('Transfer press',wheels.map((b:{angularRadPerSecond:number[]})=>b.angularRadPerSecond[2]),travel.maxDisplacementMm)
})

test('WebMCP · measure the clown rising in the supplied Toy Shop recording',async({page})=>{
  const file=process.env.RG_TOY_TAKE
  test.skip(!file,'Supply the original Midnight in the Toy Shop.rgtake as RG_TOY_TAKE.')
  const digest=()=>createHash('sha256').update(readFileSync(file!)).digest('hex')
  const before=digest()
  await start(page,'wish')
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles(file!)
  await watchReady(page)
  await click(page,'Edit')
  await allow(page)
  await click(page,'Watch')
  await watchReady(page)
  const {takeId,source}=await inspect(page)
  expect(source).toBe('imported')
  const call=(name:string,args:Record<string,unknown>)=>page.webmcp.callTool('rg_'+name,{takeId,...args})
  const events=await call('query_events',{type:'signal',partIds:['engine','jack','cascade']})
  const jack=events.events.find((e:{actorId:string})=>e.actorId==='jack')
  expect(jack).toBeTruthy()
  const trace=await call('trace_chain',{eventId:jack.eventId,direction:'backward'})
  expect(trace.steps[0].actorId).toBe('jack')
  const state=await call('get_state_at_time',{timeSeconds:jack.timeSeconds,partIds:['jack']})
  const clown=state.bodies.find((b:{role?:string})=>b.role==='clown')
  expect(clown).toMatchObject({bodyId:'jack:3',features:expect.arrayContaining(['head'])})
  const path=await call('get_trajectory',{partId:'jack',bodyId:clown.bodyId,localMm:clown.headCenterLocalMm,
    crossingYmm:clown.boxRimYmm,samples:5})
  const rise=path.firstUpwardCrossing
  expect(rise.bracketSeconds[0]).toBeGreaterThan(jack.timeSeconds)
  expect(path.maxDisplacementMm).toBeGreaterThan(50)
  expect(path.highestSeconds).toBeGreaterThan(rise.interpolatedSeconds)
  console.info('Toy Shop',JSON.stringify({sha256:before,signals:events.events.map((e:{actorId:string;timeSeconds:number})=>[e.actorId,e.timeSeconds]),
    rise,peak:path.highestSeconds,travel:path.maxDisplacementMm,rate:path.sampleHz}))
  expect(digest()).toBe(before)
})

async function watchReady(page:Page) {
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
  await expect(page.locator('.busy')).toHaveCount(0)
}

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

test('WebMCP · the workshop still runs when the API is disabled',async({playwright,channel,baseURL})=>{
  const browser=await playwright.chromium.launch({channel,args:['--disable-features=WebMCP']})
  try {
    const page=await browser.newPage({baseURL})
    await start(page,'chime')
    await click(page,'Project menu')
    await expect(button(page,'Site tools')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await click(page,'Watch')
    await watchReady(page)
    await expect(button(page,'Stop site tools')).toHaveCount(0)
  } finally { await browser.close() }
})

test('WebMCP · grants end on project replacement and reload, films expose no tools',async({page})=>{
  await start(page,'wish')
  await allow(page)
  const tools=await page.webmcp.tools()
  expect(tools.filter(t=>t.annotations?.readOnly).map(t=>t.name).sort()).toEqual([...scopes.inspect].sort())
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles('review/table.rgtake')
  await watchReady(page)
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
  await click(page,'Edit')
  await allow(page)
  const {takeId}=await inspect(page)
  expect(await page.webmcp.callTool('rg_read_take',{takeId})).toMatchObject({source:'imported'})
  await page.reload()
  await expect(button(page,'Run')).toBeEnabled({timeout:45000})
  expect(await page.webmcp.tools()).toEqual([])
  await page.goto(new URL('review/',page.url()).href)
  await expect(page).toHaveTitle(/Workshop films/)
  expect(await page.webmcp.tools()).toEqual([])
})

test('WebMCP · find the missed candle and pause at the puff without changing the draft',async({page})=>{
  await start(page,'wish')
  await allow(page)
  const initial=await inspect(page,['candle'])
  expect(initial).toMatchObject({mode:'build',takeId:null})
  expect(initial.parts).toContainEqual(expect.objectContaining({id:'candle',positionMm:[217,0,-16]}))
  const targets=['pump','candle','wheel','party']
  await click(page,'Run')
  await watchReady(page)
  const first=await inspect(page)
  expect(first.revision).toBe(initial.revision)
  const original=await read(page,first.takeId,targets)
  expect(original.outcomes).toContainEqual(expect.objectContaining({partId:'candle',timeSeconds:expect.closeTo(220/240,6)}))

  await click(page,'Edit')
  await click(page,'Inspector')
  await click(page,'Select Birthday candle')
  const z=page.getByRole('spinbutton',{name:'Z (mm)'})
  await z.fill('104')
  await z.press('Enter')
  const edited=await inspect(page,['candle'])
  expect(edited.revision).not.toBe(initial.revision)
  expect(edited.takeId).toBeNull()
  expect(edited.parts).toContainEqual(expect.objectContaining({id:'candle',positionMm:[217,0,104]}))
  const saved=await draft(page)
  expect(saved).toBeTruthy()

  await click(page,'Run')
  await watchReady(page)
  const {takeId,mode}=await inspect(page)
  expect(mode).toBe('watch')
  expect(takeId).not.toBe(first.takeId)
  expect(await read(page,first.takeId,targets)).toMatchObject({error:'STALE_TAKE'})
  const result=await read(page,takeId,targets)
  expect(result.source).toBe('simulation')
  expect(result.outcomes).toEqual(expect.arrayContaining([
    expect.objectContaining({partId:'candle',timeSeconds:null}),
    expect.objectContaining({partId:'wheel',timeSeconds:expect.closeTo(222/240,6)}),
    expect.objectContaining({partId:'party',timeSeconds:expect.closeTo(233/240,6)}),
  ]))
  const puff=result.events.find((event:{type:string;a:string})=>event.type==='signal' && event.a==='pump')
  expect(puff.timeSeconds).toBeCloseTo(219/240,6)
  const show=()=>page.webmcp.callTool('rg_show_event',{takeId,eventId:puff.eventId})
  await click(page,'Run diagnostics')
  expect(await show()).toHaveProperty('error')
  await click(page,'Close')
  await click(page,'Play')
  expect(await show()).toMatchObject({paused:true,timeSeconds:puff.timeSeconds})
  await expect(button(page,'Play')).toBeVisible()
  expect(Number(await page.getByRole('slider',{name:'Scrub'}).inputValue())).toBeCloseTo(puff.timeSeconds,3)
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
  await click(page,'Edit')
  expect(await draft(page)).toBe(saved)
  await click(page,'Undo')
  await expect(z).toHaveValue('-16')
  await expect(button(page,'Undo')).toBeDisabled()
})

test('WebMCP · earlier chime playback stays separate from a silent edited take',async({page})=>{
  await start(page,'chime')
  await allow(page)
  await click(page,'Watch')
  await watchReady(page)
  const original=await inspect(page)
  const chime=original.parts.find((p:{kind:string})=>p.kind==='chime').id
  await click(page,'Edit')
  await click(page,'Inspector')
  await click(page,'Select Roller')
  await click(page,'Delete')
  await click(page,'Run')
  await watchReady(page)
  const silent=await inspect(page)
  expect((await read(page,silent.takeId,[chime])).outcomes[0].timeSeconds).toBeNull()

  await click(page,'Edit')
  await project(page,'Replay last success')
  await watchReady(page)
  const earlier=await inspect(page)
  expect(earlier.earlierTake).toBe(true)
  expect(earlier.parts).toContainEqual(expect.objectContaining({kind:'roller'}))
  const replay=await read(page,earlier.takeId,[chime])
  expect(replay.earlierTake).toBe(true)
  expect(replay.outcomes[0].timeSeconds).toBeCloseTo(1.008,3)
  await click(page,'Edit')
  const restored=await inspect(page)
  expect(restored.earlierTake).toBe(false)
  expect(restored.parts).not.toContainEqual(expect.objectContaining({kind:'roller'}))
  expect((await read(page,restored.takeId,[chime])).outcomes[0].timeSeconds).toBeNull()
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
})

async function allowDrafts(page:Page) {
  await project(page,'Site tools')
  const author=page.getByRole('checkbox',{name:'Allow machine authoring'})
  await expect(author).not.toBeChecked()
  await author.check()
  await click(page,'Allow site tools')
  await expect(button(page,'Stop site tools')).toBeVisible()
  await expect.poll(async()=> (await page.webmcp.tools()).map(t=>t.name).sort()).toEqual(permitted('simulate').sort())
  expect((await page.webmcp.tools()).map(t=>t.name)).toEqual(expect.arrayContaining([
    'rg_add_parts','rg_compare_takes','rg_connect_parts','rg_describe_part','rg_duplicate_parts',
    'rg_inspect_machine','rg_list_parts','rg_new_machine','rg_propose_machine','rg_read_take',
    'rg_remove_parts','rg_show_event','rg_simulate','rg_update_parts','rg_validate_machine',
  ]))
  expect((await page.webmcp.tools()).filter(t=>t.annotations?.readOnly).map(t=>t.name).sort()).toEqual([
    ...scopes.inspect,'rg_compare_takes','rg_compare_draft',
  ].sort())
}

test('WebMCP · build a new chain, test its handoffs, preview, accept and undo just once',async({page})=>{
  await start(page,'wish')
  await allow(page)
  await allowDrafts(page)
  const call=(tool:string,args:Record<string,unknown>={})=>page.webmcp.callTool('rg_'+tool,args)
  const saved=await draft(page)
  const before=await inspect(page)
  const found=await call('list_parts',{query:'ball'})
  expect(found.families).toContainEqual(expect.objectContaining({family:'marble'}))
  expect(await call('describe_part',{family:'marble'})).toMatchObject({
    values:expect.arrayContaining([expect.objectContaining({key:'length',label:'Diameter',unit:'mm'})]),
    snapTargets:expect.arrayContaining(['ramp']),
  })
  const startDraft=await call('new_machine',{source:'blank',name:'The last tile',durationSeconds:4})
  expect(startDraft).toMatchObject({partCount:0,validation:{canSimulate:false}})
  const {revision}=await call('add_parts',{revision:startDraft.revision,parts:[
    {id:'track',family:'ramp'},{id:'ball',family:'marble',snapTo:'track'},
    {id:'row',family:'domino',snapTo:'track',values:{count:8}},{id:'finish',family:'bell',snapTo:'row'},
  ]})
  expect(await call('validate_machine')).toMatchObject({revision,partCount:4,validation:{canSimulate:true,movingPieces:9}})
  expect(await call('remove_parts',{revision:startDraft.revision,partIds:['finish']})).toMatchObject({error:'STALE_REVISION'})
  expect(await call('propose_machine',{revision})).toMatchObject({error:'SIMULATE_FIRST'})
  const result=await call('simulate',{revision,partIds:['finish']})
  expect(result.outcomes).toMatchObject([{action:'Bell struck',timeSeconds:expect.closeTo(359/240,6)}])
  const eventId=result.outcomes[0].eventId
  const log=await call('query_events',{takeId:result.takeId,type:'bell',participant:'both',partIds:['row','finish']})
  expect(log.events[0]).toMatchObject({actorId:'finish',eventId,impulseNs:expect.any(Number),positionMm:expect.any(Array)})
  const path=await call('get_trajectory',{takeId:result.takeId,partId:'ball',samples:4})
  expect(path.points).toHaveLength(4)
  expect(path.travelMm).toBeGreaterThan(150)
  expect(await call('find_placement',{family:'bell',mode:'trajectory',targetId:'ball',takeId:result.takeId,timeSeconds:.65}))
    .toMatchObject({candidates:expect.arrayContaining([expect.objectContaining({positionMm:expect.any(Array)})])})
  const trace=await call('trace_chain',{takeId:result.takeId,eventId,direction:'backward'})
  expect(trace.steps[0]).toHaveProperty('eventId',eventId)
  expect(trace.steps.length).toBeGreaterThan(1)
  expect(await call('propose_machine',{revision})).toMatchObject({awaitingUserReview:true})
  expect(await call('update_parts',{revision,name:'Late change'})).toMatchObject({error:'IN_REVIEW'})
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Delete')
  await click(page,'Preview run')
  await watchReady(page)
  await expect(button(page,'Share')).toHaveCount(0)
  await expect(button(page,'Save take')).toHaveCount(0)
  expect(await call('show_event',{takeId:result.takeId,eventId})).toMatchObject({paused:true,timeSeconds:expect.closeTo(359/240,6)})
  await click(page,'Back to draft')
  await page.setViewportSize({width:320,height:680})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('Bell struck')
  expect(await draft(page)).toBe(saved)
  expect(new URL(page.url()).hash).toBe('#example=wish')
  await click(page,'Accept machine')
  expect(await inspect(page)).toMatchObject({draft:false,name:'The last tile',partCount:4,takeId:result.takeId})
  expect(await draft(page)).not.toBe(saved)
  expect(new URL(page.url()).hash).toBe('')
  await project(page,'Undo')
  expect(await inspect(page)).toMatchObject({revision:before.revision,partCount:11})
  await click(page,'Project menu')
  await expect(page.getByRole('dialog').getByRole('button',{name:'Undo',exact:true})).toBeDisabled()
})

test('WebMCP · repair the candle in a copy, compare takes and discard without changing unsaved work',async({page})=>{
  await start(page,'wish')
  await click(page,'Inspector')
  await click(page,'Select Birthday candle')
  const z=page.getByRole('spinbutton',{name:'Z (mm)'})
  await z.fill('104')
  await z.press('Enter')
  await allowDrafts(page)
  const call=(tool:string,args:Record<string,unknown>)=>page.webmcp.callTool('rg_'+tool,args)
  const before=await inspect(page)
  const saved=await draft(page)
  const copy=await call('new_machine',{source:'current'})
  const targets=['pump','candle','wheel','party']
  const first=await call('simulate',{revision:copy.revision,partIds:targets})
  expect(first.outcomes[1].status).toBe('not_recorded')
  const fixed=await call('update_parts',{revision:copy.revision,parts:[{id:'candle',offsetMm:[0,0,-120],settings:{wind:1.8}}]})
  expect(fixed).toMatchObject({takeId:null,previousTakeId:first.takeId,parts:[{positionMm:[217,0,-16]}]})
  const second=await call('simulate',{revision:fixed.revision,partIds:targets})
  const diff=await call('compare_takes',{beforeTakeId:first.takeId,afterTakeId:second.takeId,partIds:targets})
  expect(diff.outcomes).toMatchObject([
    {partId:'pump',deltaSeconds:0},
    {partId:'candle',before:{status:'not_recorded'},after:{action:'Candle out',timeSeconds:expect.closeTo(220/240,6)}},
    {partId:'wheel',deltaSeconds:0},{partId:'party',deltaSeconds:0},
  ])
  expect(await call('get_state_at_time',{takeId:first.takeId,timeSeconds:1})).toHaveProperty('error','NO_POSES')
  expect((await read(page,first.takeId,['candle'])).outcomes[0].status).toBe('not_recorded')
  await call('propose_machine',{revision:fixed.revision})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('Candle out')
  await click(page,'Return for changes')
  const copyParts=await call('duplicate_parts',{revision:fixed.revision,partIds:['cup','pump','tie'],offsetMm:[0,0,-300]})
  expect(copyParts.parts[2].ends).toMatchObject([{partId:copyParts.parts[0].id},{partId:copyParts.parts[1].id}])
  const removed=await call('remove_parts',{revision:copyParts.revision,partIds:[copyParts.parts[0].id]})
  expect(removed.validation.openEnds).toContain(copyParts.parts[2].id)
  const connected=await call('connect_parts',{revision:removed.revision,connections:[
    {partId:copyParts.parts[2].id,end:'A',targetId:'cup',body:'0',localMm:[54,0,-38]},
  ]})
  expect(connected.validation.openEnds).toEqual([])
  await click(page,'Discard draft')
  expect(await inspect(page)).toMatchObject({draft:false,revision:before.revision,selectedIds:['candle']})
  await expect(z).toHaveValue('104')
  expect(await draft(page)).toBe(saved)
  expect(await call('read_take',{takeId:second.takeId})).toHaveProperty('error')
  await call('new_machine',{source:'blank',space:'room'})
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
  await expect(z).toHaveValue('104')
  expect(await draft(page)).toBe(saved)
})

test('WebMCP · connect a drive shaft and verify actual motion, then stop during preview',async({page})=>{
  await start(page,'chime')
  await allowDrafts(page)
  const call=(tool:string,args:Record<string,unknown>)=>page.webmcp.callTool('rg_'+tool,args)
  await click(page,'Watch')
  await watchReady(page)
  const original=await inspect(page)
  await click(page,'Edit')
  const saved=await draft(page)
  const blank=await call('new_machine',{source:'blank',durationSeconds:3,name:'First gear'})
  const added=await call('add_parts',{revision:blank.revision,parts:[
    {id:'motor',family:'clockmotor',positionMm:[-270,0,-165],settings:{wind:4}},
    {id:'pair',family:'spur',positionMm:[0,0,0]},
  ]})
  const loose=await call('simulate',{revision:added.revision,partIds:['pair']})
  expect(loose.outcomes[0].status).toBe('not_recorded')
  const linked=await call('connect_parts',{revision:added.revision,connections:[
    {partId:'pair',end:'drive',targetId:'motor'},
  ]})
  expect(linked.parts[0].ends[0]).toMatchObject({partId:'motor',body:'0'})
  const turning=await call('simulate',{revision:linked.revision,partIds:['pair']})
  expect(turning.outcomes[0]).toMatchObject({status:'recorded',action:'Spur pair turning'})
  await click(page,'Preview run')
  await watchReady(page)
  await click(page,'Stop site tools')
  await expect.poll(()=>page.webmcp.tools()).toEqual([])
  await expect(button(page,'Run')).toBeEnabled()
  expect(await draft(page)).toBe(saved)
  await allow(page)
  expect(await inspect(page)).toMatchObject({draft:false,takeId:expect.any(String),name:original.name})
  await click(page,'Watch')
  await watchReady(page)
  await expect(page.getByRole('heading',{name:original.name})).toBeVisible()
})

test('WebMCP · assemble Make a Wish from a blank board with the same five outcomes',async({page})=>{
  await start(page,'wish')
  await allowDrafts(page)
  const call=(tool:string,args:Record<string,unknown>)=>page.webmcp.callTool('rg_'+tool,args)
  const partIds=['cup','pump','candle','wheel','party']
  const copy=await call('new_machine',{source:'current'})
  const original=await call('simulate',{revision:copy.revision,partIds})
  await click(page,'Discard draft')

  // Use only published inspector units, snap placement and body-local eyelets.
  const blank=await call('new_machine',{source:'blank',name:'A second wish',durationSeconds:4})
  const added=await call('add_parts',{revision:blank.revision,parts:[
    {id:'trestle-a',family:'support',positionMm:[-550,0,62],values:{length:32,height:121,width:77}},
    {id:'trestle-b',family:'support',positionMm:[-280,0,62],values:{length:32,height:121,width:77}},
    {id:'bench',family:'support',positionMm:[-415,121,62],values:{length:360,height:13,width:84},material:'maple'},
    {id:'track',family:'ramp',variant:'straight',positionMm:[-414,134,62],values:{length:350,height:55,width:64}},
    {id:'marble',family:'marble',snapTo:'track',values:{length:39,mass:89}},
    {id:'cup',family:'cup',positionMm:[-170,0,62]},
    {id:'pump',family:'bellows',positionMm:[-118,0,-30],values:{height:122},settings:{spring:16}},
    {id:'tie',family:'band',positionMm:[-118,94,16],values:{length:34},settings:{stiffness:49}},
    {id:'wheel',family:'pinwheel',positionMm:[68,0,-30],values:{height:73,length:104}},
    {id:'candle',family:'candle',positionMm:[217,0,-16],values:{height:69}},
    {id:'party',family:'confetti',positionMm:[28,0,11]},
  ]})
  const linked=await call('connect_parts',{revision:added.revision,connections:[
    {partId:'tie',end:'A',targetId:'cup',body:'0',localMm:[54,0,-38]},
    {partId:'tie',end:'B',targetId:'pump',body:'0',localMm:[0,0,38]},
  ]})
  expect(linked).toMatchObject({partCount:11,validation:{canSimulate:true,openEnds:[],unsupportedMounts:[]}})
  const rebuilt=await call('simulate',{revision:linked.revision,partIds})
  for (const [i,partId] of partIds.entries()) {
    const {action,timeSeconds}=original.outcomes[i]
    expect(rebuilt.outcomes[i]).toMatchObject({partId,action,timeSeconds,count:1})
  }
  await call('propose_machine',{revision:linked.revision})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText(/Cup tipped.*Puff.*Candle out.*Pinwheel turned.*Confetti/s)
  await page.keyboard.press('Escape')
  await click(page,'Discard draft')
})
