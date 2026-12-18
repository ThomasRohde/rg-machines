import { test,expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readMovie } from '../src/documents/movie'
import { start,project,click,inspect,useTools,watchReady } from './native-workshop'
import { permitted } from '../src/site-tools/access'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

test('Director WebMCP • temporary version, transactional edits, pictures, review, undo and confirmed v2 film',async({page})=>{
  test.setTimeout(180000)
  await start(page,'table')
  await project(page,'Site tools')
  await page.getByRole('checkbox',{name:'Allow machine authoring'}).check()
  await page.getByRole('checkbox',{name:/Prepare exports/}).check()
  await click(page,'Allow site tools')
  await expect.poll(async()=>(await page.webmcp.tools()).map(t=>t.name).sort()).toEqual(permitted('prepare').sort())
  const call=useTools(page)
  const downloads:string[]=[]
  page.on('download',d=>downloads.push(d.suggestedFilename()))
  await click(page,'Direct')
  await expect(page.getByRole('region',{name:'Director Studio'})).toBeVisible({timeout:45000})
  const {takeId}=await inspect(page)
  const original=await call('inspect_direction',{takeId,section:'actions'})
  expect(original.actions.items.some((a:{label:string})=>a.label==='Bell')).toBe(true)
  const copy=await call('create_direction',{takeId,name:'Agent close-up',duplicate:original.direction.directionId})
  expect(copy.temporary).toBe(true)
  const edit={takeId,revision:copy.revision}
  const bad=await page.webmcp.callTool('rg_edit_direction',{...edit,edits:[
    {op:'rename',name:'Abort me'},{op:'speed',range:{start:0,end:160},speed:.5,ramp:.1}]})
  expect(bad).toHaveProperty('error')
  const untouched=await call('inspect_direction',{takeId})
  expect(untouched.revision).toBe(copy.revision)
  expect(untouched.direction.name).toBe('Agent close-up')
  const range={start:.2,end:1}
  const variants=await call('review_direction',{takeId,range,mode:'alternatives'})
  expect(variants.frames).toHaveLength(9)
  const updated=await page.webmcp.callTool('rg_edit_direction',{...edit,edits:[
    {op:'key',at:.8,key:'invalid'}]})
  expect(updated).toHaveProperty('error','INVALID_INPUT')
  const changed=await call('edit_direction',{...edit,edits:[
    {op:'key',at:.8,fovDegrees:34,focusMm:260},
    {op:'speed',range,speed:.6,ramp:.1},
    {op:'sound',sound:'Physical'},
    {op:'lock',range,locked:true}]})
  expect(changed.duration).toBeGreaterThan(copy.duration)
  expect((await page.webmcp.callTool('rg_edit_direction',{...edit,edits:[{op:'split',at:2}]}))).toHaveProperty('error')
  const proof=await call('review_direction',{takeId,mode:'transition',at:.9,includeMedia:true})
  expect(proof.frames).toHaveLength(8)
  expect(proof.frames[0].image).toMatch(/^data:image/)
  await expect(page.locator('.proof-grid img')).toHaveCount(8)
  expect((await call('review_direction',{takeId,mode:'audit'})).findings).toBeInstanceOf(Array)
  await call('review_direction',{takeId,mode:'clip',range})
  await expect.poll(()=>page.locator('.proof video').evaluate((v:HTMLVideoElement)=>v.readyState)).toBeGreaterThan(1)
  await call('review_direction',{takeId,mode:'close'})
  const delivery={takeId,directionId:copy.directionId,format:'rgfilm'}
  expect(await page.webmcp.callTool('rg_prepare_export',delivery)).toHaveProperty('error','UNACCEPTED_DIRECTION')
  await call('propose_direction',{takeId,revision:changed.revision,note:'Review the slower approach.'})
  await expect(page.getByText('Review the slower approach.')).toBeVisible()
  expect(downloads).toEqual([])
  await click(page,'Accept direction')
  const approved=await call('inspect_direction',{takeId})
  expect(approved.direction.directionId).toBe(copy.directionId)
  expect(approved.versions).toHaveLength(2)
  await page.keyboard.press('Control+z')
  expect((await call('inspect_direction',{takeId})).direction.directionId).toBe(original.direction.directionId)
  await page.keyboard.press('Control+Shift+z')
  expect((await call('inspect_direction',{takeId})).direction.directionId).toBe(copy.directionId)
  const ticket=await call('prepare_export',delivery)
  expect(ticket.durationSeconds).toBeCloseTo(changed.duration,6)
  expect(downloads).toEqual([])
  const download=page.waitForEvent('download')
  await click(page,'Download RG film')
  const film=await readMovie(await readFile(await (await download).path()))
  expect(film.timing?.duration).toBeCloseTo(changed.duration,6)
  expect(film.timing?.sound).toBe('Physical')
  await expect(page.locator('.busy')).toHaveCount(0)
  await click(page,'Watch')
  await watchReady(page)
  await call('create_direction',{takeId,name:'Discard by revocation',style:'Cinematic'})
  await click(page,'Stop site tools')
  await expect.poll(async()=>await page.webmcp.tools()).toEqual([])
})
