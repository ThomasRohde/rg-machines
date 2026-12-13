// Project a local point from the same validated take as the renderer.
// The exercise deliberately avoids the workers' own projection functions.
import {readFileSync, statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {PerspectiveCamera, Vector3, Quaternion} from 'three'
import {readMovie} from '../src/documents/movie.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {viewAt} from '../src/cinema/filmPlan.ts'
import {compileScene} from '../renderer/scene.ts'

const [input,digest,frequency]=process.argv.slice(2)
const rate=Number(frequency)
if (!Number.isInteger(rate) || rate<1 || rate>240 || statSync(input).size>MAX_FILM)
  throw Error('Expected an RG Film, its SHA-256 and the capture rate')
const bytes=readFileSync(input)
if (createHash('sha256').update(bytes).digest('hex')!==digest) throw Error('Different movie bytes')
const {take,shots,choices}=await readMovie(bytes)
const scene=compileScene(take)
const stride=take.keys.length*7
const plan=JSON.parse(readFileSync(0,'utf8'))
const project=(camera,v)=>{
  const p=v.clone().project(camera)
  if (Math.abs(p.z)>1) throw Error('Landmark behind camera')
  return [.5+.5*p.x,.5-.5*p.y]
}
const tracks=plan.map(([title,first,last,key,tag])=>{
  const obj=scene.objects.find(o=>o.key===key)
  if (obj?.index==null || !Number.isInteger(first) || !Number.isInteger(last) ||
      first<0 || first>=last || last-first>=48 || last*choices.speed/rate>scene.duration)
    throw Error('Invalid tracking window for '+key)
  const offset=tag?obj.shapes.find(s=>s.tag===tag)?.pos:[0,0,0]
  if (!offset) throw Error('Missing local point on '+key)
  const frames=[]
  for(let i=first;i<=last;i++){
    const time=i*choices.speed/rate
    const cut=shots.findLast(s=>time>=s.t).t
    if(frames.length && frames[0].cut!==cut) throw Error('Tracking window crosses a cut')
    const view=viewAt(shots,time)
    const cam=new PerspectiveCamera(view.fov,16/9,.001,100)
    cam.position.fromArray(view.eye)
    cam.lookAt(...view.target)
    cam.updateMatrixWorld()
    const phase=time*take.fps, u=phase-Math.floor(phase)
    const a=Math.floor(phase)*stride+obj.index*7
    const b=Math.ceil(phase)*stride+obj.index*7
    const pos=new Vector3().fromArray(take.samples,a).lerp(new Vector3().fromArray(take.samples,b),u)
    const q=new Quaternion().fromArray(take.samples,a+3).normalize().slerp(
        new Quaternion().fromArray(take.samples,b+3).normalize(),u)
    const tracked=new Vector3().fromArray(offset).applyQuaternion(q).add(pos)
    const anchor=project(cam,tracked)
    if(!anchor.every(x=>x>=0&&x<=1)) throw Error('Point outside frame '+i+' on '+key)
    frames.push({index:i,time,cut,root:project(cam,pos),anchor})
  }
  return {title,key,offset,frames}
})
console.log(JSON.stringify(tracks))
