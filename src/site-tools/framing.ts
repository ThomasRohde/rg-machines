import { Box3, Vector3 } from 'three/webgpu'
import type { Part, Take, V3, View } from '../model'
import { recordedBodies } from '../physics/layout'
import { pointAt, rotated, add, diff } from '../props/skin'
import { track } from './motion'
import { framing } from '../viewport/views'
import { volume } from '../documents/placement'

export function corners(box:Box3) {
  const points:V3[]=[]
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])
    for(const z of [box.min.z,box.max.z])points.push([x,y,z])
  return points
}

/** Conservative shape bounds at the playback time, including fixed fittings. */
export function extent(p:Part,take?:Take,t=0,bodyId?:string) {
  if(!take)return volume(p).aabb.clone()
  const box=new Box3(),v=new Vector3()
  const specs=recordedBodies(p,take).filter(b=>!bodyId||bodyId===b.key)
  if(!specs.length)throw new Error('Choose a bodyId from rg_get_state_at_time for '+p.id+'.')
  for(const b of specs){
    const {pos,rot}=take.keys.includes(b.key)?track(take,p.id,b.key).at(t):b
    if(!b.shapes.length)box.expandByPoint(v.set(...pos))
    for(const shape of b.shapes){
      const center=pointAt(pos,rot,shape.pos)
      const [x,y,z]=shape.size
      for(const i of [-.5,.5])for(const j of [-.5,.5])for(const k of [-.5,.5]){
        const corner:V3=[x*i,y*j,z*k]
        const d=rotated(shape.rot?rotated(corner,shape.rot):corner,rot)
        box.expandByPoint(v.set(...add(center,d)))
      }
    }
  }
  return box
}

export function closeUp(box:Box3,aspect:number,side='angled',fov=29) {
  if(box.isEmpty())throw new Error('Choose at least one visible part to frame.')
  const dir:V3=side==='front'?[0,.03,1]:side==='right'?[1,.12,0]:side==='above'?[0,1,.005]:[-.43,.34,1]
  return framing(box.clone().expandByScalar(.009),aspect,dir,fov,1.34)
}

export function follow(take:Take,p:Part,bodyId:string|undefined,at:number,aspect:number,view?:View) {
  const path=track(take,p.id,bodyId)
  const shot=view??closeUp(extent(p,take,at,path.key).expandByScalar(.056),aspect)
  const origin=path.at(at).pos
  return {bodyId:path.key,view:(time:number):View=>{
    const d=diff(path.at(time).pos,origin)
    return {eye:add(shot.eye,d),target:add(shot.target,d),fov:shot.fov}
  }}
}
