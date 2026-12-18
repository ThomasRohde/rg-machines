import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { button, click, start } from './native-workshop'
import { readProject } from '../src/direction/project'
import { readMovie } from '../src/documents/movie'
import { speedAt, takeAt } from '../src/direction/time'

const input=(p:Page,name:string)=>p.getByLabel(name,{exact:true})
const field=(p:Page,name:string)=>p.getByRole('spinbutton',{name,exact:true})
const studio=(p:Page)=>p.getByRole('region',{name:'Director Studio'})

async function enter(page:Page){
  await start(page,'table')
  await click(page,'Direct')
  await expect(studio(page)).toBeVisible({timeout:45000})
  await expect(page.locator('.busy')).toHaveCount(0)
  await expect(button(page,'Manage directions')).toHaveText('One Take')
}

async function seek(page:Page,seconds:number){
  const clock=input(page,'Film time')
  await clock.fill(String(seconds))
  await clock.press('Enter')
  await expect(page.getByRole('slider',{name:'Film position'})).toHaveAttribute('aria-valuenow',String(seconds))
}

async function change(page:Page,label:string,n:number){
  const number=field(page,label)
  await number.fill(String(n))
  await number.press('Enter')
}

async function download(page:Page,name:string){
  const next=page.waitForEvent('download')
  await click(page,name)
  const file=await next
  const buffer=await readFile(await file.path())
  return {buffer,name:file.suggestedFilename(),mimeType:'application/octet-stream'}
}

test('Studio · direct the camera, move its 3D handles and compare shot options',async({page})=>{
  await enter(page)
  await click(page,'Next frame')
  await expect(input(page,'Film time')).toHaveValue('00:00.017')
  await click(page,'Previous frame')
  await expect(input(page,'Film time')).toHaveValue('00:00.000')
  await click(page,'Camera')
  await click(page,'3D overview')
  await expect(page.getByText('Drag the camera or target to set a key')).toBeVisible()
  const image=(await page.locator('#studio-screen').boundingBox())!
  const actual=(await input(page,'3D workshop').boundingBox())!
  expect(Math.abs(actual.x-image.x)+Math.abs(actual.y-image.y)).toBeLessThan(2)
  expect(actual.width/actual.height).toBeCloseTo(16/9,2)
  const camera=button(page,'Move camera')
  const box=(await camera.boundingBox())!
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width/2,box.y-4,{steps:4})
  await page.mouse.up()
  await expect(button(page,'Remove key')).toBeEnabled()
  await click(page,'Undo edit')
  await expect(button(page,'Remove key')).toBeDisabled()
  await click(page,'Redo edit')
  await expect(button(page,'Remove key')).toBeEnabled()
  await button(page,'Move target').press('ArrowUp')
  await expect(button(page,'Target key at 0')).toBeVisible()
  await click(page,'3D overview')
  await seek(page,.4)
  await click(page,'Free camera')
  await click(page,'Capture')
  await expect(button(page,'Remove key')).toBeEnabled()
  await click(page,'Remove key')
  await expect(button(page,'Remove key')).toBeDisabled()
  // Non-frame times sample the compiled path between poses. Successive axis
  // edits must retain the exact values typed into the editable direction.
  await seek(page,.4137)
  const eye=page.getByRole('group',{name:'Eye position'})
  for(const [name,value] of [['X','140.5'],['Y','310.8'],['Z','503.2']]){
    const axis=eye.getByRole('spinbutton',{name})
    await axis.fill(value)
    await axis.press('Enter')
  }
  await expect(eye.getByRole('spinbutton',{name:'X'})).toHaveValue('140.5')
  const exact=await download(page,'Save directions')
  const {project}=await readProject(new Blob([new Uint8Array(exact.buffer)]))
  const key=project.directions[0].setups[0].keys.find(k=>Math.abs(k.at-.4137)<1e-7)!
  expect(key.eye).toEqual([140.5/1000,310.8/1000,503.2/1000])
  await click(page,'Remove key')
  await seek(page,.4)
  await change(page,'Field of view (°)',37)
  await change(page,'Focus (mm)',238)
  await page.getByRole('combobox',{name:'Easing',exact:true}).selectOption('out')
  await click(page,'Shot')
  await click(page,'Split here')
  await expect(page.getByText(/Shot 2 of 2/)).toBeVisible()
  await change(page,'Cut at (s)',.35)
  await click(page,'Try other angles')
  await page.getByRole('button',{name:/^Orbit/}).click()
  await expect(button(page,'Export')).toBeDisabled()
  await click(page,'Use this angle')
  await expect(page.getByRole('heading',{name:'Orbit'})).toBeVisible()
  await click(page,'Join left')
  await expect(page.getByText(/Shot 1 of 1/)).toBeVisible()
  await click(page,'Check movie')
  await expect(page.getByRole('heading',{name:'Film check'})).toBeVisible()
  await expect(page.locator('.busy')).toHaveCount(0)
  await click(page,'Close film check')
  await click(page,'Watch')
  await expect(page.getByRole('region',{name:'Watch'})).toBeVisible()
})

