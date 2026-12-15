// Exercise the gallery as the user opens it: from disk, no web server,
// with the browser context offline. No user profile or OS mixer changes.
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { dest } from './harness.mjs'
import { sha, match, meter } from './meter.mjs'

const read=file=>readFileSync(join(dest,file))
const output=join(dest,'checks')
mkdirSync(output,{recursive:true})
const {clips,workerSha256,engineVersion}=JSON.parse(read('measurements.json'))
const channel=process.env.RG_BROWSER||'chrome'
const base=pathToFileURL(join(dest,'index.html')).href
const errors=[]
const report={browser:channel,workerSha256,engineVersion,recordings:0,tracks:0,maxMatchDifference:0,maxTrimmedPeak:-120,examples:[]}
const [silent,quiet,loud]=match([{lufs:-120,truePeak:-120},{lufs:-51,truePeak:-45},{lufs:-9,truePeak:1}])
assert.equal(silent,0)
assert.equal(quiet,9)
assert.equal(-51+quiet,-9+loud)
// Exercise a real below-gate measurement without adding a noise-floor
// entry to the curated listening set or touching a source WAV.
const black=join(output,'digital-black-'+randomUUID()+'.wav')
const test=clips[0].tracks[1]
writeFileSync(black,read(test.file).fill(0,44),{flag:'wx'})
try {
  const {metrics}=meter(black,test.frames,test.bits)
  assert.deepEqual([metrics.lufs,metrics.truePeak,metrics.correlation],[-120,-120,null])
} finally {rmSync(black)}
for(const clip of clips) {
  const script=read(clip.stream).toString().trim()
  assert.ok(script.startsWith('window.rgAudio(')&&script.endsWith(')'))
  const [key,data]=JSON.parse('['+script.slice(script.indexOf('(')+1,-1)+']')
  assert.equal(clip.key,key)
  assert.equal(data.length,clip.tracks.length)
  const levels=[]
  if(clip.movie) assert.ok(statSync(join(dest,clip.movie)).size>1024,clip.id+' movie')
  for(const [i,t] of clip.tracks.entries()) {
    assert.equal(sha(read(t.file)),t.sha256,clip.id+' standalone WAV')
    assert.equal(sha(Buffer.from(data[i],'base64')),t.sha256,clip.id+' lazy stream')
    assert.equal(t.frames,Math.ceil(48000*clip.duration/clip.speed))
    assert.ok(t.trim<=9)
    if(t.lufs>-120) levels.push(t.matchedLufs)
    report.maxTrimmedPeak=Math.max(report.maxTrimmedPeak,t.matchedPeak)
  }
  report.maxMatchDifference=Math.max(report.maxMatchDifference,Math.max(...levels)-Math.min(...levels))
}
report.maxMatchDifference=+report.maxMatchDifference.toFixed(5)
report.maxTrimmedPeak=+report.maxTrimmedPeak.toFixed(3)
assert.ok(report.maxMatchDifference<=.1)
assert.ok(report.maxTrimmedPeak<=-1.5)

