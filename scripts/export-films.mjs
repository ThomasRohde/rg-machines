// Capture the real downloads using only the public workshop controls.
import { createHash } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { inspect, folder } from './browser.mjs'
import { readMovie } from '../src/documents/movie.ts'

const dest=resolve(process.argv[2] ?? 'output/rg-render/exports')
await mkdir(resolve(dest,'..'),{recursive:true})
await mkdir(dest) // Don't replace exports already used for a render.
const evidence=await folder('output/playwright/rg-render')
const exported=[]
for (const name of ['Breakfast Bell','Across the Room']) {
  await inspect(process.env.RG_BROWSER ?? 'chrome','auto',async ({page,button,click,project,watch})=>{
    const room=name==='Across the Room'
    if (room) await project(name)
    async function save(label, sound=true) {
      if (await button(sound?'Unmute':'Mute').count()) await click(sound?'Unmute':'Mute')
      await click('Share')
      const row=button('Export for local rendering')
      await row.waitFor()
      if (label===name) {
        await page.getByText(/240 Hz motion/).waitFor()
        await page.screenshot({path:join(evidence,(room?'room':'table')+'-share.png')})
      }
      const pending=page.waitForEvent('download',{timeout:90000})
      await row.click()
      const file=await pending
      if (file.suggestedFilename()!==name+'.rgfilm') throw Error('Unexpected filename '+file.suggestedFilename())
      const path=join(dest,label+'.rgfilm')
      await file.saveAs(path)
      exported.push({path,sound})
    }
    await watch()
    await save(name)
    if (room) {
      await page.getByLabel('Playback speed').selectOption('0.25')
      await save('Return landing 0.25x')
    } else {
      await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
      await save('Wide muted',false)
      await page.getByLabel('Camera',{exact:true}).selectOption('Free')
      await save('Free camera')
      await click('Edit')
      await click('Inspector')
      await click('Focus Glass marble')
      await page.keyboard.press('ArrowRight')
      await watch()
      await save('Edited marble')
      await click('Edit')
      if (!await button('Select Lever').isVisible()) await click('Inspector')
      await click('Select Lever')
      await click('Delete')
      await watch()
      await save('Missing lever')
    }
  },{width:1440,height:900})
}

// Decode the saved bytes with both browsers closed.
for (const {path,sound} of exported) {
  const data=await readFile(path)
  const {take,shots,choices,mix}=await readMovie(data)
  const strikes=take.hits.filter(h=>h.type==='bell').map(h=>h.t)
  if (take.fps!==240 || !!mix!==sound || choices.muted===sound ||
      (path.endsWith('Missing lever.rgfilm') ? strikes.length!==0 : strikes.length===0))
    throw Error('Unexpected export '+path)
  console.log(path, createHash('sha256').update(data).digest('hex'),
    take.fps+' Hz',shots.length+' shots',choices.camera,choices.speed+'x',mix?'stereo':'muted','bell',strikes)
}
