import { silverLining } from './catalog-spotlight'
import { curtain } from '../src/collection/curtain'
import { opening } from './catalog-titles'
import { duet } from './catalog-scenery'
import { crossingRun,raisedSpan } from './catalog-crossings'
import { nightMail } from './catalog-cableway'
import { transfer } from './catalog-actuators'
import { holding } from './catalog-magnetic'
import { powerAt } from '../src/props/power-recording'
import { nightlight } from './catalog-circuit'
import { uphill } from './catalog-watercourse'
import { machine, part } from '../src/collection/tools'
import { readMovie } from '../src/documents/movie'
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import type { Machine, Take } from '../src/model'

const btn = (p:Page, name:string) => p.getByRole('button',{name,exact:true})
const field = (p:Page, name:string) => p.getByRole('spinbutton',{name,exact:true})
const hit = (p:Page, name:string) => btn(p,name).click()

async function ready(page:Page) {
  await expect(btn(page,'Run')).toBeEnabled({timeout:30000})
  await expect(page.locator('.busy')).toHaveCount(0)
  await expect(page.locator('.part-thumb img')).toHaveCount(8)
}

async function start(page:Page, path='/') {
  await page.goto(path)
  await ready(page)
}

async function project(page:Page, name:string) {
  await hit(page,'Project menu')
  // Menu items sometimes have a visible shortcut following the text.
  await page.getByRole('dialog').getByRole('button',{name,exact:false}).click()
}

async function watch(page:Page, play=false) {
  await hit(page,play?'Run':'Watch')
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:30000})
  await expect(page.locator('.busy')).toHaveCount(0)
}

async function classicDirector(page:Page) {
  await watch(page,true)
  // These v1 round trips verify the original cuts and a real-time mix.
  // Run now selects a continuous v2 film. Switch explicitly to the classic edit.
  const camera=page.getByLabel('Camera',{exact:true})
  await expect(camera).toHaveValue('One Take')
  await camera.selectOption('Director')
}

async function diagnostics(page:Page, result:string|RegExp) {
  await hit(page,'Run diagnostics')
  await expect(page.getByRole('dialog')).toContainText(result)
  await hit(page,'Close')
}

async function number(page:Page, name:string, n:number) {
  await field(page,name).fill(String(n))
  await field(page,name).press('Enter')
}

