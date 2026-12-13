import { test, expect, type Page, type Browser } from '@playwright/test'
import { readFile,writeFile,mkdir } from 'node:fs/promises'
import { inventoryForRelease } from './release-inventory'
import { scenes } from '../src/collection'
import { catalog } from '../src/catalog/inventory'
import type { Machine } from '../src/model'

const n=Number(process.env.RG_BATCH??scenes.length)
const scene=scenes[n-1]
const released=inventoryForRelease(n)
const btn=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const field=(page:Page,label:string)=>page.getByLabel(label,{exact:true})
const click=async (page:Page,name:string)=>btn(page,name).click()
const ready=async (page:Page)=>{
  await expect(btn(page,'Run')).toBeEnabled({timeout:45000})
  await expect(page.locator('.busy')).toHaveCount(0)
}
const go=async(page:Page,url:string)=>{
  page.on('pageerror',err=>{throw err})
  await page.goto(url)
  await ready(page)
}
async function project(page:Page,name:string) {
  await click(page,'Project menu')
  await page.getByRole('dialog').getByRole('button',{name,exact:true}).click()
}
async function number(page:Page,label:string,value:number) {
  const box=field(page,label)
  await box.fill(String(value))
  await box.press('Enter')
}
async function download(page:Page,name:string) {
  const event=page.waitForEvent('download')
  await click(page,name)
  return readFile(await (await event).path())
}
async function save(page:Page,includeTake=false) {
  await click(page,'Share')
  await expect(field(page,'Design link')).toHaveValue(/#m=/)
  const link=await field(page,'Design link').inputValue()
  const json=await download(page,'Design file')
  const take=includeTake?await download(page,'Take file'):undefined
  await click(page,'Close')
  const machine=JSON.parse(json.toString()) as Machine
  return {link,json,take,machine}
}

async function fromFile(browser:Browser,base:string,file:Buffer,recording=false) {
  const page=await browser.newPage()
  let workers=0
  page.on('worker',()=>workers++)
  await go(page,base)
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({
    name:recording?'test.rgtake':'test.rg.json',mimeType:'application/octet-stream',buffer:file})
  if(recording) {
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
    await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
    await field(page,'Scrub').press('Home')
    await field(page,'Scrub').press('End')
    await field(page,'Scrub').press('Home')
    await page.getByLabel('Camera',{exact:true}).selectOption('Director')
    await click(page,'Next frame')
    await click(page,'Edit')
  }
  await ready(page)
  const saved=await save(page)
  expect(workers).toBe(0)
  await page.close()
  return saved.machine
}

const snap=async (page:Page,label:string)=>{
  if(!process.env.RG_OUT)return
  const root=process.env.RG_OUT
  await mkdir(root,{recursive:true})
  await page.mouse.move(2,2)
  await page.waitForTimeout(180)
  await page.screenshot({path:root+'/'+label+'.png'})
}

test('collection · all ten objects through the public editor and isolated file and link readers',async({page,browser,baseURL},info)=>{
  test.setTimeout(300_000)
  await go(page,baseURL!)
  await project(page,'New room')
  const names:string[]=[]
  for(const [i,f] of released.entries()) {
    await test.step(f.name,async()=>{
      await click(page,'Browse parts')
      await field(page,'Find a part').fill(f.name)
      const pick=btn(page,'Choose '+f.name)
      await expect(pick).toBeVisible()
      await expect(pick.locator('img')).toHaveJSProperty('naturalWidth',432)
      await pick.click()
      const v=f.variants.at(-1)!,finish=f.finishes.at(-1)!
      if(f.variants.length>1)await click(page,v.label)
      if(f.finishes.length>1)await click(page,'Finish '+finish)
      await click(page,'Preview placement')
      await expect(page.locator('[data-trial]')).toBeVisible()
      await click(page,'Cancel placement')
      await expect(btn(page,'Preview placement')).toBeFocused()
      await click(page,'Preview placement')
      const place=btn(page,'Place '+f.name.toLowerCase())
      await expect(place).toBeEnabled()
      await place.click()
      await click(page,'Inspector')
      const selected=field(page,'Part name')
      await expect(selected).toBeVisible()
      await number(page,'Rotation (°)',15)
      await number(page,'X (mm)',-2900+1450*(i%5))
      await number(page,'Z (mm)',i<5?-1180:1180)
      const name='Specimen '+(i+1)
      await selected.fill(name)
      await selected.press('Enter')
      names.push(name)
      const rows=page.locator('.assembly .joint')
      await expect(rows).toHaveCount(i+1)
      await click(page,'Duplicate')
      await expect(rows).toHaveCount(i+2)
      await click(page,'Delete')
      await expect(rows).toHaveCount(i+1)
      await click(page,'Undo')
      await expect(rows).toHaveCount(i+2)
      await click(page,'Redo')
      await expect(rows).toHaveCount(i+1)
      await click(page,'Close inspector')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Home')
    })
  }
  const export1=await save(page)
  expect(export1.machine.parts.map(p=>p.name)).toEqual(names)
  for(const [i,p] of export1.machine.parts.entries()){
    const f=released[i],v=f.variants.at(-1)!
    const sample=catalog.sample(catalog.choose(f.id,v.id,f.finishes.at(-1)))
    expect(p).toMatchObject({kind:f.kind,length:sample.length,material:sample.material})
    expect(p.yaw).toBeCloseTo(Math.PI/12,4)
  }
  const link=await browser.newPage()
  await go(link,export1.link)
  expect((await save(link)).machine).toEqual(export1.machine)
  await link.close()
  expect(await fromFile(browser,baseURL!,export1.json)).toEqual(export1.machine)
  if(process.env.RG_OUT)await writeFile(process.env.RG_OUT+'/'+info.project.name+'-specimens.rg.json',export1.json)
})

test('collection · open the selected machine, borrow the kit and replay a take without starting a solver',async({page,browser,baseURL},info)=>{
  test.setTimeout(185_000)
  await go(page,baseURL!)
  await project(page,'Machine collection')
  if(scenes.length>1) await page.locator('.collection-body nav button').filter({hasText:scene.name}).click()
  await expect(page.locator('.collection-body img')).toHaveJSProperty('naturalWidth',864)
  await expect(page.locator('.collection-body a')).toHaveAttribute('href','#example='+scene.slug)
  await snap(page,info.project.name+'-collection')
  await click(page,'Parts kit')
  await expect(page.locator('.kit-tiles')).toBeVisible()
  await click(page,'Fill tray')
  await click(page,'Use tray')
  await expect(page.locator('.part-thumb').first()).toBeVisible()
  await project(page,'Machine collection')
  await click(page,'Open machine')
  await expect(page.locator('.project-name')).toHaveText(scene.name)
  const edit=await save(page)
  expect(edit.machine).toEqual(scene.build())
  await click(page,'Run')
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
  await expect(page.locator('.busy')).toHaveCount(0)
  const take=await save(page,true)
  expect(take.machine).toEqual(edit.machine)
  expect(await fromFile(browser,baseURL!,take.take!,true)).toEqual(edit.machine)
})

test('elastic · edit local anchors, cancel the preview, slacken the loop and undo',async({page,baseURL},info)=>{
  test.setTimeout(110_000)
  await go(page,baseURL!+'#example=wish')
  await expect(page.locator('.project-name')).toHaveText('Make a Wish')
  await click(page,'Inspector')
  await click(page,'Select Rubber band')
  const a=field(page,'Part A'),b=field(page,'Part B')
  await expect(a).toHaveValue('cup')
  await expect(b).toHaveValue('pump')
  await expect(b.locator('option[value=cup]')).toBeDisabled()
  await a.selectOption('wheel')
  await field(page,'Anchor A').selectOption({label:'Right'})
  await expect(page.locator('.link-span')).toContainText('Stretched')
  await snap(page,info.project.name+'-attachments')
  await field(page,'Anchor A').press('Escape')
  await expect(a).toHaveValue('cup')
  await b.selectOption('')
  await expect(page.locator('.link-span')).toContainText('Loose')
  await click(page,'Cancel')
  await expect(b).toHaveValue('pump')
  await number(page,'Rest length (mm)',260)
  await expect(page.locator('.link-span')).toContainText('Slack')
  await click(page,'Close inspector')
  await click(page,'Watch')
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
  await click(page,'Run diagnostics')
  await expect(page.locator('.outcome')).toContainText('Cup tipped')
  await expect(page.locator('.outcome')).not.toContainText('Confetti')
  await click(page,'Close')
  await click(page,'Edit')
  await click(page,'Undo')
  await click(page,'Watch')
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
  await click(page,'Run diagnostics')
  await expect(page.locator('.outcome')).toContainText('Confetti')
})

test('rigging · preview the routed span, take up slack, unload the basket and restore the twang',async({page,baseURL},info)=>{
  test.setTimeout(110_000)
  await go(page,baseURL!+'#example=wire')
  await expect(page.locator('.project-name')).toHaveText('High Wire')
  await click(page,'Inspector')
  await click(page,'Select Pulley')
  await expect(field(page,'Part A')).toHaveValue('gate')
  await expect(field(page,'Part B')).toHaveValue('basket')
  await expect(field(page,'Anchor B').locator('option:checked')).toHaveText('Handle')
  await expect(page.locator('.link-span')).toContainText('Slack 44 mm')
  await click(page,'Take up slack')
  await expect(page.locator('.link-span')).toContainText('Taut')
  await snap(page,info.project.name+'-pulley')
  await click(page,'Apply ends')
  await expect(page.locator('.link-span')).toContainText('Taut')
  await click(page,'Undo')
  await expect(page.locator('.link-span')).toContainText('Slack 44 mm')
  await field(page,'Part A').selectOption('load')
  await field(page,'Anchor A').press('Escape')
  await expect(field(page,'Part A')).toHaveValue('gate')
  await click(page,'Select Basket load')
  await number(page,'Mass (g)',10)
  await click(page,'Close inspector')
  for(const lifted of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
    await click(page,'Run diagnostics')
    if(lifted)await expect(page.locator('.outcome')).toContainText('Twang')
    else await expect(page.locator('.outcome')).not.toContainText('Twang')
    await click(page,'Close')
    await click(page,'Edit')
    if(!lifted)await click(page,'Undo')
  }
})

test('kitchen · take the energy out of the toaster and restore the catch',async({page,baseURL},info)=>{
  test.setTimeout(110_000)
  await go(page,baseURL!+'#example=breakfast')
  await expect(page.locator('.project-name')).toHaveText('Breakfast Is Served')
  await click(page,'Inspector')
  await click(page,'Select Pop-up toaster')
  await number(page,'Spring (N/m)',20)
  await snap(page,info.project.name+'-toaster')
  await click(page,'Close inspector')
  for(const caught of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
    await click(page,'Run diagnostics')
    await expect(page.locator('.outcome')).toContainText('Ladle swung')
    if(caught)await expect(page.locator('.outcome')).toContainText('Caught in mug')
    else await expect(page.locator('.outcome')).not.toContainText('Caught in mug')
    await click(page,'Close')
    await click(page,'Edit')
    if(!caught)await click(page,'Undo')
  }
})

test('clockwork · preview a shaft, reject feedback and restore drive to the magazine',async({page,baseURL},info)=>{
  test.setTimeout(135_000)
  await go(page,baseURL!+'#example=clock')
  await expect(page.locator('.project-name')).toHaveText('The Clockmaker')
  await click(page,'Inspector')
  await click(page,'Select Spur gear')
  const shaft=field(page,'Drive from')
  await expect(shaft).toHaveValue('wheel')
  await expect(page.locator('.link-span')).toContainText('18 ∶ 24')
  await shaft.selectOption('index')
  await expect(page.locator('.link-span')).toContainText('own input')
  await expect(page.getByRole('button',{name:'Apply shaft'})).toBeDisabled()
  await shaft.press('Escape')
  await expect(shaft).toHaveValue('wheel')
  await snap(page,info.project.name+'-shaft')
  await shaft.selectOption('')
  await click(page,'Apply shaft')
  await expect(shaft).toHaveValue('')
  await click(page,'Close inspector')
  for(const on of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48000})
    await click(page,'Run diagnostics')
    if(on)await expect(page.locator('.outcome')).toContainText('Star indexed')
    else await expect(page.locator('.outcome')).not.toContainText('Star indexed')
    await click(page,'Close')
    await click(page,'Edit')
    if(!on)await click(page,'Undo')
  }
})

