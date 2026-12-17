import * as T from 'three/webgpu'
import { openFile } from '../src/documents/format'
import { dress,dressThumbnail } from '../src/art/studio'
import { Sculpture } from '../src/viewport/sculpture'
import type { View } from '../src/model'

async function studio(bytes:string,width:number,fullSet=false,aspect=16/9){
  const take=await openFile(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))]))
  if(!('samples' in take)) throw Error('Expected recording')
  const renderer=new T.WebGPURenderer({antialias:true})
  await renderer.init()
  renderer.setSize(width,Math.round(width/aspect),false)
  const scene=new T.Scene()
  scene.background=new T.Color(0x756e66)
  if(fullSet)await dress(scene,take.machine.space,renderer)
  else dressThumbnail(scene,renderer)
  const camera=new T.PerspectiveCamera(26,aspect,.0001,100)
  const model=new Sculpture()
  model.update(take.machine.parts,[])
  scene.add(model.root)
  return ({time,eye,target,fov,only}:View & {time:number,only?:string[]})=>{
    model.sample(take,time)
    for(const g of model.root.children) g.visible=!only || only.includes(g.userData.part)
    camera.fov=fov
    // Match Stage depth precision for small inlays and wide establishing views.
    camera.near=Math.max(.00015,new T.Vector3(...eye).distanceTo(new T.Vector3(...target))/1300)
    camera.updateProjectionMatrix()
    camera.position.set(...eye)
    camera.lookAt(...target)
    renderer.render(scene,camera)
    return renderer.domElement.toDataURL('image/png').split(',')[1]
  }
}

Object.assign(window,{studio})