async function save(page:Page, label:string, name:string) {
  await page.getByLabel(label,{exact:true}).fill(name)
  await hit(page,'Save')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function download(page:Page, button:string) {
  const wait = page.waitForEvent('download')
  await hit(page,button)
  const file=await wait
  return {name:file.suggestedFilename(),buffer:await readFile(await file.path())}
}

async function exportDesign(page:Page):Promise<Machine> {
  await hit(page,'Share')
  const saved=await download(page,'Design file')
  await hit(page,'Close')
  return JSON.parse(saved.buffer.toString())
}

function readTake(file:Buffer) {
  expect(file.toString('ascii',0,4)).toBe('RGT1')
  const bytes=gunzipSync(file.subarray(4))
  const end=4+bytes.readUInt32LE(0)
  const meta=JSON.parse(bytes.toString('utf8',4,end)) as Omit<Take,'samples'>
  const poses=bytes.subarray(end)
  const pose=(t:number)=>{
    const start=Math.round(t*meta.fps)*meta.keys.length*28
    return poses.subarray(start,start+meta.keys.length*28)
  }
  expect(poses.length).toBe((Math.round(meta.duration*meta.fps)+1)*meta.keys.length*28)
  return {meta,poses,pose}
}

test.beforeEach(({page})=>{
  page.on('pageerror',error=>{throw error})
})

for(const [space,diameter,ring,width,height] of [
  ['Breakfast Bell',42,'2.317',1366,768],
  ['Across the Room',25,'25.000',1920,1080]
] as const) {
  test(space+' · zoom, move 1 mm, save a view and reopen in world coordinates',async({page})=>{
    await page.setViewportSize({width,height})
    await start(page)
    if(space==='Across the Room') await project(page,space)
    await hit(page,'Fit all')
    const original=await exportDesign(page)
    const marble=original.parts.find(p=>p.kind==='marble')!
    expect(marble.length*1000).toBe(diameter)
    await hit(page,'Inspector')
    await hit(page,'Focus Glass marble')
    await expect(btn(page,'Select Glass marble')).toHaveAttribute('aria-pressed','true')
    await expect(field(page,'Diameter (mm)')).toHaveValue(String(diameter))
    const x=Number(await field(page,'X (mm)').inputValue())
    await page.keyboard.press('ArrowRight')
    expect(Number(await field(page,'X (mm)').inputValue())).toBeCloseTo(x+1,4)
    await hit(page,'Views')
    await hit(page,'Save current view')
    await save(page,'View name','Release')
    await hit(page,'Previous view')
    await project(page,'Save as…')
    await save(page,'Machine name',space+' study')
    await project(page,'New room')
    await project(page,'Open library or file')
    await hit(page,'Open '+space+' study')
    await hit(page,'Views')
    await hit(page,'Release')
    await hit(page,'Inspector')
    await hit(page,'Select Glass marble')
    const edited=await exportDesign(page)
    expect(edited.views[0].name).toBe('Release')
    const saved=edited.parts.find(p=>p.id===marble.id)!
    expect(saved.pos[0]-marble.pos[0]).toBeCloseTo(.001,11)
    expect(saved.pos.slice(1)).toEqual(marble.pos.slice(1))
    expect(saved.length).toBe(marble.length)
    await hit(page,'Fit all')
    await project(page,space)
    expect(await exportDesign(page)).toEqual(original)
    await watch(page)
    await diagnostics(page,'Bell struck at '+ring+' s.')
  })

  test(space+' · remove lever to interrupt the chain, undo to restore it',async({page})=>{
    await start(page,'/?gpu=gl')
    await expect(page.locator('.viewport')).toHaveAttribute('data-renderer','WebGL 2')
    if(space==='Across the Room') await project(page,space)
    const startState=await exportDesign(page)
    await hit(page,'Inspector')
    await hit(page,'Select Lever')
    await hit(page,'Delete')
    await watch(page)
    await diagnostics(page,'The bell stayed silent.')
    await hit(page,'Edit')
    await hit(page,'Undo')
    expect(await exportDesign(page)).toEqual(startState)
    await expect(page.locator('.draft-dot')).toHaveCount(0)
    await watch(page,true)
    await diagnostics(page,'Bell struck at '+ring+' s.')
    await hit(page,'Edit')
    expect(await exportDesign(page)).toEqual(startState)
    await project(page,'New room')
    await expect(btn(page,'Project menu')).toContainText('Untitled room')
  })
}

test('build a third machine, edit, save, reopen, share and replay the recorded poses without physics',async({page,browser})=>{
  test.setTimeout(150000)
  // Run plans a film after simulation. Watch and reopening a take do neither.
  let simulations=0,planners=0
  page.on('worker',worker=>{if(worker.url().includes('simulation.worker'))simulations++;else planners++})
  await start(page)
  await project(page,'New tabletop')
  for(const name of ['Ramp','Marble','Domino','Bell']) await hit(page,'Add '+name)
  await watch(page,true)
  await diagnostics(page,/Bell struck at/)
  await hit(page,'Edit')
  await hit(page,'Inspector')
  await hit(page,'Select Dominoes')
  await number(page,'Spacing (mm)',35)
  await hit(page,'Undo')
  await expect(field(page,'Spacing (mm)')).toHaveValue('34')
  await hit(page,'Redo')
  await expect(field(page,'Spacing (mm)')).toHaveValue('35')
  await project(page,'Save as…')
  await save(page,'Machine name','Around the corner')
  await page.reload()
  await ready(page)
  await expect(btn(page,'Project menu')).toContainText('Around the corner')
  await project(page,'Open library or file')
  await hit(page,'Open Around the corner')
  await watch(page,true)
  await diagnostics(page,/Bell struck at/)
  await hit(page,'Restart')
  await hit(page,'Pause')
  await hit(page,'Next frame')
  await page.getByLabel('Playback speed').selectOption('0.25')
  await hit(page,'Play')
  await hit(page,'Pause')
  await hit(page,'Save take')
  await save(page,'Take name','Corner recording')
  await hit(page,'Share')
  const link=page.getByLabel('Design link')
  await expect(link).toHaveValue(/#m=.+/)
  const href=await link.inputValue()
  const file=await download(page,'Take file')
  const original=readTake(file.buffer)
  expect(original.meta.hits.some(h=>h.type==='bell')).toBe(true)
  expect(original.meta.machine.parts[2].spacing).toBe(.035)
  expect(original.pose(0).equals(original.pose(3))).toBe(false)
  const design=await download(page,'Design file')
  await hit(page,'Close')
  await hit(page,'Edit')
  await hit(page,'Inspector')
  await hit(page,'Select Dominoes')
  await hit(page,'Delete')
  await hit(page,'Share')
  await expect(btn(page,'Take file')).toHaveCount(0)
  await hit(page,'Close')
  await watch(page)
  await diagnostics(page,'The bell stayed silent.')
  await hit(page,'Edit')
  await project(page,'Replay last success')
  await expect(page.getByText('Earlier take')).toBeVisible()
  await expect(page.locator('.shots img').first()).toBeVisible()
  await diagnostics(page,/Bell struck at/)
  await hit(page,'Edit')
  expect((await exportDesign(page)).parts).toHaveLength(3)
  await project(page,'Open library or file')
  await hit(page,'Open Corner recording')
  await hit(page,'Discard changes')
  await expect(page.locator('.shots img').first()).toBeVisible()
  expect({simulations,planners}).toEqual({simulations:3,planners:2})
  await diagnostics(page,/Bell struck at/)
  await hit(page,'Edit')
  await project(page,'Open library or file')
  const input=page.locator('input[type=file]')
  await input.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('bad')})
  await expect(page.getByRole('status')).toContainText('Invalid JSON')
  await hit(page,'Close')
  expect(await exportDesign(page)).toEqual(original.meta.machine)
  await project(page,'Open library or file')
  await input.setInputFiles({...file,mimeType:'application/octet-stream'})
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Play')
  await hit(page,'Pause')
  await hit(page,'Share')
  const replay=readTake((await download(page,'Take file')).buffer)
  expect({simulations,planners}).toEqual({simulations:3,planners:2})
  expect(replay.meta.hits).toEqual(original.meta.hits)
  for(const t of [0,.5,1.3,1.75,3,6]) expect(replay.pose(t).equals(original.pose(t))).toBe(true)
  expect(replay.poses.equals(original.poses)).toBe(true)
  await hit(page,'Close')
  await hit(page,'Edit')
  await project(page,'New tabletop')
  await project(page,'Open library or file')
  await input.setInputFiles({...design,mimeType:'application/json'})
  await expect(btn(page,'Project menu')).toHaveText(/Around the corner/)
  expect(await exportDesign(page)).toEqual(original.meta.machine)

  const other=await browser.newContext()
  try {
    const guest=await other.newPage()
    await start(guest,href)
    expect(await exportDesign(guest)).toEqual(original.meta.machine)
    await watch(guest)
    await diagnostics(guest,/Bell struck at/)
  } finally { await other.close() }
})

