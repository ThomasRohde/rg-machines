// Exercise the public editor and exported recordings. Withhold animation frames
// on the page only. The worker, browser clocks, real audio and elapsed time run
// normally, so missed frames must never change where or when a part hits.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { folder, inspect } from './browser.mjs'
import { readRecording, sameRecording } from './recording.mjs'

const channel=process.env.RG_BROWSER ?? 'chrome'
const graphics=process.env.RG_RENDERER ?? 'auto'
const destination=await folder(process.env.RG_REVIEW_DIR ?? 'output/performance')
const baseline=new Map()
const runs=[]

function reduceCadence(every) {
  const request=window.requestAnimationFrame.bind(window)
  const cancel=window.cancelAnimationFrame.bind(window)
  const pending=new Map()
  let sequence=0
  window.requestAnimationFrame=callback=>{
    const id=++sequence
    let count=0
    function frame(time) {
      if (++count < every) pending.set(id,request(frame))
      else { pending.delete(id); callback(time) }
    }
    pending.set(id,request(frame))
    return id
  }
  window.cancelAnimationFrame=id=>{
    if (pending.has(id)) cancel(pending.get(id))
    pending.delete(id)
  }
}

for (const every of [1,2,3]) {
  await inspect(channel,graphics,async({page,button,click,project,watch,diagnostics,version,backend})=>{
    if (every>1) {
      await page.addInitScript(reduceCadence,every)
      await page.reload()
      await button('Run').waitFor()
      await page.locator('.busy').waitFor({state:'hidden',timeout:45000})
    }

    async function compareTake(key,shouldRing) {
      await click('Share')
      const pending=page.waitForEvent('download')
      await click('Take file')
      const file=await readFile(await (await pending).path())
      await click('Close')
      const {computeMs,data,poses}=readRecording(file)
      assert.equal(data.hits.some(h=>h.type==='bell'),shouldRing)
      if(every===1) baseline.set(key,{data,poses})
      else sameRecording(key,baseline.get(key),{data,poses})
      return {events:data.hits.length,poseBytes:poses.length,computeMs}
    }

    let workers=0,plans=0
    page.on('worker',worker=>{if(worker.url().includes('simulation.worker'))workers++;else plans++})
    const pictures=()=>page.locator('.shots img').evaluateAll(nodes=>nodes.map(el=>el.src))
    for (const name of ['Breakfast Bell','Across the Room']) {
      const before=workers,previousPlans=plans
      if(name==='Across the Room') await project(name)
      await click('Inspector')
      await click('Select Lever')
      await click('Delete')
      await watch()
      const broken=await diagnostics()
      assert.match(broken.outcome,/bell stayed silent/)
      const failure=await compareTake(name+' without lever',false)
      await click('Edit')
      await click('Undo')
      await watch(true)
      await button('Pause').waitFor()
      await button('Play').waitFor({timeout:70000})
      const success=await diagnostics()
      assert.match(success.outcome,/^Bell struck/)
      const complete=await compareTake(name,true)
      const fps=Number(/([\d.]+) fps/.exec(success.playback)?.[1])
      assert(fps>0,success.playback)
      if(every>1) {
        const full=runs.find(r=>r.name===name && r.every===1)
        assert(fps<full.fps*1.25/every,'Expected slower browser playback cadence')
      }
      const images=await pictures()
      assert(images.length>1)
      await click('Edit')
      await watch()
      assert.equal(workers-before,2,'Only the failed and restored design require a simulation')
      assert.equal(plans-previousPlans,1,'Run plans one film. Reopening Watch must reuse the take.')
      assert.deepEqual(await pictures(),images,'Reopening the recording changed the shot strip')
      runs.push({channel,version,backend,every,name,fps,replayedShots:images.length,workers:workers-before,plans:plans-previousPlans,
        withoutLever:{outcome:broken.outcome,...failure},
        restored:{...success,...complete},comparison:every===1?'reference':'all metadata except compute time and all pose bytes matched for both recordings'})
      console.log('Every',every,'frame(s)',name,success.playback,success.outcome)
      await click('Edit')
    }
  })
}
await writeFile(join(destination,'cadence.json'),JSON.stringify(runs,null,2)+'\n')