test('wind · closing the shutter silences the reed and keeps the parcel on its hook',async({page,baseURL},info)=>{
  test.setTimeout(115_000)
  await go(page,baseURL!+'#example=wind')
  await expect(page.locator('.project-name')).toHaveText('A Gust of Wind')
  await click(page,'Inspector')
  await click(page,'Select Louvred shutter')
  await number(page,'Open to (°)',0)
  await snap(page,info.project.name+'-shutter')
  await click(page,'Close inspector')
  for(const on of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48000})
    await click(page,'Run diagnostics')
    if(on){
      await expect(page.locator('.outcome')).toContainText('Canopy filled')
      await expect(page.locator('.outcome')).toContainText('Chime struck')
    }else{
      await expect(page.locator('.outcome')).toContainText('Fan turning')
      await expect(page.locator('.outcome')).not.toContainText('Whistle')
      await expect(page.locator('.outcome')).not.toContainText('Chime struck')
    }
    await click(page,'Close')
    await click(page,'Edit')
    if(!on)await click(page,'Undo')
  }
})

test('power · connect terminals, open the circuit, undo and inspect the recorded charge',async({page,baseURL},info)=>{
  test.setTimeout(155_000)
  await go(page,baseURL!+'#example=power')
  await expect(page.locator('.project-name')).toHaveText('The Invisible Hand')
  await click(page,'Inspector')
  await btn(page,'Select Flexible lead').first().click()
  const a=field(page,'Part A'),b=field(page,'Part B')
  await expect(a).toHaveValue('pack')
  await expect(b).toHaveValue('relay')
  await expect(b.locator('option[value=starter]')).toHaveCount(0)
  await expect(field(page,'Anchor B').locator('option')).toHaveCount(2)
  await field(page,'Anchor B').selectOption({label:'B (−)'})
  await field(page,'Anchor B').press('Escape')
  await expect(field(page,'Anchor B')).toHaveValue('0')
  await b.selectOption('buzz')
  await expect(page.locator('.link-span')).toContainText('Open lead')
  await click(page,'Fit with slack')
  await expect(page.locator('.link-span')).toContainText('Connected')
  await click(page,'Cancel')
  await expect(b).toHaveValue('relay')
  await b.selectOption('')
  await snap(page,info.project.name+'-wire')
  await click(page,'Apply ends')
  await click(page,'Close inspector')
  for(const on of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48_000})
    await field(page,'Scrub').press('End')
    await click(page,'Run diagnostics')
    const meter=page.getByLabel('Circuit meter')
    await expect(meter).toBeVisible()
    await expect(meter).toContainText(on?'0.00 J':'6.10 J')
    if(on){
      await expect(page.locator('.outcome')).toContainText('Buzzer sounding')
      await snap(page,info.project.name+'-meter')
      await field(page,'Meter module').selectOption('buzz')
      await expect(meter).toContainText('Idle')
      const at=field(page,'Circuit time')
      await at.fill('225')
      await expect(meter).toContainText('Live')
      await expect(meter).toContainText('100 mA')
      await field(page,'Meter module').selectOption('winch')
      await at.fill('528')
      await expect(meter).toContainText('-27 mA')
      await snap(page,info.project.name+'-braking')
      await at.press('Home')
      await expect(meter).toContainText('Idle')
    }else await expect(page.locator('.outcome')).not.toContainText('Buzzer sounding')
    await click(page,'Close')
    await click(page,'Edit')
    if(!on)await click(page,'Undo')
  }
})

