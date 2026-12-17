import { expect } from 'vitest'
import { Quaternion,Vector3 } from 'three/webgpu'
import type { BodySpec,Take } from '../src/model'
import { bodies } from '../src/physics/layout'

/** In the rest frame, measure twist around the authored axle. Report
 * anchor drift and excursion in SI units, including every solver step. */
export function travel(t:Take,id:string,index=0) {
  const part=t.machine.parts.find(p=>p.id===id)!
  const key=id+':'+index,k=t.keys.indexOf(key)
  const b=bodies(part).find(b=>b.key===key)!
  expect(k).toBeGreaterThanOrEqual(0)
  const base=new Quaternion(...b.rot).invert()
  const origin=new Vector3(...b.pos)
  const q=new Quaternion(),v=new Vector3()
  const track=t.solverSamples??t.samples
  const samples:number[]=[]
  let drift=0
  for(let i=k*7;i<track.length;i+=7*t.keys.length){
    const angle=relativeAngle(q.fromArray(track,i+3).multiply(base),b)
    samples.push(angle)
    drift=Math.max(drift,v.fromArray(track,i).distanceTo(origin))
  }
  return {samples,drift,lo:Math.min(...samples),hi:Math.max(...samples),last:samples.at(-1)!}
}

function relativeAngle(q:Quaternion,b:BodySpec){
  const [x,y,z]=b.hinge!.axis
  const a=2*Math.atan2(x*q.x+y*q.y+z*q.z,q.w)
  const [lo,hi]=b.hinge!.limits??[0,0]
  const mid=(lo+hi)/2
  return mid+Math.atan2(Math.sin(a-mid),Math.cos(a-mid))
}