test('a reloaded draft survives canceled new and shared projects, invalid links and library changes',async({page})=>{
  await start(page)
  await hit(page,'Share')
  const field=page.getByLabel('Design link')
  await expect(field).toHaveValue(/#m=.+/)
  const url=await field.inputValue()
  await hit(page,'Close')
  await project(page,'New tabletop')
  await hit(page,'Add Support')
  const protectedDoc=await exportDesign(page)
  await page.reload()
  await ready(page)
  await project(page,'New room')
  await expect(btn(page,'Save & open')).toBeVisible()
  await hit(page,'Close')
  await page.goto(url)
  await expect(btn(page,'Save & open')).toBeVisible()
  await hit(page,'Close')
  expect(await exportDesign(page)).toEqual(protectedDoc)
  await page.goto(url.split('#')[0]+'#m=invalid-link')
  await expect(page.getByRole('status')).toContainText('invalid')
  expect(await exportDesign(page)).toEqual(protectedDoc)
  await page.goto(url)
  await hit(page,'Save & open')
  await expect(btn(page,'Project menu')).toContainText('Breakfast Bell')
  await project(page,'Open library or file')
  await hit(page,'Open Untitled machine')
  expect(await exportDesign(page)).toEqual(protectedDoc)
  await hit(page,'Add Marble')
  await page.keyboard.press('Space')
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Edit')
  expect((await exportDesign(page)).parts.length).toBe(2)
})

test('drag, measure, move and turn with handles, isolate, group, duplicate and undo',async({page})=>{
  await start(page)
  await project(page,'New tabletop')
  const canvas=page.getByLabel('3D workshop')
  const box=(await canvas.boundingBox())!
  const targetPosition={x:box.width*.5,y:box.height*.65}
  await btn(page,'Add Support').dragTo(canvas,{targetPosition})
  const placed=await exportDesign(page)
  expect(placed.parts).toHaveLength(1)
  expect(placed.parts[0].kind).toBe('support')
  await hit(page,'Inspector')
  await hit(page,'Focus Support')
  await hit(page,'Move')
  const dragHandle=async(name:string,x:number,y:number)=>{
    const handle=btn(page,name)
    await expect(handle).toBeVisible()
    // Let the focus animation settle before capturing this point.
    await handle.hover()
    const area=(await handle.boundingBox())!
    const l=area.x+area.width/2,t=area.y+area.height/2
    await page.mouse.move(l,t)
    await page.mouse.down()
    await page.mouse.move(l+x,t+y,{steps:10})
    await page.mouse.up()
  }
  await dragHandle('Move on X axis',55,0)
  const moved=(await exportDesign(page)).parts[0]
  expect(moved.pos[0]).toBeGreaterThan(placed.parts[0].pos[0])
  expect(moved.pos.slice(1)).toEqual(placed.parts[0].pos.slice(1))
  await hit(page,'Rotate')
  await dragHandle('Turn selection',60,0)
  expect(Number(await field(page,'Rotation (°)').inputValue())).toBeCloseTo(30)
  await hit(page,'Grid')
  await expect(page.locator('[data-grid]')).toHaveText(/mm|cm/)
  await hit(page,'Measure')
  const working=(await canvas.boundingBox())!
  await canvas.click({position:{x:working.width*.48,y:working.height*.5}})
  await canvas.click({position:{x:working.width*.52,y:working.height*.5}})
  await expect(page.locator('[data-distance]')).toHaveText(/[0-9] (mm|cm|m)/)
  await hit(page,'Select')
  await hit(page,'Duplicate')
  await btn(page,'Select Support').click({modifiers:['Shift']})
  await hit(page,'Group')
  // Keep the isolation control reachable even with a real mounting warning.
  await number(page,'Y (mm)',50)
  await hit(page,'Isolate')
  await expect(page.locator('.mounting')).toBeVisible()
  await expect(page.getByRole('button',{name:'Show all'}).first()).toBeVisible()
  await page.locator('.isolate').click()
  await hit(page,'Undo')
  await hit(page,'Duplicate')
  expect((await exportDesign(page)).parts).toHaveLength(4)
  await hit(page,'Undo')
  await hit(page,'Ungroup')
  const ungrouped=await exportDesign(page)
  expect(ungrouped.parts).toHaveLength(2)
  expect(ungrouped.parts.every(p=>!p.group)).toBe(true)
})

test('switchback, invalid span, seating, fractional steps and a grouped turn',async({page})=>{
  await start(page)
  await project(page,'New tabletop')
  await hit(page,'Add Ramp')
  await hit(page,'Add Marble')
  await hit(page,'Inspector')
  await hit(page,'Select Ramp')
  await page.getByRole('combobox',{name:'Path'}).selectOption('switchback')
  await number(page,'Half span (mm)',50)
  await expect(page.locator('.problem')).toContainText('more space')
  await hit(page,'Run')
  await expect(page.getByRole('status')).toContainText('before running')
  await hit(page,'Undo')
  await expect(page.locator('.problem')).toHaveCount(0)
  await number(page,'Drop (mm)',160)
  await hit(page,'Place marble on ramp')
  await expect(btn(page,'Select Marble')).toHaveAttribute('aria-pressed','true')
  const startDoc=await exportDesign(page)
  expect(startDoc.parts).toHaveLength(2)
  const [chute,marble]=startDoc.parts
  expect(chute.profile).toBe('switchback')
  expect(marble.pos[1]).toBeGreaterThan(.15)
  await field(page,'X (mm)').press('ArrowUp')
  await field(page,'X (mm)').press('Enter')
  const stepped=(await exportDesign(page)).parts[1]
  expect(stepped.pos[0]-marble.pos[0]).toBeCloseTo(.001,11)
  await hit(page,'Undo')
  await btn(page,'Select Ramp').click({modifiers:['Shift']})
  await hit(page,'Group')
  await number(page,'Rotation (°)',90)
  const [rotated,moved]=(await exportDesign(page)).parts
  expect(rotated.pos).toEqual(chute.pos)
  expect(moved.pos[0]-rotated.pos[0]).toBeCloseTo(marble.pos[2]-chute.pos[2],9)
  expect(moved.pos[2]-rotated.pos[2]).toBeCloseTo(chute.pos[0]-marble.pos[0],9)
  expect(moved.yaw).toBeCloseTo(Math.PI/2,8)
  await hit(page,'Undo')
  await hit(page,'Ungroup')
  await hit(page,'Search assembly')
  const find=page.getByLabel('Find in assembly')
  await find.fill('marb')
  await expect(btn(page,'Select Ramp')).toHaveCount(0)
  await find.press('Enter')
  await expect(btn(page,'Select Marble')).toHaveAttribute('aria-pressed','true')
  await hit(page,'Add Domino')
  await hit(page,'Add Bell')
  await watch(page)
  await diagnostics(page,/Bell struck at/)
})

test('example links protect local edits and canceling a film restores the player',async({page})=>{
  await start(page,'/#example=room')
  await expect(btn(page,'Project menu')).toContainText('Across the Room')
  await page.goto('/#example=table')
  await expect(btn(page,'Project menu')).toContainText('Breakfast Bell')
  await hit(page,'Add Support')
  await page.goto('/#example=room')
  await expect(btn(page,'Save & open')).toBeVisible()
  await hit(page,'Close')
  await expect(btn(page,'Project menu')).toContainText('Breakfast Bell')
  await hit(page,'Undo')
  await watch(page)
  await hit(page,'Jump to Dominoes')
  const scrub=page.getByLabel('Scrub')
  const at=await scrub.inputValue()
  const canvas=page.getByLabel('3D workshop')
  const size=await canvas.getAttribute('width')
  await hit(page,'Share')
  await hit(page,'Export film')
  await expect(page.locator('.busy')).toContainText('Rendering film',{timeout:30000})
  await hit(page,'Cancel')
  await expect(page.locator('.busy')).toHaveCount(0)
  await expect(scrub).toHaveValue(at)
  await expect(canvas).toHaveAttribute('width',size!)
  await hit(page,'Play')
  await hit(page,'Pause')
  await hit(page,'Edit')
  await ready(page)
})

test('a longer shelf chain transfers through its light striker and respects disabled snap',async({page})=>{
  await start(page)
  await project(page,'New tabletop')
  await hit(page,'Add Ramp')
  await hit(page,'Snap')
  await hit(page,'Add Marble')
  const loose=await exportDesign(page)
  expect(loose.parts[1].pos[1]).toBe(0)
  await hit(page,'Undo')
  await hit(page,'Snap')
  for (const name of ['Marble','Domino','Lever','Pendulum','Bell']) await hit(page,'Add '+name)
  const design=await exportDesign(page)
  expect(design.parts.map(p=>p.kind)).toEqual(['ramp','marble','domino','lever','pendulum','bell'])
  expect(design.parts[4]).toMatchObject({mass:.014,material:'maple'})
  await watch(page)
  await diagnostics(page,'Bell struck at 1.596 s.')
  await hit(page,'Jump to Bell')
  await page.getByLabel('Camera',{exact:true}).selectOption('Free')
  await hit(page,'Share')
  const saved=readTake((await download(page,'Take file')).buffer)
  expect(saved.meta.hits.find(h=>h.type==='bell')).toMatchObject({t:expect.any(Number)})
  await hit(page,'Close')
  await hit(page,'Edit')
  await hit(page,'Inspector')
  await hit(page,'Select Pendulum')
  // With the fitted gap to the turned shell a 36 g bob still reaches
  // the bell, later than the light maple bob. A 115 g bob falls short.
  await number(page,'Mass (g)',36)
  await watch(page)
  await diagnostics(page,'Bell struck at 1.625 s.')
  await hit(page,'Edit')
  await hit(page,'Undo')
  await expect(field(page,'Mass (g)')).toHaveValue('14')
  await number(page,'Mass (g)',115)
  await watch(page)
  await diagnostics(page,'The bell stayed silent.')
  await hit(page,'Edit')
  await hit(page,'Undo')
  expect(await exportDesign(page)).toEqual(design)
})

test('touch playback and camera controls at phone width',async({browser,baseURL})=>{
  const mobile=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},baseURL})
  try {
    const page=await mobile.newPage()
    await start(page)
    await btn(page,'Run').tap()
    await expect(page.locator('.shots img').first()).toBeVisible()
    await btn(page,'Pause').tap()
    await btn(page,'Jump to Dominoes').first().tap()
    await page.getByLabel('Playback speed').selectOption('0.5')
    await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
    await btn(page,'Mute').tap()
    await btn(page,'Play').tap()
    await btn(page,'Pause').tap()
    await btn(page,'Unmute').tap()
    await expect(page.getByLabel('Camera',{exact:true})).toHaveValue('Wide')
    await expect(page.getByLabel('Playback speed')).toHaveValue('0.5')
    await expect(page.getByRole('heading',{name:'Breakfast Bell'})).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await btn(page,'Back to workshop').tap()
    await ready(page)
    await btn(page,'Project menu').tap()
    await btn(page,'Across the Room').tap()
    await btn(page,'Run').tap()
    await expect(page.locator('.shots img').first()).toBeVisible()
    await btn(page,'Pause').tap()
    await btn(page,'Jump to Dominoes').tap()
    expect(Number(await page.getByLabel('Scrub').inputValue())).toBeGreaterThan(23)
    await btn(page,'Jump to Bell').tap()
    await btn(page,'Play').tap()
    await expect(btn(page,'Play')).toBeVisible()
    await diagnostics(page,'Bell struck at 25.000 s.')
    await btn(page,'Back to workshop').tap()
    await ready(page)
  } finally { await mobile.close() }
})