test('toys · the winding key governs a six-tile cascade',async({page,baseURL},info)=>{
  test.setTimeout(155_000)
  await go(page,baseURL!+'#example=toy')
  await expect(page.locator('.project-name')).toHaveText('Midnight in the Toy Shop')
  await click(page,'Inspector')
  await click(page,'Select Toy locomotive')
  await number(page,'Prewind (turns)',3)
  await click(page,'Close inspector')
  for(const on of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48_000})
    await click(page,'Run diagnostics')
    const result=page.locator('.outcome')
    if(on){
      await expect(result).toContainText('Jack released')
      await expect(result).toContainText('6 tiles flipped')
      await snap(page,info.project.name+'-toys')
    }else{
      await expect(page.getByText('Train rolling',{exact:false}).first()).toBeVisible()
      await expect(result).not.toContainText('Jack released')
      await expect(result).not.toContainText('6 tiles flipped')
    }
    await click(page,'Close')
    await click(page,'Edit')
    if(!on)await click(page,'Undo')
  }
})

test('water · run and reopen a transfer with no moving rigid bodies',async({page,browser,baseURL})=>{
  test.setTimeout(155_000)
  const doc=scenes.find(s=>s.slug==='water')!.build()
  doc.parts=doc.parts.filter(p=>p.kind==='stopcock'||p.kind==='tank' && p.tune!.fill>0)
  doc.name='Tap test'
  await go(page,baseURL!)
  await project(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles({
    name:'tap.rg.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await expect(page.locator('.project-name')).toHaveText(doc.name)
  await ready(page)
  await click(page,'Watch')
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45_000})
  await click(page,'Run diagnostics')
  const report=page.getByLabel('Water balance')
  await expect(report).toBeVisible()
  await expect(report.locator('dl div').filter({hasText:'Spilled'}).locator('dd')).toHaveText('1416')
  await click(page,'Close')
  const saved=await save(page,true)
  const fresh=await fromFile(browser,baseURL!,saved.take!,true)
  expect(fresh).toEqual(saved.machine)
})

test('music · hear each instrument and interrupt the melody by trimming the track',async({page,baseURL},info)=>{
  test.setTimeout(128_000)
  await go(page,baseURL!+'#example=music')
  await expect(page.locator('.project-name')).toHaveText('The Kitchen Orchestra')
  await click(page,'Browse parts')
  for(const f of inventoryForRelease(8)){
    await field(page,'Find a part').fill(f.name)
    await click(page,'Choose '+f.name)
    await click(page,'Hear '+f.name)
  }
  await page.keyboard.press('Escape')
  await click(page,'Inspector')
  await click(page,'Select Melody ramp')
  await number(page,'Length (mm)',352)
  await snap(page,info.project.name+'-melody')
  await click(page,'Close inspector')
  for(const restored of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48000})
    await click(page,'Run diagnostics')
    await expect(page.locator('.impact-list')).toContainText('Snare tapped')
    if(restored)await expect(page.locator('.outcome')).toContainText('Comb plucked · 262, 330, 393, 524 Hz')
    else await expect(page.locator('.impact-list')).not.toContainText('Comb plucked')
    await click(page,'Close')
    await click(page,'Edit')
    if(!restored)await click(page,'Undo')
  }
})