const browser=await chromium.launch({channel,headless:true,args:['--mute-audio']})
report.version=browser.version()
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},offline:true})
  page.setDefaultTimeout(10_000)
  page.on('pageerror',error=>errors.push(String(error)))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  page.on('request',req=>{if(/^https?:/.test(req.url())) errors.push('Network request '+req.url())})
  await page.addInitScript(()=>{
    window.starts=[]
    window.buses=[]
    const connect=GainNode.prototype.connect
    GainNode.prototype.connect=function(destination) {
      if(destination===this.context.destination) window.buses.push(this)
      return connect.apply(this,arguments)
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(when,offset) {
      window.starts.push({when,offset,length:this.buffer.length,rate:this.buffer.sampleRate})
      return start.apply(this,arguments)
    }
  })
  await page.goto(base)
  const shot=name=>page.screenshot({path:join(output,channel+'-'+name+'.png')})
  const settle=()=>page.waitForFunction(()=>document.querySelector('#portrait').naturalWidth>0)
  const paused=()=>page.waitForFunction(()=>document.querySelector('#play').getAttribute('aria-label')==='Play')
  const moving=()=>page.waitForFunction(()=>document.querySelector('#play').classList.contains('playing')&&Number(document.querySelector('#seek').value)>1500)
  await settle()
  assert.equal(await page.locator('.item').count(),clips.length)
  await shot('desktop')
  for(const c of clips) {
    await page.locator('.item[data-id="'+c.id+'"]').click()
    await settle()
    assert.equal(await page.locator('#title').innerText(),c.title)
    assert.equal(await page.locator('#movie').isVisible(),Boolean(c.movie))
    assert.equal(await page.locator('#metrics a').count(),c.tracks.length)
    assert.equal(await page.locator('#variants button').count(),c.tracks.length)
    await page.evaluate(()=>{window.starts.length=0;window.buses.length=0})
    await page.locator('#play').click()
    await moving()
    const audible=async i=>page.waitForFunction(({index,level})=>{
      const values=window.buses.map(bus=>bus.gain.value)
      return values.length>index&&values.every((g,j)=>Math.abs(g-(j===index?level:0))<.0005)
    },{index:i,level:Math.pow(10,c.tracks[i].trim/20)*.85})
    await audible(1)
    const before=Number(await page.locator('#seek').inputValue())
    await page.keyboard.press('a')
    assert.equal(await page.locator('.variant').first().getAttribute('aria-pressed'),'true')
    await audible(0)
    await page.locator('.variant').nth(1).click()
    await audible(1)
    if(c.tracks.length===3) {
      await page.keyboard.press('c')
      assert.equal(await page.locator('.variant').last().getAttribute('aria-pressed'),'true')
      await audible(2)
      await shot('spaces')
      await page.keyboard.press('b')
    }
    const after=Number(await page.locator('#seek').inputValue())
    assert.ok(after>=before,c.id+' restarted on A/B')
    const starts=await page.evaluate(()=>window.starts)
    assert.equal(starts.length,c.tracks.length,c.id+' scheduled sources')
    assert.ok(starts.every(s=>s.when===starts[0].when&&s.offset===0&&s.length===c.tracks[0].frames&&s.rate===48000))
    await page.locator('#play').click()
    await paused()
    assert.equal(await page.locator('#error').isVisible(),false)
    report.recordings++
    report.tracks+=starts.length
    report.examples.push({id:c.id,tracks:starts.length,frames:starts[0].length,matchedStarts:true})
  }
  await page.locator('.item[data-id="toy"]').click()
  await page.keyboard.press('m')
  assert.ok(!await page.locator('#level').isChecked())
  await page.keyboard.press('m')
  await page.keyboard.press('l')
  await page.locator('#seek').evaluate(e=>{
    e.value=Number(e.max)-12480
    e.dispatchEvent(new Event('input',{bubbles:true}))
  })
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>Number(document.querySelector('#seek').value)<48000)
  const pair=await page.evaluate(()=>window.starts.slice(-2))
  assert.ok(pair.every(s=>s.when===pair[0].when&&s.offset===pair[0].offset&&Math.abs(s.offset-4.34)<.00001))
  await page.keyboard.press('l')
  await page.keyboard.press('Space')
  await paused()
  await page.keyboard.press(']')
  await page.waitForURL(base+'#breakfast-bell')
  await page.keyboard.press('[')
  await page.waitForURL(base+'#toy')
  await page.locator('#help').click()
  assert.ok(await page.locator('#guide').isVisible())
  await page.keyboard.press('Escape')
  await page.locator('#play').click()
  await moving()
  await shot('playing')
  const scrub=await page.locator('#seek').boundingBox()
  const started=await page.evaluate(()=>window.starts.length)
  await page.mouse.move(scrub.x+scrub.width*.1,scrub.y+12)
  await page.mouse.down()
  await page.mouse.move(scrub.x+scrub.width*.55,scrub.y+12,{steps:10})
  await page.mouse.up()
  await page.waitForFunction(n=>window.starts.length===n+2,started)
  const offsets=await page.evaluate(()=>window.starts.slice(-2).map(s=>s.offset))
  assert.ok(offsets[0]===offsets[1]&&Math.abs(offsets[0]-4.6*.55)<.08)
  await page.waitForFunction(()=>document.querySelector('#seek').value===document.querySelector('#seek').max)
  await paused()
  for(const [width,height] of [[1200,768],[992,720],[710,912],[390,844],[320,760]]) {
    await page.setViewportSize({width,height})
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
    if(width===390||width===1200) await shot('width-'+width)
  }
  await page.locator('#picker').selectOption('striker')
  await page.waitForURL(base+'#striker')
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
  await page.locator('#picker').selectOption('room')
  await page.waitForURL(base+'#room')
  assert.deepEqual(errors,[])
  // Revisit a long recording with its first load still in flight.
  await page.evaluate(()=>{
    document.querySelector('#play').click()
    document.querySelector('#next').click()
    document.querySelector('#prev').click()
  })
  await moving()
  assert.equal(await page.locator('#title').innerText(),'Across the Room')
  await page.locator('#play').click()
  await paused()
  assert.deepEqual(errors,[])

  // Change only the isolated test page's in-memory path. Keep the actual
  // source files intact and require a visible error, then a clean recovery.
  await page.evaluate(()=>{window.lab.clips[0].stream='streams/nonexistent-test.js'})
  await page.locator('#picker').selectOption('toy')
  await page.locator('#play').click()
  await page.locator('#error').waitFor({state:'visible'})
  assert.match(await page.locator('#error').innerText(),/Missing playback data/)
  await paused()
  await page.locator('#picker').selectOption('glass')
  await page.locator('#play').click()
  await moving()
  assert.ok(!await page.locator('#error').isVisible())
  assert.ok(errors.every(s=>s.includes('ERR_FILE_NOT_FOUND')),errors.join('\n'))
  report.checks=['offline file URL','stream hashes','silence floor','remeasured level matching','same start and offset','A/B without seek','room comparison','seek','loop','natural end','keyboard','mobile','applied gains','drag seeks once','rapid navigation','missing data recovery']
  writeFileSync(join(output,channel+'-gallery.json'),JSON.stringify(report,null,2)+'\n')
  console.log(channel,report.version,report.recordings,'recordings',report.tracks,'WAVs, max matched difference',report.maxMatchDifference,'LU')
} catch(error) {
  if(errors.length)console.error(errors)
  throw error
} finally { await browser.close() }