test('Share exports the same run with solver poses, the chosen edit and audio',async({page})=>{
  let runs=0
  page.on('worker',()=>runs++)
  await start(page)
  await watch(page)
  await hit(page,'Share')
  await expect(page.getByText(/240 Hz motion/)).toBeVisible()
  const file=await download(page,'Take file')
  const original=readTake(file.buffer)
  expect(original.meta.fps).toBe(60)
  const local=await download(page,'Export for local rendering')
  expect(local.name).toBe('Breakfast Bell.rgfilm')
  const {take,shots,choices,mix}=await readMovie(local.buffer)
  expect(take.keys).toEqual(original.meta.keys)
  expect(take.hits).toEqual(original.meta.hits)
  expect(take.fps).toBe(240)
  expect(shots.length).toBeGreaterThan(1)
  expect(choices).toEqual({camera:'Director',speed:1,scenery:true,muted:false})
  expect(mix?.length).toBe(44+4*48000*take.duration)
  expect(mix?.subarray(44).some(b=>b!==0)).toBeTruthy()
  await hit(page,'Share')
  const repeat=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(Buffer.from(repeat.mix!).equals(mix!)).toBe(true)
  await page.getByLabel('Playback speed').selectOption('0.25')
  await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
  await hit(page,'Mute')
  await hit(page,'Share')
  const wide=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(wide.choices).toEqual({...choices,camera:'Wide',speed:.25,muted:true})
  expect(wide.mix).toBeUndefined()
  expect(wide.shots).toHaveLength(1)
  await hit(page,'Edit')
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({...file,mimeType:'application/octet-stream'})
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Share')
  await expect(page.getByText(/Preview poses only/)).toBeVisible()
  const fallback=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(fallback.take.fps).toBe(60)
  expect(fallback.take.hits).toEqual(original.meta.hits)
  expect(runs).toBe(1)
})