test('water · closing a real valve spills the supply and leaves the cork dry',async({page,baseURL},info)=>{
  test.setTimeout(128_000)
  await go(page,baseURL!+'#example=water')
  await expect(page.locator('.project-name')).toHaveText('One Last Drop')
  await click(page,'Inspector')
  await click(page,'Select Stopcock')
  await expect(page.locator('[data-water-path]')).toContainText('drop to Water wheel')
  await number(page,'Opening (%)',0)
  await click(page,'Close inspector')
  for(const on of [false,true]){
    await click(page,'Watch')
    await expect(page.locator('.shots img').first()).toBeVisible({timeout:48000})
    await click(page,'Run diagnostics')
    const report=page.getByLabel('Water balance')
    await expect(report).toBeVisible()
    const amount=(title:string)=>report.locator('dl div').filter({hasText:title}).locator('dd')
    await expect(amount('Start')).toHaveText('1416')
    if(on){
      await expect(amount('Spilled')).toHaveText('0')
      await expect(page.locator('.outcome')).toContainText('Cork afloat')
      await expect(page.locator('.outcome')).toContainText('Chime struck')
      await snap(page,info.project.name+'-water')
    }else{
      await expect(amount('Spilled')).toHaveText('1286')
      await expect(page.locator('.outcome')).not.toContainText('Wheel turning')
      await expect(page.locator('.outcome')).not.toContainText('Chime struck')
    }
    await click(page,'Close')
    await click(page,'Edit')
    if(!on)await click(page,'Undo')
  }
})
