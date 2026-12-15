import { Quaternion, Vector3 } from 'three/webgpu'
import type { BodySpec,Part,Shape,Take } from '../src/model.ts'

/** Minimum signed gap between a recorded ball and the analytic stock,
 * including local shape rotations, independently of the contact solver. */
export function stockGap(t:Take,body:BodySpec,ball:Part,include:(s:Shape)=>boolean=()=>true){
  const pos=new Vector3(...body.pos),q=new Quaternion(...body.rot)
  const v=new Vector3(),local=new Vector3(),rotation=new Quaternion()
  const b=t.keys.indexOf(ball.id+':0'),k=t.keys.indexOf(body.key)
  if(b<0||k<0&&body.motion!=='fixed')throw Error('Missing stock or marble track')
  const track=t.solverSamples??t.samples
  const stride=t.keys.length*7
  let gap=Infinity,at=-1,tag:string|undefined
  const shapes=body.shapes.filter(include)
  for(let n=0;n<track.length;n+=stride){
    if(k>=0){
      q.fromArray(track,n+k*7+3)
      pos.fromArray(track,n+k*7)
    }
    v.fromArray(track,n+b*7).sub(pos).applyQuaternion(rotation.copy(q).invert())
    for(const shape of shapes){
      local.copy(v).sub(new Vector3(...shape.pos))
      if(shape.rot)local.applyQuaternion(rotation.set(...shape.rot).invert())
      const [x,y,z]=shape.size
      const d=shape.type==='box'?[Math.abs(local.x)-x*.5,Math.abs(local.y)-y*.5,Math.abs(local.z)-z*.5]
        :shape.type==='cylinder'?[Math.hypot(local.x,local.z)-x*.5,Math.abs(local.y)-y*.5]
        :[local.length()-x*.5]
      const signed=Math.hypot(...d.map(n=>Math.max(0,n)))+Math.min(0,Math.max(...d))-ball.length*.5
      if(signed<gap){
        gap=signed
        at=n/stride/(t.solverSamples?t.hz:t.fps)
        tag=shape.tag
      }
    }
  }
  return {gap,at,tag}
}
