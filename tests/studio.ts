// Authoring tool, served only from the development checkout.
import * as T from 'three/webgpu'
import { catalog } from '../src/catalog/inventory'
import { choiceId } from '../src/catalog/catalog'
import { Sculpture, snapshot } from '../src/viewport/sculpture'
import { direction, photographView } from './catalog-view'
import { dressThumbnail } from '../src/art/studio'

// Check the finished transparent photo. A bounding box can pass while a
// shader, a disappearing detail or a stale pose still spoils the picture.
async function checkPhoto(id:string,source:string,context:CanvasRenderingContext2D){
  const image=new Image()
  image.src=source
  await image.decode()
  const {naturalWidth:w,naturalHeight:h}=image
  if(w!==432||h!==240)throw Error('Incorrect photo size for '+id)
  context.clearRect(0,0,w,h)
  context.drawImage(image,0,0)
  const pixels=context.getImageData(0,0,w,h).data
  let left=w,right=-1,top=h,bottom=-1
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]>16){
    const x=(i>>2)%w,y=Math.floor((i>>2)/w)
    left=Math.min(left,x)
    right=Math.max(right,x)
    top=Math.min(top,y)
    bottom=Math.max(bottom,y)
  }
  if(Math.min(left,top,w-1-right,h-1-bottom)<6)throw Error('Clipped photo of '+id)
  const fill=Math.max((right+1-left)/w,(bottom+1-top)/h)
  if(fill<.83||fill>.94)throw Error('Bad photo framing for '+id+' ('+fill+')')
}

async function photograph(target:string) {
  const canvas=document.createElement('canvas')
  canvas.width=432
  canvas.height=240
  const context=canvas.getContext('2d',{willReadFrequently:true})!
  const renderer=new T.WebGPURenderer({alpha:true,antialias:true})
  await renderer.init()
  renderer.setSize(756,420,false)
  renderer.setClearColor(0,0)
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(26,1.8,.0001,30)
  const remove=dressThumbnail(scene,renderer)
  const model=new Sculpture()
  scene.add(model.root)
  const images:Record<string,string>={}
  try {
    for (const f of catalog.families) for (const v of f.variants) for (const finish of f.finishes) {
      const key=[f.id,v.id,finish].join('/')
      if (target && !target.split(',').some(id=>key===id || key.startsWith(id+'/'))) continue
      const item=catalog.choose(f.id,v.id,finish)
      const part=catalog.sample(item)
      model.update([part],[])
      model.root.updateMatrixWorld(true)
      const view=photographView(model.root,part.id,direction[part.kind]??[.21,.32,1],1.8,22)
      camera.position.set(...view.eye)
      // Keep sub-millimetre lettering legible even on a room-size marquee.
      camera.near=Math.max(.0001,camera.position.distanceTo(new T.Vector3(...view.target))/80)
      camera.fov=22
      camera.updateProjectionMatrix()
      camera.lookAt(...view.target)
      renderer.render(scene,camera)
      const image=snapshot(renderer,432,240,true)
      await checkPhoto(key,image,context)
      images[choiceId(item).replaceAll('/','_')]=image
    }
    return images
  } finally { model.dispose(); remove(); renderer.dispose() }
}
Object.assign(window,{photograph})