test('Share carries the candle and party drum signals into both local formats',async({page})=>{
  await page.goto('/#example=wish')
  await expect(page.locator('.project-name')).toHaveText('Make a Wish')
  await expect(btn(page,'Watch')).toBeEnabled()
  await page.locator('.busy').waitFor({state:'hidden'})
  await watch(page)
  await hit(page,'Share')
  await expect(btn(page,'Export for local rendering')).toBeEnabled()
  await expect(btn(page,'Export film')).toBeEnabled()
  await expect(page.getByText(/RG Render cannot reproduce/)).toHaveCount(0)
  const doc:Machine=JSON.parse((await download(page,'Design file')).buffer.toString())
  const {take}=await readMovie((await download(page,'Take file')).buffer)
  expect(take.machine).toEqual(doc)
  const film=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(film.take.hits).toEqual(take.hits)
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toContain('candle')
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toContain('party')
  expect(film.mix).toBeDefined()
})

test('Share describes and preserves a water-only recording without pose warnings',async({page})=>{
  const design=machine('Water test',[
    part('tank','source',[0,.24,0],{tune:{rate:800,fill:80}}),
    part('tank','receiver',[.12,0,0],{tune:{rate:0,fill:0}}),
  ],2)
  await start(page)
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({
    name:'Water test.rg.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(design)),
  })
  await expect(page.locator('.project-name')).toHaveText(design.name)
  await watch(page,true)
  await hit(page,'Share')
  await expect(page.getByText(/15 Hz water/)).toBeVisible()
  await expect(page.getByText(/Hz motion|Preview poses only/)).toHaveCount(0)
  const file=await download(page,'Take file')
  const original=readTake(file.buffer)
  const film=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(film.warnings).toEqual([])
  expect(film.take.keys).toEqual([])
  expect(film.take.water?.levels).toHaveLength(2)
  expect(film.take.water).toEqual(original.meta.water)
  expect(film.take.hits).toEqual(original.meta.hits)
  expect(film.take.hits.some(h=>h.type==='signal')).toBe(true)
  await hit(page,'Edit')
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({...file,mimeType:'application/octet-stream'})
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Share')
  await expect(page.getByText(/15 Hz water/)).toBeVisible()
  await expect(page.getByText(/Hz motion|Preview poses only/)).toHaveCount(0)
  const reopened=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(reopened.take.water).toEqual(original.meta.water)
  expect(reopened.warnings).toEqual([])
})

