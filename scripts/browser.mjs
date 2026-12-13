import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

export const url = new URL(process.env.RG_PREVIEW ?? 'http://127.0.0.1:4173/')
if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname))
  throw new Error('Review scripts target only a locally running preview.')

export async function inspect(channel, graphics, run, viewport={width:1920,height:1080}, deviceScaleFactor=1) {
  const app = new URL(url)
  if (graphics==='gl') app.searchParams.set('gpu','gl')
  const browser = await chromium.launch({channel,headless:true})
  const page = await browser.newPage({viewport,acceptDownloads:true,deviceScaleFactor})
  const errors = []
  page.on('pageerror', e=>errors.push(String(e)))
  page.on('console', m=>{ if(m.type()==='error') errors.push(m.text()) })
  page.setDefaultTimeout(30000)
  const button = name=>page.getByRole('button',{name,exact:true})
  const click = name=>button(name).click()
  const atRest = async()=>page.locator('.busy').waitFor({state:'hidden',timeout:45000})
  const project = async name=>{await click('Project menu');await click(name);await atRest()}
  const watch = async (autoplay=false)=>{
    await click(autoplay?'Run':'Watch')
    await page.locator('.shots img').first().waitFor({timeout:45000})
    await atRest()
  }
  const diagnostics=async()=>{
    await click('Run diagnostics')
    const result = await page.getByRole('dialog').evaluate(el=>({
      outcome:el.querySelector('.outcome').textContent,
      playback:el.querySelector('.frame-rate').textContent,
      adapter:el.querySelector('.adapter')?.textContent ?? 'Not exposed by this device',
    }))
    await click('Close')
    return result
  }
  try {
    await page.goto(app.href)
    await button('Run').waitFor()
    await atRest()
    const backend=await page.locator('.viewport').getAttribute('data-renderer')
    if(graphics==='gl' && backend!=='WebGL 2') throw Error('WebGL 2 did not initialize.')
    console.log(channel, browser.version(),backend)
    const result=await run({page,button,click,project,watch,diagnostics,channel,backend,version:browser.version()})
    if (errors.length) throw Error(errors.join('\n'))
    return result
  } finally { await browser.close() }
}

export async function folder(name) {
  const path=resolve(name)
  await mkdir(path,{recursive:true})
  return path
}
