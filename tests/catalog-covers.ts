import * as T from 'three/webgpu'
import {scenes} from '../src/collection'
import {playbackPoses} from '../src/documents/recording'
import {simulate} from '../src/physics/simulate'
import {dress} from '../src/art/studio'
import {Sculpture,snapshot} from '../src/viewport/sculpture'
import {photographView} from './catalog-view'

// Seconds into the recorded machine, viewing direction and fraction
// of the frame to fill. Reuse the studio's triangle bounds so even
// slim uprights and the top of a gantry stay inside the picture.
export const coversBySlug:Record<string,[number,number,number,number,number]>={
  wish:[1.186,0.18,0.427,1,0.82],
  pencil:[0.18,-0.352,0.426,1,0.84],
  turns:[1.158,0.407,0.275,1,0.82],
  wire:[0.342,0.516,0.453,1,0.829],
  breakfast:[0.09,0.55,0.49,1,0.842],
  clock:[0.967,0.466,0.49,1,0.827],
  wind:[0.14,0.456,0.471,1,0.83],
  music:[0.19,-0.449,0.494,1,0.847],
  water:[0.579,0.39,0.336,1,0.827],
  toy:[0.38,-0.455,0.358,1,0.866],
  power:[0.36,-0.355,0.459,1,0.829],
  curtain:[9.33,0.183,0.263,1,0.879],
}

async function covers(selected:string[]){
  const renderer=new T.WebGPURenderer({antialias:true})
  await renderer.init()
  renderer.setSize(1728,864,false)
  const camera=new T.PerspectiveCamera(28,2,.0001,100)
  const images:Record<string,string>={}
  try{
    for(const {slug,build}of scenes){
      if(selected.length&&!selected.includes(slug))continue
      const [time,a,b,c,fill]=coversBySlug[slug]
      const scene=new T.Scene()
      const take=playbackPoses(await simulate(build()))
      if(!(time>=0&&time<=take.duration))throw Error('Missing frame for '+slug)
      const model=new Sculpture()
      const remove=await dress(scene,take.machine.space,renderer)
      try{
        model.update(take.machine.parts,[])
        scene.add(model.root)
        model.sample(take,time)
        model.root.updateMatrixWorld(true)
        const view=photographView(model.root,undefined,[a,b,c],camera.aspect,camera.fov,fill)
        camera.position.set(...view.eye)
        camera.lookAt(...view.target)
        camera.near=Math.max(.00015,view.focus/1300)
        camera.updateProjectionMatrix()
        renderer.render(scene,camera)
        images[slug]=snapshot(renderer,864,432)
      }finally{model.dispose();remove()}
    }
  }finally{renderer.dispose()}
  return images
}
if(typeof window!=='undefined')Object.assign(window,{covers})