test('Share keeps the two moving shafts and the slower water trace in step',async({page})=>{
  const {design,can,screw,sink}=uphill()
  await start(page)
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({
    name:design.name+'.rg.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(design)),
  })
  await expect(page.locator('.project-name')).toHaveText(design.name)
  await classicDirector(page)
  await hit(page,'Share')
  await expect(page.getByText(/240 Hz motion · 15 Hz water/)).toBeVisible()
  const file=await download(page,'Take file')
  const original=readTake(file.buffer)
  expect(original.meta.fps).toBe(60)
  const film=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(film.warnings).toEqual([])
  expect(film.take.fps).toBe(240)
  expect(film.take.keys).toEqual([can.id+':0',screw.id+':0'])
  expect(film.take.hits.map(h=>h.a)).toEqual([can.id,screw.id,sink.id])
  expect(film.take.hits).toEqual(original.meta.hits)
  expect(film.take.water).toEqual(original.meta.water)
  expect(film.shots.map(s=>s.label)).toEqual([can.name,screw.name,sink.name,screw.name,sink.name])
  expect(film.mix?.length).toBe(44+4*48000*design.duration)

  await hit(page,'Edit')
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({...file,mimeType:'application/octet-stream'})
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Share')
  await expect(page.getByText(/60 Hz motion · 15 Hz water/)).toBeVisible()
  await expect(page.getByText(/Preview poses only/)).toBeVisible()
  const reopened=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(reopened.take.fps).toBe(60)
  expect(reopened.take.hits).toEqual(film.take.hits)
  expect(reopened.take.water).toEqual(film.take.water)
})

