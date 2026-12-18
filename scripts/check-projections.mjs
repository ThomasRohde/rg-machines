// Compare the evaluated worker camera and rigid-body centres to actual browser
// Three.js projection. Requests are fulfilled from the local checkout only.
import { chromium } from '@playwright/test'
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { bodies } from '../src/physics/layout.ts'
import { clearGeometry } from '../renderer/job.ts'
import { stageScene } from '../renderer/scene.ts'
import { MAX_FILM } from '../src/documents/archive.ts'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { readMovie } from '../src/documents/movie.ts'
import { takeAt } from '../src/direction/time.ts'
import { viewAt } from '../src/cinema/filmPlan.ts'

const [input,...dirs]=process.argv.slice(2)
if (!dirs.length) throw Error('Usage: node scripts/check-projections.mjs film.rgfilm JOB_DIRECTORY ... | --native-cpu')
if (statSync(input).size>MAX_FILM) throw Error('Oversized movie')
const bytes=readFileSync(input)
const {take,shots,choices,seed,timing}=await readMovie(bytes)
const duration=timing?.duration??take.duration
const source=t=>timing?takeAt(timing,t):t
const digest=createHash('sha256').update(bytes).digest('hex')
// For a take without moving keys, compare the workers' fixed mounting
// points against workshop layout. No poses are added to the recording.
const anchors=new Map(take.keys.length?[]:take.machine.parts.flatMap(bodies)
  .slice(0,32).map(b=>[b.key,[...b.pos,...b.rot]]))
const checks=[]
function check(frame,name,id,spec) {
    const {index,projection}=frame
    const keys=anchors.size?[...anchors.keys()]:take.keys.slice(0,32)
    if (!Number.isInteger(index) || name!==String(index).padStart(6,'0')+'.json' ||
        Object.keys(projection).length!==keys.length || keys.some(k=>{
          const p=projection[k]
          return !Array.isArray(p) || ![6,10].includes(p.length) || !p.every(Number.isFinite)
        })) throw Error('Missing or invalid projected points in '+name)
    const time=spec.settings.at ?? index*choices.speed/spec.settings.rate
    const cut=shots.findLast(s=>time>=s.t)
    if ((id!==null && frame.id!==id) || time>duration || time!==frame.time || frame.cut!==cut.t)
      throw Error('Wrong time or edit in '+name)
    const tick=Math.min(Math.round(take.duration*take.fps),source(time)*take.fps)
    const stride=take.keys.length*7
    const pose=(i,k)=>Array.from(take.samples.subarray(i*stride+k,i*stride+k+7))
    checks.push({view:viewAt(shots,time),time,u:tick-Math.floor(tick),
      points:Object.entries(frame.projection).map(([key,point])=>{
        const fixed=anchors.get(key)
        if(fixed)return {key,point,a:fixed,b:fixed}
        const k=take.keys.indexOf(key)*7
        if (k<0) throw Error('Missing body '+key)
        return {key,point,a:pose(Math.floor(tick),k),b:pose(Math.ceil(tick),k)}
      })})
}

