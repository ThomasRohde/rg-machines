import { expect, test, type Page } from '@playwright/test'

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
    .toEqual(['rg_inspect_machine','rg_read_take','rg_show_event'])
}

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
  expect(tools.filter(t=>t.annotations?.readOnly).map(t=>t.name).sort()).toEqual(['rg_inspect_machine','rg_read_take'])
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
  expect(original.outcomes).toContainEqual(expect.objectContaining({partId:'candle',timeSeconds:expect.closeTo(.925,3)}))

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
    expect.objectContaining({partId:'wheel',timeSeconds:expect.closeTo(.933,3)}),
    expect.objectContaining({partId:'party',timeSeconds:expect.closeTo(.971,3)}),
  ]))
  const puff=result.events.find((event:{type:string;a:string})=>event.type==='signal' && event.a==='pump')
  expect(puff.timeSeconds).toBeCloseTo(.921,3)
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
