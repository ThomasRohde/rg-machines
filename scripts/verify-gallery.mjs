// Check the local viewing copy as a reader would. Every design link gets a
// separate browser context and must reproduce the exported editable design.
import { chromium, expect } from '@playwright/test'
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { url } from './browser.mjs'
import { readRecording } from './recording.mjs'
import { verifyReplays } from './verify-replays.mjs'

const dir=resolve(process.env.RG_REVIEW_DIR ?? 'output/review')
const onServer=process.env.RG_VIEW_ON_SERVER==='1'
const index=onServer ? new URL('./review/',url) : pathToFileURL(join(dir,'index.html'))
const browser=await chromium.launch({channel:process.env.RG_BROWSER ?? 'chrome',headless:true})
const issues=[]
try {
  const page=await browser.newPage({viewport:{width:1440,height:940}})
  page.on('pageerror',e=>issues.push(e.message))
  await page.goto(index.href)
  expect(await page.locator('header h1 img').evaluate(el=>el.naturalWidth)).toBe(192)
  const home=page.getByRole('navigation').getByRole('link',{name:'Workshop',exact:true})
  if(onServer && await home.count()) {
    expect(await home.evaluate(el=>el.href)).toBe(url.href)
    const app=await browser.newPage()
    app.on('pageerror',e=>issues.push(e.message))
    const media=[]
    app.on('request',req=>{ if(/\.(mp4|webm|rgtake)$/.test(req.url())) media.push(req.url()) })
    await app.goto(url.href)
    await app.getByRole('button',{name:'Project menu'}).click({timeout:45000})
    await expect.poll(()=>app.locator('.brand img').evaluate(el=>el.naturalWidth)).toBe(192)
    const viewer=app.getByRole('link',{name:'Workshop films',exact:true})
    await expect(viewer).toBeVisible()
    expect(await viewer.evaluate(el=>el.href)).toBe(index.href)
    expect(media).toEqual([])
    const popup=app.waitForEvent('popup')
    await viewer.click()
    const opened=await popup
    await expect(opened).toHaveURL(index.href)
    await opened.close()
    await app.close()
    console.log('Round trip to the film viewer passed. The app requested no movies or takes.')
  }
  // Scroll lazy previews into view and check each points to its own full capture.
  const previews=page.locator('article img')
  for (const preview of await previews.all()) {
    await preview.scrollIntoViewIfNeeded()
    const [image,full]=await preview.evaluate(async el=>{
      await el.decode()
      return [el.src,el.closest('a').href]
    })
    expect(image).toMatch(/-preview\.webp$/)
    expect(image.replace(/-preview\.webp$/,'.png')).toBe(full)
  }
  const downloads=await page.locator('.files a,.stills a').evaluateAll(nodes=>nodes.map(el=>el.href))
  for (const address of downloads) {
    if (onServer) {
      expect(new URL(address).origin).toBe(url.origin)
      const request=await page.evaluate(async address=>{
        const response=await fetch(address,{method:'HEAD'})
        return [response.status,Number(response.headers.get('Content-Length'))]
      },address)
      expect(request[0]).toBe(200)
      expect(request[1]).toBeGreaterThan(0)
    } else await access(fileURLToPath(address))
  }

  await expect(page.locator('article')).toHaveCount(4)
  await expect(page.locator('video')).toHaveCount(3)
  await expect(page.getByRole('link',{name:'Finale'})).toHaveAttribute('href','#curtain')
  // Video navigation follows the saved soundtrack. Run diagnostics
  // follow a fresh simulation of the design shipped with each film.
  for (const [slug,seconds,eventTime,freshTick] of [
    ['table',5,2.317,556],['room',27,24.996,6000],
    ['corner',6,1.488,359],['curtain',13,11.375,2804],
  ]) {
    const area=page.locator('#'+slug)
    const link=new URL(await area.locator('.open').getAttribute('href'),index)
    expect(link.origin).toBe(url.origin)
    expect(link.pathname).toBe(url.pathname)
    expect(link.hash).toMatch(/^#m=[a-zA-Z0-9_-]+$/)
    if(slug!=='corner') {
      const video=area.locator('video')
      await access(join(dir,await video.getAttribute('poster')))
      await area.getByRole('button',{name:slug==='curtain'?'Candle':'Bell'}).click()
      await area.locator('.speed').click()
      await expect.poll(()=>video.evaluate(el=>el.readyState>=2 && !el.seeking && el.currentTime>0),{timeout:30000}).toBe(true)
      const v=await video.evaluate(el=>[el.videoWidth,el.videoHeight,el.duration,el.currentTime,el.playbackRate])
      expect(v.slice(0,2)).toEqual([1920,1080])
      expect(v[2]).toBeCloseTo(seconds,1)
      expect(v[3]).toBeGreaterThan(eventTime-.4)
      expect(v[3]).toBeLessThan(eventTime)
      expect(v[4]).toEqual(.25)
      await video.evaluate(el=>el.play())
      await expect.poll(()=>video.evaluate(el=>el.currentTime)).toBeGreaterThan(eventTime)
      await video.evaluate(el=>el.pause())
      await area.locator('[data-seek]').first().click()
      await expect.poll(()=>video.evaluate(el=>el.currentTime)).toBeLessThan(eventTime-1)
    }
    const clean=await browser.newPage({acceptDownloads:true})
    clean.on('pageerror',e=>issues.push(e.message))
    const button=name=>clean.getByRole('button',{name,exact:true})
    await clean.goto(link.href)
    await expect(button('Run')).toBeEnabled({timeout:30000})
    const doc=JSON.parse(await readFile(join(dir,slug+'.rg.json'),'utf8'))
    await expect(button('Project menu')).toContainText(doc.name)
    await button('Share').click()
    const file=clean.waitForEvent('download')
    await button('Design file').click()
    const design=JSON.parse(await readFile(await (await file).path(),'utf8'))
    expect(design).toEqual(doc)
    await button('Close').click()
    await button('Watch').click()
    await clean.locator('.shots img').first().waitFor({timeout:45000})
    await clean.locator('.busy').waitFor({state:'hidden',timeout:30000})
    await button('Run diagnostics').click()
    const outcome=await clean.locator('.outcome').textContent()
    const marker=slug==='curtain'?'Candle out':'Bell struck'
    expect(outcome).toContain(marker+' at '+(freshTick/240).toFixed(3)+' s.')
    await button('Close').click()
    await button('Share').click()
    const recorded=clean.waitForEvent('download')
    await button('Take file').click()
    const rerun=readRecording(await readFile(await (await recorded).path()))
    await verifyReplays(clean,link.href,join(dir,slug+'.rgtake'),rerun)
    await clean.close()
  }
  await page.setViewportSize({width:375,height:844})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  expect(issues).toEqual([])
} finally { await browser.close() }
