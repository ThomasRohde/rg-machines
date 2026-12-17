import { expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readRecording,sameRecording } from './recording.mjs'

// A design link asks the current solver for a new run. An archived take
// opens its original contacts and poses, even after the mechanism changes.
// Compare both paths in full, with independent browser and worker state.
export async function verifyReplays(page,link,archive,first){
  const original=readRecording(await readFile(archive))
  const {machine,keys,duration,hz,fps}=original.data
  expect(first.data).toMatchObject({machine,keys,duration,hz,fps})
  const fresh=await page.context().browser().newPage({acceptDownloads:true})
  const click=name=>fresh.getByRole('button',{name,exact:true}).click()
  async function save(){
    await fresh.locator('.shots img').first().waitFor({timeout:45000})
    await fresh.locator('.busy').waitFor({state:'hidden',timeout:45000})
    await click('Share')
    const download=fresh.waitForEvent('download')
    await click('Take file')
    const take=readRecording(await readFile(await (await download).path()))
    await click('Close')
    return take
  }
  try{
    await fresh.goto(link)
    await expect(fresh.getByRole('button',{name:'Run',exact:true})).toBeEnabled({timeout:45000})
    await click('Watch')
    sameRecording(machine.name+' new simulation',first,await save())
    await click('Edit')
    await click('Project menu')
    await click('Open library or file')
    let workers=0
    fresh.on('worker',()=>workers++)
    await fresh.locator('input[type=file]').setInputFiles(archive)
    sameRecording(machine.name+' original take',original,await save())
    expect(workers).toBe(0)
    console.log(machine.name,'matched archived playback and repeated simulation',
      original.data.hits.length,'archived events,',first.data.hits.length,'fresh events')
  }finally{await fresh.close()}
}