test('Studio · select, retime, replay, lock and reopen the same recorded performance',async({page})=>{
  await enter(page)
  await click(page,'Duplicate direction')
  await click(page,'Manage directions')
  await click(page,'Rename')
  await input(page,'Direction name').fill('Morning edit')
  await click(page,'Rename')
  await expect(button(page,'Manage directions')).toHaveText('Morning edit')
  await click(page,'Compare directions')
  await page.getByRole('button',{name:/^One Take/}).click()
  await expect(button(page,'Open this version')).toBeEnabled()
  await click(page,'Close comparison')
  await expect(button(page,'Manage directions')).toHaveText('Morning edit')
  const lane=(await page.locator('.ds-strip .ds-shots').boundingBox())!
  await page.mouse.move(lane.x+lane.width*.04,lane.y+10)
  await page.mouse.down()
  await page.mouse.move(lane.x+lane.width*.15,lane.y+10,{steps:5})
  await page.mouse.up()
  await expect(button(page,'Clear range')).toBeVisible()
  await click(page,'Zoom to range')
  await expect(button(page,'Zoom out')).toBeEnabled()
  await click(page,'Fit film')
  await click(page,'Loop range')
  await expect(button(page,'Loop range')).toHaveAttribute('aria-pressed','true')
  await click(page,'Loop range')
  await click(page,'Timing')
  await change(page,'In (s)',.2)
  await change(page,'Out (s)',.8)
  await change(page,'Ease each end (s)',.12)
  await click(page,'Apply speed')
  await seek(page,.6)
  await click(page,'Insert hold')
  await click(page,'Insert replay')
  await input(page,'Sound treatment').selectOption('Physical')
  await click(page,'Lock passage')
  await expect(button(page,'Apply speed')).toBeDisabled()
  const saved=await download(page,'Save directions')
  const {project,take}=await readProject(new Blob([new Uint8Array(saved.buffer)]))
  const d=project.directions.find(v=>v.id===project.active)!
  expect(d.name).toBe('Morning edit')
  expect(d.timing.sound).toBe('Physical')
  expect(d.setups.some(shot=>shot.locked)).toBe(true)
  expect(d.timing.spans.some(span=>span.to===span.from)).toBe(true)
  expect(d.timing.spans.some((span,i,all)=>i&&span.from<all[i-1].to-1e-4)).toBe(true)
  expect(speedAt(d.timing,.45)).toBeCloseTo(.5)
  await click(page,'Build')
  await click(page,'Project menu')
  await click(page,'Open library or file')
  await page.locator('input[type=file]').setInputFiles(saved)
  await expect(studio(page)).toBeVisible()
  await expect(button(page,'Manage directions')).toHaveText('Morning edit')
  await click(page,'Export')
  const script=await download(page,'RG Render · .rgfilm')
  const movie=await readMovie(new Uint8Array(script.buffer))
  expect(movie.take.hits).toEqual(take.hits)
  expect(movie.timing).toEqual(d.timing)
  expect(takeAt(movie.timing!,.7)).toBeCloseTo(takeAt(movie.timing!,.8))
  await page.setViewportSize({width:390,height:844})
  await expect(button(page,'Timing')).toBeVisible()
  await click(page,'Timing')
  const small=(await page.locator('#studio-screen').boundingBox())!
  expect(small.width).toBeGreaterThan(300)
  expect(small.y+small.height).toBeLessThan(844)
  await click(page,'Manage directions')
  await click(page,'Rename')
  await input(page,'Direction name').fill('Short trial')
  await click(page,'Rename')
  await click(page,'Manage directions')
  await click(page,'Restore original direction')
  await click(page,'Restore')
  await expect(button(page,'Manage directions')).toHaveText('Morning edit')
})
