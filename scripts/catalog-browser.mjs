import { chromium } from '@playwright/test'
import { build } from 'vite'

// Use the checked-out workshop with offline, in-memory delivery. The recording
// stays local. No dev server, network requests or screenshots of the desktop.
export async function workshop(entry,run){
  const bundle=await build({configFile:false,logLevel:'error',build:{
    write:false,lib:{entry,formats:['es']},
  }})
  const code=[bundle].flat().flatMap(result=>result.output).find(chunk=>chunk.isEntry).code
  const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true})
  try {
    const page=await browser.newPage({acceptDownloads:true})
    page.on('pageerror',err=>console.error(err.message))
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Workshop</title>'}))
    await page.goto('http://127.0.0.1/')
    await page.addScriptTag({type:'module',content:code})
    return await run(page)
  } finally { await browser.close() }
}