async function shareRoundtrip(page:Page,design:Machine,circuit=false,water=false){
  const summary=(hz:number)=>[hz+' Hz motion',water?'15 Hz water':'',circuit?'Circuit events':''].filter(Boolean).join(' · ')
  await start(page)
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({
    name:design.name+'.rg.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(design)),
  })
  await expect(page.locator('.project-name')).toHaveText(design.name)
  await classicDirector(page)
  await hit(page,'Share')
  await expect(page.getByText(summary(240))).toBeVisible()
  const file=await download(page,'Take file')
  const original=readTake(file.buffer)
  expect(original.meta.fps).toBe(60)
  const film=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(film.warnings).toEqual([])
  expect(film.take.fps).toBe(240)
  expect(film.take.circuit).toEqual(original.meta.circuit)
  expect(film.take.water).toEqual(original.meta.water)
  expect(film.take.hits).toEqual(original.meta.hits)
  expect(film.mix?.length).toBe(44+4*48000*design.duration)

  await hit(page,'Edit')
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({...file,mimeType:'application/octet-stream'})
  await expect(page.locator('.shots img').first()).toBeVisible()
  await hit(page,'Share')
  await expect(page.getByText(summary(60))).toBeVisible()
  await expect(page.getByText(/Preview poses only/)).toBeVisible()
  const reopened=await readMovie((await download(page,'Export for local rendering')).buffer)
  expect(reopened.take.fps).toBe(60)
  expect(reopened.take.circuit).toEqual(film.take.circuit)
  expect(reopened.take.water).toEqual(film.take.water)
  expect(reopened.take.hits).toEqual(film.take.hits)
  expect(Buffer.from(reopened.take.samples.buffer).equals(original.poses)).toBe(true)
  return film
}

test('Share follows a marble from the mirrors to the pad and both lights',async({page})=>{
  const film=await shareRoundtrip(page,silverLining(),true)
  const {take}=film
  expect(take.keys).toEqual(['show:0','ball:0','plate:0'])
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['show','plate','bulb','mains','lens'])
  for(const id of ['lens','bulb']){
    expect(powerAt(take,id,1)).toBe(0)
    expect(powerAt(take,id,241/240)).toBeGreaterThan(.9)
  }
  expect(film.shots.map(s=>s.label)).toEqual([
    'Marble','Mirrored disco ball','Pressure pad','Steerable spotlight','Mirrored disco ball',
  ])
})

test('Share keeps the water, live circuits and final puff together in The Curtain Call',async({page})=>{
  const film=await shareRoundtrip(page,curtain(),true,true)
  const {take}=film
  expect(take.machine.parts).toHaveLength(62)
  expect(take.keys).toHaveLength(28)
  expect(take.circuit).toHaveLength(18)
  expect(take.water?.levels).toHaveLength(2)
  const cues=take.hits.filter(h=>h.type==='signal')
  expect(cues.filter(h=>h.a==='score')).toHaveLength(17)
  expect(cues.slice(-8).map(h=>h.a)).toEqual(['velvet','ribbon','duck','encore','ice','reed','pump','candle'])
  const end=cues.at(-1)!.t
  expect(powerAt(take,'spot',end)).toBeGreaterThan(0)
  expect(film.shots.at(-1)?.label).toBe('Birthday candle')
  expect(film.shots.at(-1)!.t).toBeLessThan(end)
})

test('Share preserves the clapper cue, seven flaps and message through a portable recording',async({page})=>{
  const film=await shareRoundtrip(page,opening(),true)
  expect(film.take.keys).toEqual(['slate:0','bar:0',...Array.from({length:7},(_,i)=>'banner:'+i)])
  expect(film.take.machine.parts.find(p=>p.id==='banner')?.message).toBe('ACTION!')
  expect(film.take.hits.map(h=>h.a)).toEqual(['thread','relay','mains','slate','banner'])
  expect(film.shots.map(s=>s.label)).toEqual(['Clapperboard','Split-flap sign'])
})