for (const dir of dirs) {
  if (dir==='--native-cpu') {
    // Exercise the same Rust scene and shutter evaluator without the GPU.
    // These are diagnostic events only. No frame receipts or cache entries.
    const temp=mkdtempSync(join(tmpdir(),'RG Projection '))
    const path=join(temp,'job.json'), poses=join(temp,'job.f32')
    try {
      const rate=24, frames=Array.from({length:Math.ceil(duration*rate/choices.speed)},(_,i)=>i)
      const settings={width:1920,height:1080,rate,shutter:90,exposure:0,samples:1}
      writeFileSync(poses,take.samples)
      const binary=resolve(import.meta.dirname,'../renderer/native/target/release/rg-native.exe')
      const at=index=>source(index*choices.speed/rate)
      let done=0
      while(done<frames.length){
        let batch=frames.slice(done)
        const scene=stageScene(take,temp,batch.map(at),{check:true,fit:capacity=>{
          batch=batch.slice(0,capacity)
          return batch.map(at)
        }})
        writeFileSync(path,JSON.stringify({...scene,...choices,...settings,shots,seed,timing,frames:batch,
          mode:'cinematic',device:'OPTIX',materials:temp}))
        const lines=execFileSync(binary,['check',path],{maxBuffer:128*1024**2,windowsHide:true,encoding:'utf8'})
          .trim().split(/\r?\n/)
        if (lines.length!==batch.length) throw Error('Incomplete Rust pose stream')
        for (const [j,line] of lines.entries()) {
          const pose=JSON.parse(line.slice(3))
          if (!line.startsWith('RG ') || pose.event!=='pose' || pose.index!==batch[j]) throw Error('Invalid pose event')
          check(pose,String(pose.index).padStart(6,'0')+'.json',null,{settings})
        }
        done+=batch.length
        clearGeometry({work:temp})
      }
    } finally {
      clearGeometry({work:temp})
      for (const file of [path,poses]) if (existsSync(file)) unlinkSync(file)
      rmdirSync(temp)
    }
  } else {
    const {id,spec}=JSON.parse(readFileSync(join(dir,'job.json'),'utf8'))
    if (spec.input!==digest) throw Error('Different source in '+dir)
    const receipts=join(dir,'receipts')
    for (const name of readdirSync(receipts).filter(f=>/^\d{6}\.json$/.test(f)))
      check(JSON.parse(readFileSync(join(receipts,name),'utf8')),name,id,spec)
  }
}
const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true,args:['--disable-gpu']})
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  await page.route('**/*',route=>{
    const file=new URL(route.request().url()).pathname.slice(1)
    if (!file) return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Projection check</title>'})
    if (!['three.core.js','three.module.js'].includes(file)) return route.abort()
    return route.fulfill({contentType:'text/javascript',path:resolve('node_modules/three/build',file)})
  })
  await page.goto('http://127.0.0.1/')
  const result=await page.evaluate(async checks=>{
    const {PerspectiveCamera, Vector3, Quaternion}=await import('/three.module.js')
    let visible=0,poses=0,worstPixels=0,worstMetres=0,worstAngle=0
    let at
    for (const {view,time,u,points} of checks) {
      const cam=new PerspectiveCamera(view.fov,16/9,.001,100)
      cam.position.fromArray(view.eye)
      cam.lookAt(...view.target)
      cam.updateMatrixWorld()
      for (const {key,point,a,b} of points) {
        const pos=new Vector3().fromArray(a).lerp(new Vector3().fromArray(b),u)
        const err=pos.distanceTo(new Vector3().fromArray(point))
        worstMetres=Math.max(err,worstMetres)
        poses++
        if (point.length>=10) {
          const qa=new Quaternion().fromArray(a,3).normalize()
          const qb=new Quaternion().fromArray(b,3).normalize()
          const angle=qa.slerp(qb,u).angleTo(new Quaternion().fromArray(point,6).normalize())
          worstAngle=Math.max(worstAngle,angle)
        }
        const {x,y,z}=pos.project(cam)
        if (Math.abs(x)>1 || Math.abs(y)>1 || Math.abs(z)>1) continue
        visible++
        const pixels=Math.hypot((x*.5+.5-point[3])*1920,(.5-y*.5-point[4])*1080)
        if (pixels>worstPixels) {worstPixels=pixels; at={time,key}}
      }
    }
    return {poses,visible,worstPixels,worstMetres,worstAngle,at}
  },checks)
  console.log(JSON.stringify({browser:browser.version(),frames:checks.length,anchors:anchors.size,...result},null,2))
  if (!result.visible || result.worstPixels>1 || result.worstMetres>.00001 || result.worstAngle>.00002)
    throw Error('Projection or pose tolerance exceeded.')
} finally { await browser.close() }
