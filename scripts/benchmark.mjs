import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { folder, inspect } from './browser.mjs'

// Measure the complete real-time take, with sound on and no screenshots or tracing.
// The on-screen diagnostic is sampled after the clock has stopped. Browser loading,
// physics and filmstrip creation are excluded from the playback frame-time sample.
const dest=await folder(process.env.RG_REVIEW_DIR ?? 'output/performance')
for (const channel of process.env.RG_BROWSER ? [process.env.RG_BROWSER] : ['chrome','msedge']) {
  for (const graphics of process.env.RG_RENDERER ? [process.env.RG_RENDERER] : ['auto','gl']) {
    const data=await inspect(channel,graphics,async({button,click,watch,project,diagnostics,version,backend})=>{
      const results=[]
      for (const name of ['Breakfast Bell','Across the Room']) {
        if(name==='Across the Room') await project(name)
        const start=performance.now()
        await watch(true)
        await button('Pause').waitFor()
        const ready=performance.now()
        await button('Play').waitFor({timeout:70000})
        const end=performance.now()
        const info={name,preparationMs:Math.round(ready-start),playbackMs:Math.round(end-ready),...await diagnostics()}
        if (!info.outcome.startsWith('Bell struck')) throw Error(info.outcome)
        console.log(info)
        results.push(info)
        await click('Edit')
      }
      return {channel,version,backend,viewport:[1920,1080],headless:true,deviceScaleFactor:1,results}
    })
    await writeFile(join(dest,channel+'-'+graphics+'.json'),JSON.stringify(data,null,2)+'\n')
  }
}
