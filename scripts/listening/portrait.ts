// Capture the real workshop at a selected moment in each recording. These
// are inexpensive listening cues, separate from the desktop movie renders.
import * as T from 'three/webgpu'
import { dress } from '../../src/art/studio'
import { Sculpture, snapshot } from '../../src/viewport/sculpture'
import { openFile } from '../../src/documents/format'
import { readMovie } from '../../src/documents/movie'
import { viewAt } from '../../src/cinema/filmPlan'
import { direct } from '../../src/cinema/director'
import type { View } from '../../src/model'

const width=1152, height=648
const renderer=new T.WebGPURenderer({antialias:true,powerPreference:'high-performance'})
const scene=new T.Scene()
const model=new Sculpture()
const camera=new T.PerspectiveCamera(26,width/height,.0001,100)
let space:'room'|'table'|undefined
let clean:(()=>void)|undefined
const ready=renderer.init().then(()=>{
  renderer.setSize(width,height,false)
  scene.add(model.root)
})

async function portrait({input,frame,view,movie}:{input:string,frame:number,view?:View,movie:boolean}) {
  await ready
  const bytes=Uint8Array.from(atob(input),c=>c.charCodeAt(0))
  const film=movie?await readMovie(bytes):undefined
  const take=film?.take??await openFile(new Blob([bytes]))
  if(!('samples' in take)) throw Error('Expected recording')
  if(space!==take.machine.space) {
    clean?.()
    space=take.machine.space
    clean=await dress(scene,space,renderer)
  }
  model.update(take.machine.parts,[])
  model.sample(take,frame)
  const {eye,target,fov}=view??(film?viewAt(film.shots,frame):direct(take,frame,width/height))
  for (const o of scene.children) if (o.userData.scenery) o.visible=eye[2]>(space==='room'?-2.35:-.46)
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.position.set(...eye)
  camera.lookAt(...target)
  await new Promise(requestAnimationFrame)
  await renderer.compileAsync(scene,camera)
  renderer.render(scene,camera)
  return snapshot(renderer,width,height).split(',')[1]
}

Object.assign(window,{portrait})