test('Share takes a duet from the moving curtains to the music box and back',async({page})=>{
  const film=await shareRoundtrip(page,duet(),true)
  expect(film.take.keys).toEqual(['velvet:0','velvet:1','show:0','score:0','score:1','puck:0','pip:0'])
  expect(film.shots.map(s=>s.label)).toEqual(['Theatre curtains','Revolving stage','The comb','Curtain call'])
  expect(film.take.hits.filter(h=>h.type==='signal'&&h.a==='score')).toHaveLength(17)
})

test('Share follows a travelling block on the bridge tip in both the dense film and portable take',async({page})=>{
  const {design,p,head,cargo}=raisedSpan('tackle')
  const film=await shareRoundtrip(page,design)
  expect(film.take.keys).toEqual([p.id+':0',cargo.id+':0'])
  expect(film.take.machine.parts.find(q=>q.id===head.id)?.ends).toEqual(head.ends)
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual([head.id])
  expect(film.shots.map(s=>s.label)).toEqual([head.name,p.name,'Rigging'])
})

test('Share follows a drawbridge, opening hatch and two bell strikes through a portable recording',async({page})=>{
  const film=await shareRoundtrip(page,crossingRun())
  expect(film.take.keys).toEqual(['span:0','hatch:0','ball:0'])
  expect(film.shots.map(s=>s.label)).toEqual(['Drawbridge','Marble','Trapdoor','Bell'])
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['span','hatch'])
  expect(film.take.hits.filter(h=>h.type==='bell').map(h=>h.a)).toEqual(['bell','echo'])
})

test('Share follows a loaded trolley, its pulley and the rising lift, then preserves the portable recording',async({page})=>{
  const design=nightMail()
  const film=await shareRoundtrip(page,design)
  const [car,parcel,lift,head]=design.parts
  expect(film.take.machine.parts.find(p=>p.id===head.id)?.ends).toEqual(head.ends)
  expect(film.take.keys).toEqual([car.id+':0',parcel.id+':0',lift.id+':0',lift.id+':1','post:0'])
  expect(film.shots.map(s=>s.label)).toEqual([car.name,head.name,lift.name,'Arrival'])
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual([car.id,head.id,lift.id])
  expect(film.take.hits.filter(h=>h.type==='impact')).toHaveLength(8)
})

test('Share keeps the pressure switch edges and discharge through a portable take',async({page})=>{
  const {design,pad,lamp,battery,weight}=nightlight()
  const film=await shareRoundtrip(page,design,true)
  expect(film.take.keys).toEqual([pad.id+':0',weight.id+':0'])
  expect(film.take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual([battery.id,lamp.id,pad.id])
  expect(film.shots.map(s=>s.label)).toEqual([weight.name,pad.name,lamp.name,battery.name,lamp.name])
})

test('Share preserves the magnetic closure until one tick after the coil turns off',async({page})=>{
  const {design,start,relay,winding,bulb}=holding()
  const film=await shareRoundtrip(page,design,true)
  expect(film.take.keys).toEqual([start.id+':0'])
  expect(film.shots.map(s=>s.label)).toEqual([start.name,relay.name,winding.name,bulb.name])
  for(const n of [46,47,58,722,723,724]){
    expect(powerAt(film.take,winding.id,n/240)>0).toBe(n>=47&&n<723)
    expect(powerAt(film.take,relay.id,n/240)>0).toBe(n>=47&&n<724)
  }
})

test('Share follows a spring-driven transfer and records the tone only while the pad feeds it',async({page})=>{
  const {design,pusher,pad,sound,motor}=transfer()
  const film=await shareRoundtrip(page,design,true)
  expect(film.take.keys).toEqual(['arm:0','log:0','plate:0','wheel:0'])
  expect(film.shots.map(s=>s.label)).toEqual([pusher.name,pad.name,sound.name,motor.name,'The circuit'])
  for(const n of [147,148,150,471,472,483])
    expect(powerAt(film.take,sound.id,n/240)>0).toBe(n>=148&&n<472)
  // Measure the actual PCM. Other sounds, including the motor and
  // several impacts, overlap the note.
  const pcm=Buffer.from(film.mix!)
  function amplitude(hz:number,start:number){
    let x=0,y=0
    for(let i=0;i<12000;i++){
      const phase=2*Math.PI*hz*i/48000
      const value=pcm.readInt16LE(44+4*(Math.round(start*48000)+i))
      x+=value*Math.cos(phase)
      y+=value*Math.sin(phase)
    }
    return Math.hypot(x,y)/12000
  }
  const pitch=sound.tune!.pitch
  const playing=amplitude(pitch,1.3)
  expect(playing).toBeGreaterThan(400)
  for(const comparison of [amplitude(pitch,.31),amplitude(pitch,2.1),amplitude(pitch+20,1.3)])
    expect(comparison).toBeLessThan(playing*.12)
})
