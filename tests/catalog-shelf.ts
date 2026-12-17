import {Box3,Frustum,PerspectiveCamera,InstancedMesh,Matrix4,Mesh,Vector3} from 'three/webgpu'
import {roomFloor} from '../src/physics/surfaces'
import {direction,photographView} from './catalog-view'
import {catalog,families} from '../src/catalog/inventory'
import {choiceId,dimensions} from '../src/catalog/catalog'
import {machine} from '../src/collection/tools'
import {machineFrom,download} from '../src/documents/format'
import {minimumOriginY,placementProblem} from '../src/documents/placement'
import {makeFilm} from '../src/documents/movie'
import {playbackPoses} from '../src/documents/recording'
import {viewAt,type FilmShot} from '../src/cinema/filmPlan'
import {simulate} from '../src/physics/simulate'
import {Sculpture} from '../src/viewport/sculpture'
import type {Part} from '../src/model'

const stock=families.flatMap(f=>f.variants.flatMap(v=>f.finishes.map(finish=>{
  const choice=catalog.choose(f.id,v.id,finish)
  return {choice,key:choiceId(choice),title:f.name,variant:v.label,category:f.category}
})))

// Interleave the choices so a whole bench never consists of e.g. tall
// stands or wide rows of dominoes. Keep the actual mounts in the room.
export const count=Math.ceil(stock.length/9)
export function shelf(index:number){
  const cases=stock.filter((_,i)=>i%count===index)
  if(!cases.length)throw Error('Empty shelf')
  const samples=cases.map(({choice})=>catalog.sample(choice))
  // Give the widest pieces the longest sight line. A loop's listed
  // diameter excludes the approach and the run out.
  const span=samples.map(p=>Math.max(p.height,p.kind==='loop'?p.length*4:p.length,p.width))
  const centre=span.indexOf(Math.max(...span))
  const parts:Part[]=samples.map((part,i)=>{
    const slot=i===centre?4:i===4?centre:i
    const x=(slot%3-1)*2.443,z=(Math.floor(slot/3)-1)*1.96+roomFloor.pos[2]
    const y=minimumOriginY('room',part)
    return {...part,id:'part'+(index+i*count),pos:[x,y===0?0:y,z]}
  })
  const error=placementProblem(parts,undefined,'room')
  if(error)throw Error('Shelf '+index+' '+error)
  return {cases,design:machineFrom(machine('Shelf '+(index+1),parts,1,'room'))}
}

const fov=16

// The comparison uses a bare workshop. Perspective can carry the far
// edge off the boards, so trace each corner to its actual floor hit.
export function onDeck(lens:PerspectiveCamera){
  const origin=lens.position
  for(const x of [-1,1])for(const y of [-1,1]){
    const ray=new Vector3(x,y,.5).unproject(lens).sub(origin)
    if(ray.y>=0)return false
    const hit=origin.clone().addScaledVector(ray,-origin.y/ray.y)
    if(Math.abs(hit.x-roomFloor.pos[0])>roomFloor.size[0]/2-.025||
       Math.abs(hit.z-roomFloor.pos[2])>roomFloor.size[2]/2-.025)return false
  }
  return true
}

// In the workers every other part is still present. Raise the lens
// if even a corner of another assembly enters the picture.
function isolate(model:Sculpture,{id,kind,length,pos}:Part,side:number){
  const neighbours:Box3[]=[]
  for(const g of model.root.children)if(g.userData.part!==id){
    const box=new Box3()
    g.traverseVisible(mesh=>{
      if(!(mesh instanceof Mesh))return
      if(mesh instanceof InstancedMesh)mesh.computeBoundingBox()
      else mesh.geometry.computeBoundingBox()
      const local=mesh instanceof InstancedMesh?mesh.boundingBox:mesh.geometry.boundingBox
      if(local)box.union(local.clone().applyMatrix4(mesh.matrixWorld))
    })
    if(!box.isEmpty())neighbours.push(box)
  }
  const lens=new PerspectiveCamera(fov+1,16/9,.0001,100)
  // Photograph the long polished bar with one broad face reflecting
  // the studio's left panel. Keep its opposite face in raking light.
  const [a,b,c]=kind==='chime'?[pos[0]+4.4,2.1,Math.max(.25,Math.abs(pos[2]-.12))]
    :kind==='ladder'?[2.67,1.46,1]:direction[kind]??[.66,.59,1]
  const along=kind==='chime'&&pos[2]<.12?-side:side
  const bearing=a/c
  const pitches=new Set([Math.max(b/c,.44),.59,.69,.803,.935,1.054,1.18,1.32,1.45,1.61,1.78,2.4,3.2,4.1])
  const yaws=new Set([bearing,.66,.38,-.55,1.15,-1,.204,-.204])
  for(const pitch of pitches)for(const yaw of yaws){
    const view=photographView(model.root,id,[side*yaw,pitch,along],16/9,fov,.88)
    lens.position.fromArray(view.eye)
    lens.lookAt(...view.target)
    lens.updateMatrixWorld()
    if(!onDeck(lens))continue
    // Focus on the grain of a ball instead of the centre of its core.
    if(kind==='marble'||kind==='pingpong')view.focus-=length*.37
    const frustum=new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse))
    if(neighbours.every(box=>!frustum.intersectsBox(box)))return view
  }
  throw Error('Obstructed shelf view of '+kind+' '+id+' '+side)
}

async function expose(index:number){
  const {cases,design}=shelf(index)
  const preview=await simulate(design)
  const take=playbackPoses(preview),model=new Sculpture()
  try{
    model.update(take.machine.parts,[])
    const shots:FilmShot[]=[],rows=[]
    const fps=cases.length*2
    for(const side of [1,-1])for(const [i,p] of take.machine.parts.entries()){
      const n=shots.length,at=n/fps
      model.sample(take,at)
      model.root.updateMatrixWorld(true)
      const view=isolate(model,p,side)
      const label=cases[i].key
      shots.push({t:n?(n-.5)/fps:0,end:n+1===fps?1:(n+.5)/fps,fov,label,frames:[view]})
      rows.push({...cases[i],id:p.id,kind:p.kind,dimensions:dimensions(p),frame:n,at,side})
    }
    const film=await makeFilm(preview,{camera:'Director',speed:1,scenery:false,muted:true,
      shots,view:t=>viewAt(shots,t)})
    download(film,'shelf-'+index+'.rgfilm')
    return rows
  }finally{model.dispose()}
}
if(typeof window!=='undefined')Object.assign(window,{expose,shelf,shelves:count,inventory:stock.map(s=>s.key)})
