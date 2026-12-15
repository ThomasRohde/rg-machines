import { join, resolve } from 'node:path'

export const root = resolve(import.meta.dirname,'../..')
export const dest = join(root,'output','studio','lab')

// Bundle the workshop locally for the recording and illustration fixtures.
export async function harness(entry, ready, run) {
  const { chromium }=await import('@playwright/test')
  const { build }=await import('vite')
  const bundle=await build({configFile:false,root,logLevel:'error',build:{
    write:false,lib:{entry:join(import.meta.dirname,entry),formats:['es']},
  }})
  const code=[bundle].flat().flatMap(result=>result.output).find(chunk=>chunk.isEntry).code
  const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true})
  const errors=[]
  try {
    const page=await browser.newPage()
    page.on('pageerror',error=>errors.push(String(error)))
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Listening lab</title>'}))
    await page.goto('http://127.0.0.1/')
    await page.addScriptTag({type:'module',content:code})
    await page.waitForFunction(fn=>typeof window[fn]==='function',ready)
    await run(page,browser.version())
  } finally {
    await browser.close()
    if(errors.length) throw Error(errors.join('\n'))
  }
}
