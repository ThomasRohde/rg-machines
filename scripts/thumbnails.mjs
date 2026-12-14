import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { folder } from './browser.mjs'

const origin=new URL(process.env.RG_DEV??'http://127.0.0.1:5173/')
if(!['localhost','127.0.0.1','[::1]'].includes(origin.hostname)) throw Error('Use a local development server.')
// A contributor can refresh only the family or new variant under review.
const target=process.argv[2] ?? process.env.RG_PHOTO ?? ''
if (target && !target.split(',').every(id=>/^[a-z][a-z0-9-]*(\/[a-z][a-z0-9-]*){0,2}$/.test(id)))
  throw Error('Use comma-separated family, family/preset or family/preset/finish IDs.')
const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true})
const dest=await folder('src/photos')
try {
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(new URL('tests/studio.html',origin).href)
  await page.waitForFunction(()=>typeof window.photograph==='function')
  const images=await page.evaluate(key=>window.photograph(key),target)
  if (!Object.keys(images).length) throw Error('No matching catalog choices for '+target)
  let bytes=0
  for (const [id,webp] of Object.entries(images)) {
    if(!/^[a-z0-9_-]+$/.test(id) || !webp.startsWith('data:image/webp;base64,')) throw Error('Bad capture for '+id)
    const file=Buffer.from(webp.split(',')[1],'base64')
    if(file.length<250) throw Error('Empty image for '+id)
    await writeFile(join(dest,id+'.webp'),file)
    bytes+=file.length
  }
  console.log(Object.keys(images).length,'local studio photos,',Math.round(bytes/1024),'KiB')
} finally { await browser.close() }
