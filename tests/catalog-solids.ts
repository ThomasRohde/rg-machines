import { expect } from 'vitest'
import { Quaternion,Triangle,Vector3 } from 'three/webgpu'
import type { Part, Take } from '../src/model'

type Indexed={vertices:ArrayLike<number>,indices:ArrayLike<number>}

/** Every directed edge must have a unique mate on a second triangle. */
export function watertight({vertices:v,indices:t}:Indexed){
  const n=v.length/3,edges=new Set<number>()
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3()
  let volume=0,minArea=Infinity
  for(let i=0;i<t.length;i+=3){
    a.fromArray(v,t[i]*3)
    b.fromArray(v,t[i+1]*3)
    c.fromArray(v,t[i+2]*3)
    volume+=a.dot(normal.crossVectors(b,c))/6
    minArea=Math.min(minArea,normal.crossVectors(b.sub(a),c.sub(a)).length()/2)
    for(let k=0;k<3;k++)edges.add(t[i+k]*n+t[i+(k+1)%3])
  }
  expect(volume).toBeGreaterThan(0)
  expect(minArea).toBeGreaterThan(1e-14)
  expect(edges.size).toBe(t.length)
  for(const key of edges){
    const from=Math.floor(key/n),to=key%n
    if(!edges.has(to*n+from))throw Error('Missing return edge '+to+' to '+from)
  }
}

/** Subdivide poses the same way a viewer samples a film. Measure
 * clearances between solver ticks, including both end poses. */
export function subdivide(take:Take,ticks:number,steps:number):Take{
  const stride=7*take.keys.length,a=take.samples
  expect((ticks+1)*stride).toBeLessThanOrEqual(a.length)
  const samples=new Float32Array(stride*(steps*ticks+1))
  const p=new Vector3(),end=new Vector3(),r=new Quaternion(),next=new Quaternion()
  for(let i=0;i<ticks;i++)for(let j=0;j<stride;j+=7){
    const from=i*stride+j,to=from+stride
    end.fromArray(a,to)
    next.fromArray(a,to+3)
    for(let k=0;k<steps;k++){
      const index=(i*steps+k)*stride+j
      p.fromArray(a,from).lerp(end,k/steps).toArray(samples,index)
      r.fromArray(a,from+3).slerp(next,k/steps).toArray(samples,index+3)
    }
  }
  samples.set(a.subarray(ticks*stride,(ticks+1)*stride),ticks*stride*steps)
  return {...take,samples,fps:take.fps*steps,duration:ticks/take.fps,solverSamples:undefined}
}

/** Measure recorded marble contacts independently of the physics engine.
 * Shares no solver code and works with arbitrary yaw and placement. */
export function guideGap(take:Take,p:Part,ball:Part,{vertices:v,indices:t}:Indexed){
  const k=take.keys.indexOf(ball.id+':0')
  expect(k).toBeGreaterThanOrEqual(0)
  const r=ball.length/2,cos=Math.cos(p.yaw),sin=Math.sin(p.yaw)
  const centers:Vector3[]=[]
  for(let i=k*7;i<take.samples.length;i+=7*take.keys.length){
    const x=take.samples[i]-p.pos[0],z=take.samples[i+2]-p.pos[2]
    centers.push(new Vector3(x*cos-z*sin,take.samples[i+1]-p.pos[1],x*sin+z*cos))
  }
  return surfaceGap(centers,r,{vertices:v,indices:t})
}

/** Transform the full marble track into a moving shell's local frame. */
export function movingGap(take:Take,p:Part,ball:Part,shell:Indexed){
  const k=take.keys.indexOf(ball.id+':0'),j=take.keys.indexOf(p.id+':0'),a=take.samples
  expect(Math.min(j,k)).toBeGreaterThanOrEqual(0)
  const centers:Vector3[]=[]
  const origin=new Vector3(),rotation=new Quaternion()
  for(let i=0;i<a.length;i+=7*take.keys.length){
    const b=i+j*7
    const v=new Vector3().fromArray(a,i+k*7).sub(origin.fromArray(a,b))
    v.applyQuaternion(rotation.fromArray(a,b+3).invert())
    if(p.kind==='lid')v.applyAxisAngle(new Vector3(1,0,0),-p.angle)
    centers.push(v)
  }
  return surfaceGap(centers,ball.length*.5,shell)
}

function surfaceGap(centers:Vector3[],r:number,{vertices:v,indices:t}:Indexed){
  let clearance=Infinity
  const tri=new Triangle(),nearest=new Vector3()
  for(let i=0;i<t.length;i+=3){
    const a=tri.a.fromArray(v,t[i]*3),b=tri.b.fromArray(v,t[i+1]*3),c=tri.c.fromArray(v,t[i+2]*3)
    const lo=Math.min(a.y,b.y,c.y)-r-.001,hi=Math.max(a.y,b.y,c.y)+r+.001
    const left=Math.min(a.x,b.x,c.x)-r-.001,right=Math.max(a.x,b.x,c.x)+r+.001
    for(const q of centers){
      if(q.y<lo||q.y>hi||q.x<left||q.x>right)continue
      clearance=Math.min(clearance,tri.closestPointToPoint(q,nearest).distanceTo(q)-r)
    }
  }
  return clearance
}
