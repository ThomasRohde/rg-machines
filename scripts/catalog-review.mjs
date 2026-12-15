// Bundle the workshop locally and capture the same camera and
// recording in the workshop that both workers receive. No simulation on replay.
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openFile,takeFile } from '../src/documents/format.ts'
import { readMovie } from '../src/documents/movie.ts'
import { viewAt } from '../src/cinema/filmPlan.ts'

const [input,dest,plan,px='768']=process.argv.slice(2)
const bundle=await build({configFile:false,logLevel:'error',build:{
  write:false,lib:{entry:'tests/catalog-studio.ts',formats:['es']},
}})
const code=[bundle].flat().flatMap(result=>result.output).find(chunk=>chunk.isEntry).code
const data=readFileSync(input)
const movie=input.endsWith('.rgfilm')?await readMovie(data):{take:await openFile(new Blob([data]))}
const bytes=Buffer.from(await (await takeFile(movie.take)).arrayBuffer()).toString('base64')
const frames=JSON.parse(readFileSync(plan,'utf8'))
mkdirSync(dest,{recursive:true})
const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true})
try {
  const page=await browser.newPage()
  page.on('pageerror',err=>console.error(err.message))
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Workshop</title>'}))
  await page.goto('http://127.0.0.1/')
  await page.addScriptTag({type:'module',content:code})
  await page.waitForFunction(()=>typeof window.studio==='function')
  await page.evaluate(async args=>{window.capture=await window.studio(...args)},[bytes,+px])
  for (const [i,frame] of frames.entries()) {
    const pose=typeof frame==='number'?{time:frame,...viewAt(movie.shots,frame)}:frame
    const png=await page.evaluate(opts=>window.capture(opts),pose)
    writeFileSync(join(dest,String(i).padStart(6,'0')+'.png'),Buffer.from(png,'base64'))
  }
  console.log(frames.length,'workshop views in',dest)
} finally { await browser.close() }
