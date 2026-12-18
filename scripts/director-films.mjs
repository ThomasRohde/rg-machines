// Offline demonstration driver. A dev server supplies the real workshop modules.
// No state hooks are shipped in the application. No external page or upload is used.
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { url } from './browser.mjs'

const [subject='room',mode='One Take',name='room',scale='preview',source]=process.argv.slice(2)
const dir=resolve('output/director',scale)
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:process.env.RG_BROWSER||'chrome',headless:true})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true})
  const errors=[]
  page.on('pageerror',err=>{errors.push(err.message);console.error(err)})
  page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('film:'))console.log(m.text().slice(0,320))})
  const entry=new URL('director-export.html',url)
  await page.route(entry.href,route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><meta charset="utf-8"><style>body{margin:0}div{width:1280px;height:720px}</style><div><canvas></canvas></div><input type="file">'}))
  await page.goto(entry.href)
  if(source)await page.locator('input').setInputFiles(source)
  const result=await page.evaluate(async({subject,mode,scale})=>{
    const {Workshop}=await import('/src/workshop.ts')
    const {Stage}=await import('/src/viewport/stage.ts')
    const {exampleFor}=await import('/src/collection/examples.ts')
    const {defaults}=await import('/src/direction/types.ts')
    const {fromAutomatic}=await import('/src/direction/compiler.ts')
    const {makeTiming,filmAt}=await import('/src/direction/time.ts')
    const {filmPlan}=await import('/src/cinema/filmPlan.ts')
    const {analyzeTake}=await import('/src/direction/analysis.ts')
    const {projectFile,readProject}=await import('/src/direction/project.ts')
    const {download,openFile}=await import('/src/documents/format.ts')
    const {runSimulation}=await import('/src/simulation.ts')
    const {makeFilm}=await import('/src/documents/movie.ts')
    const {pcm16}=await import('/src/documents/wav.ts')
    const {renderAudio}=await import('/src/cinema/sound.ts')
    const signal=new AbortController().signal
    const input=document.querySelector('input').files[0]
    const loaded=input&&await readProject(input)
    const take=loaded?.take??(subject==='corner'?
      await openFile(await(await fetch('/review/corner.rgtake')).blob()):
      await runSimulation(exampleFor(subject).build(),signal))
    const s=new Workshop(take.machine)
    const stage=new Stage(s,document.querySelector('canvas'),document.querySelector('div'))
    await stage.mount()
    console.log('film: '+stage.backend+' '+stage.adapter)
    await s.present(take,false)
    const started=performance.now()
    if(loaded)s.studio.add(loaded.project.directions.find(d=>d.id===loaded.project.active))
    else if(mode==='manual'){
      const setup=filmPlan(take,{camera:'Director',speed:1,muted:false,scenery:true})
      const auto={shots:setup.shots,timing:makeTiming(take.duration),actions:analyzeTake(take),findings:[]}
      s.studio.add(fromAutomatic('hand','Breakfast Bell · Hand timed','Cinematic',defaults,auto))
      if(!s.studio.apply({op:'speed',range:{start:2.05,end:2.5},speed:.25,ramp:.145},
        {op:'speed',range:{start:1.55,end:2.05},speed:.45,ramp:.12}))throw Error(s.notice)
    }else await s.studio.generate(mode,defaults)
    if(!s.studio.enabled)throw Error(s.notice||'Unable to direct')
    const ms=performance.now()-started
    const plan=s.studio.plan, d=s.studio.current
    const events=take.hits.filter(h=>['chime','bell'].includes(h.type)||h.type==='signal').map(h=>[h.type,h.a,h.b,h.t,filmAt(plan.timing,h.t)])
    console.log('film: '+JSON.stringify([take.machine.name,d.name,plan.timing.duration,plan.shots.length,ms]))
    const project={directions:[d],active:d.id}
    const mix=pcm16(await renderAudio(take,plan.view,1,plan.timing))
    const film=await makeFilm(take,plan,mix)
    const edit=await projectFile(take,project)
    const format=scale==='preview'?{width:960,height:540,frameRate:30}:undefined
    window.asset=async ext=>{
      if(ext==='movie'){
        const blob=await stage.movie(plan,signal,text=>{
          if(/ · (0|25|50|75|100)%/.test(text))console.log('film: '+text)
        },format)
        download(blob,'movie.'+(blob.type==='video/mp4'?'mp4':'webm'))
      }else download(ext==='rgdirection'?edit:film,'edit.'+ext)
    }
    return {name:take.machine.name,mode,planMs:ms,previewHz:take.fps,poseHz:take.solverSamples?take.hz:take.fps,
      duration:d.timing.duration,shots:plan.shots.length,events,issues:d.findings,actions:d.actions,adapter:stage.adapter}
  },{subject,mode,scale})
  await writeFile(resolve(dir,name+'.json'),JSON.stringify(result,null,2))
  for(const ext of ['rgdirection','rgfilm','movie']){
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:900000}),page.evaluate(ext=>window.asset(ext),ext)])
    const file=resolve(dir,name+'.'+download.suggestedFilename().split('.').pop())
    await download.saveAs(file)
    console.log(file)
  }
  if(errors.length)throw Error(errors.join('\n'))
}finally{await browser.close()}
