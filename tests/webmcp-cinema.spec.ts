import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readMovie } from '../src/documents/movie'
import { permitted } from '../src/site-tools/access'
import { start, project, click, inspect, useTools, watchReady } from './native-workshop'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

async function prepareAccess(page:Page) {
  await start(page,'wish')
  await project(page,'Site tools')
  await page.getByRole('checkbox',{name:'Allow machine authoring'}).check()
  await page.getByRole('checkbox',{name:/Prepare exports/}).check()
  await click(page,'Allow site tools')
  await expect.poll(async()=>(await page.webmcp.tools()).map(t=>t.name).sort()).toEqual(permitted('prepare').sort())
  return useTools(page)
}

test('WebMCP · check Director framing and confirm a clean RG Render export only after user review',async({page})=>{
  const call=await prepareAccess(page)
  const downloads:string[]=[]
  page.on('download',file=>downloads.push(file.suggestedFilename()))
  await click(page,'Run')
  await watchReady(page)
  const {takeId}=await inspect(page)
  const film=await call('inspect_film',{takeId,partIds:['candle','wheel'],timeSeconds:.916,camera:'Director',checkEncoder:true})
  expect(film.shots[0].fromSeconds).toBe(0)
  expect(film.shots.at(-1).toSeconds).toBe(4)
  expect(film.moments.length).toBeGreaterThan(1)
  expect(film.framing).toHaveLength(2)
  expect(film.export.rgRender.supported).toBe(true)
  expect(film.browserEncoder.available).toBe(true)
  expect(await call('prepare_export',{takeId,format:'video',speed:2,camera:'Wide'}))
    .toMatchObject({awaitingUserConfirmation:true,durationSeconds:2,downloadStarted:false})
  const dialog=page.getByRole('dialog',{name:'Review film export'})
  await expect(dialog).toContainText('1080p')
  expect(downloads).toEqual([])
  expect(await page.webmcp.callTool('rg_prepare_export',{takeId,format:'rgfilm'})).toHaveProperty('error','BUSY')
  await click(page,'Cancel')
  expect(downloads).toEqual([])

  await call('control_playback',{takeId,action:'seek',timeSeconds:.911,speed:.25})
  await call('present',{partIds:['pump','candle'],focus:true,isolate:true,annotation:'distance'})
  const result=await call('prepare_export',{takeId,format:'rgfilm',muted:true})
  expect(result).toMatchObject({awaitingUserConfirmation:true,downloadStarted:false,choices:{camera:'Director',speed:1}})
  await expect(dialog).toContainText('4 s at 1×')
  expect(downloads).toEqual([])
  const download=page.waitForEvent('download')
  await click(page,'Download RG film')
  const file=await download
  expect(downloads).toEqual(['Make a Wish.rgfilm'])
  const movie=await readMovie(await readFile(await file.path()))
  expect(movie.choices).toMatchObject({camera:'Director',muted:true,speed:1})
  expect(movie.shots.map(s=>s.t)).toEqual(film.shots.map((s:{fromSeconds:number})=>s.fromSeconds))
  expect(movie.take.machine.parts).toHaveLength(11)
  expect(movie.take.hits.some(h=>h.a==='candle'&&h.type==='signal')).toBe(true)
  await expect(page.locator('.busy')).toHaveCount(0)
  expect((await call('get_context')).presentation).toMatchObject({active:false,highlightedIds:[],isolatedIds:[]})
})

test('WebMCP · reject draft export, require approval and produce a browser video for a reviewed machine',async({page})=>{
  const call=await prepareAccess(page)
  const {revision}=await call('new_machine',{source:'example',example:'chime',durationSeconds:1.3})
  const run=await call('simulate',{revision})
  const args={takeId:run.takeId,format:'video',camera:'Wide',speed:2,muted:true}
  expect(await page.webmcp.callTool('rg_prepare_export',args)).toHaveProperty('error','DRAFT_ONLY')
  await call('propose_machine',{revision})
  await click(page,'Review changes')
  await click(page,'Accept machine')
  await call('control_playback',{takeId:run.takeId,action:'preview'})
  await watchReady(page)
  await call('prepare_export',args)
  const download=page.waitForEvent('download',{timeout:85000})
  await click(page,'Download video')
  const file=await download
  expect(file.suggestedFilename()).toMatch(/\.(mp4|webm)$/)
  const bytes=await readFile(await file.path())
  expect(bytes.byteLength).toBeGreaterThan(2000)
  expect(bytes.subarray(4,8).toString()==='ftyp'||bytes.readUInt32BE(0)===0x1a45dfa3).toBe(true)
  // Decode the offered file in a separate, blank browser tab.
  const player=await page.context().newPage()
  const mime=file.suggestedFilename().endsWith('.mp4')?'video/mp4':'video/webm'
  await player.setContent('<video muted preload="auto" src="data:'+mime+';base64,'+bytes.toString('base64')+'"></video>')
  const video=player.locator('video')
  await expect(video).toHaveJSProperty('videoWidth',1920)
  await expect(video).toHaveJSProperty('videoHeight',1080)
  expect(await video.evaluate((v:HTMLVideoElement)=>v.duration)).toBeCloseTo(.65,2)
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.readyState)).toBeGreaterThanOrEqual(2)
  await player.close()
  console.info('Confirmed video',file.suggestedFilename(),bytes.byteLength)
})
