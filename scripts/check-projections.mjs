// Compare the evaluated Blender camera and rigid-body centres to actual browser
// Three.js projection. Requests are fulfilled from the local checkout only.
import { chromium } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { readMovie } from '../src/documents/movie.ts'
import { viewAt } from '../src/cinema/filmPlan.ts'

const [input,...dirs]=process.argv.slice(2)
if (!dirs.length) throw Error('Usage: node scripts/check-projections.mjs film.rgfilm JOB_DIRECTORY ...')
const bytes=readFileSync(input)
const {take,shots,choices}=await readMovie(bytes)
const digest=createHash('sha256').update(bytes).digest('hex')
const checks=[]
for (const dir of dirs) {
  const {id,spec}=JSON.parse(readFileSync(join(dir,'job.json'),'utf8'))
  if (spec.input!==digest) throw Error('Different source in '+dir)
  const receipts=join(dir,'receipts')
  for (const name of readdirSync(receipts).filter(f=>/^\d{6}\.json$/.test(f))) {
    const frame=JSON.parse(readFileSync(join(receipts,name),'utf8'))
    const {index,projection}=frame
    const keys=take.keys.slice(0,32)
    if (!Number.isInteger(index) || name!==String(index).padStart(6,'0')+'.json' ||
        Object.keys(projection).length!==keys.length || keys.some(k=>{
          const p=projection[k]
          return !Array.isArray(p) || ![6,10].includes(p.length) || !p.every(Number.isFinite)
        })) throw Error('Missing or invalid projected points in '+name)
    const time=spec.settings.at ?? index*choices.speed/spec.settings.rate
    const cut=shots.findLast(s=>time>=s.t)
    if (frame.id!==id || time>take.duration || time!==frame.time || frame.cut!==cut.t)
      throw Error('Wrong time or edit in '+name)
    const tick=Math.min(take.duration*take.fps,time*take.fps)
    const stride=take.keys.length*7
    const pose=(i,k)=>Array.from(take.samples.subarray(i*stride+k,i*stride+k+7))
    checks.push({view:viewAt(shots,time),time,u:tick-Math.floor(tick),
      points:Object.entries(frame.projection).map(([key,point])=>{
        const k=take.keys.indexOf(key)*7
        if (k<0) throw Error('Missing body '+key)
        return {key,point,a:pose(Math.floor(tick),k),b:pose(Math.ceil(tick),k)}
      })})
  }
}

const browser=await chromium.launch({channel:process.env.RG_BROWSER || 'chrome',headless:true})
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
  console.log(JSON.stringify({browser:browser.version(),frames:checks.length,...result},null,2))
  if (!result.visible || result.worstPixels>1 || result.worstMetres>.00001 || result.worstAngle>.00002)
    throw Error('Projection or pose tolerance exceeded.')
} finally { await browser.close() }
