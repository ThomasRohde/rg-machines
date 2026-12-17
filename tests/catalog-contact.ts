import { Quaternion, Triangle, Vector3 } from 'three/webgpu'
import { workshopMeshes } from '../renderer/mesh.ts'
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

/** Closest surface of the actual animated mesh in a small range of a
 * recorded take. Works on subdivided samples for between-tick checks. */
export function flexGap(take:Take,p:Part,ball:Part,from:number,to:number){
  const k=take.keys.indexOf(ball.id+':0')
  if(k<0)throw Error('Missing marble')
  const times=Array.from({length:to-from+1},(_,i)=>(i+from)/take.fps)
  const indices:Uint32Array[]=[],frames:Float32Array[]=[]
  const sections=workshopMeshes(take,new Set([p.id]),times,(type,data)=>{
    if(type==='mesh'&&data instanceof Uint32Array)indices.push(data)
    if(type==='flex')frames.push(data as Float32Array)
  })
  const layers=Array.from(sections.values()).flat().flatMap((s,i)=>s.flex?[indices[i]]:[])
  if(!layers.length||frames.length!==layers.length*times.length)
    throw Error('Expected animated geometry')
  const point=new Vector3(),nearest=new Vector3(),tri=new Triangle()
  let gap=Infinity
  for(let f=0;f<times.length;f++){
    point.fromArray(take.samples,7*((from+f)*take.keys.length+k))
    for(const [i,t] of layers.entries()){
      const v=frames[f*layers.length+i]
      for(let j=0;j<t.length;j+=3){
        tri.a.fromArray(v,t[j]*8)
        tri.b.fromArray(v,t[j+1]*8)
        tri.c.fromArray(v,t[j+2]*8)
        gap=Math.min(gap,tri.closestPointToPoint(point,nearest).distanceTo(point)-ball.length*.5)
      }
    }
  }
  return gap
}
