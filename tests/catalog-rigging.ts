import { Quaternion,Vector3 } from 'three/webgpu'
import type { Eyelet,Part,Take } from '../src/model'
import { bodies } from '../src/physics/layout'
import { basketStock } from '../src/props/wire-layout'

/** Rigid transforms of the eyes and load in the sheave frame at the
 * actual recording rate, independent of the workshop drawing code. */
export function poses(t:Take,p:Part,step:number){
  const inv=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-p.yaw)
  const base=new Vector3(...p.pos)
  const at=(key:string)=>{
    const i=t.keys.indexOf(key)
    if(i<0)throw Error('Missing load '+key)
    const n=(t.keys.length*step+i)*7
    return {
      position:new Vector3().fromArray(t.samples,n).sub(base).applyQuaternion(inv),
      rotation:new Quaternion().fromArray(t.samples,n+3).premultiply(inv),
    }
  }
  const eye=(e:Eyelet)=>{
    const {position,rotation}=at(e.part+':'+e.body)
    return {end:new Vector3(...e.local).applyQuaternion(rotation).add(position),
      up:new Vector3(0,1,0).applyQuaternion(rotation)}
  }
  return {at,eye}
}

/** Support of each turned cylinder on the normal of a moving basket
 * floor. A collision signal alone cannot detect a weight protruding
 * through the bottom of the carrier. */
export function cargoFloor(t:Take,b:Part,load:Part){
  const stock=bodies(load)[0].shapes
  let worst=Infinity
  const floor=basketStock(b).base-b.height*.5
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const {at}=poses(t,b,i)
    const a=at(b.id+':0'),m=at(load.id+':0')
    const inv=a.rotation.invert()
    const spin=m.rotation.premultiply(inv)
    const y=m.position.sub(a.position).applyQuaternion(inv).y
    const axis=new Vector3(0,1,0).applyQuaternion(spin)
    for(const {pos,size:[d,h]} of stock){
      const base=y+axis.y*pos[1]-.5*(Math.abs(axis.y)*h+Math.hypot(axis.x,axis.z)*d)
      worst=Math.min(worst,base-floor)
    }
  }
  return worst
}
