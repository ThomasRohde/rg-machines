import { expect,it } from 'vitest'
import { Vector3 } from 'three/webgpu'
import type { Part,Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { breakfastIsServed } from '../src/collection/breakfast'
import { connection } from '../src/documents/placement'
import { bodies } from '../src/physics/layout'
import { servingSpoon,slice,spoonStop } from '../src/props/kitchen'
import { carriageTop } from '../src/props/breakfast-layout'
import { replay } from './catalog-check'
import { travel } from './catalog-hinges'
import { poses } from './catalog-rigging'
import { movingGap,watertight } from './catalog-solids'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'

it.each([[.085,.234],[.416,.047],[.169,.121]])(
  'draws a closed %s by %s ladle through the shank and clears the table at a low setting',(length,width)=>{
    const p=part('ladle','p',[0,0,0],{width,length,height:length+width*.28})
    const s=servingSpoon(p)
    watertight(s)
    expect(s.finishes.size).toBe(4)
    const stop=spoonStop(p)
    expect(stop).toBeGreaterThan(0)
    let low=Infinity
    for(let i=0;i<s.vertices.length;i+=3){
      const x=Math.abs(s.vertices[i]),y=-s.vertices[i+1]
      const a=Math.min(stop,Math.atan2(x,y))
      low=Math.min(low,p.height-y*Math.cos(a)-x*Math.sin(a))
    }
    expect(low).toBeGreaterThan(.000098)
  })

/** Inspect the cut faces and entire rounded crust, independently of
 * convex hull contact. Work in the fixed housing's coordinate system. */
function clearance(t:Take,oven:Part,bread:Part,ladle?:Part){
  const vertices=slice(bread).rows.flatMap(r=>r.points.map(([u,v])=>[r.x,v,-u]))
  const walls=bodies(oven)[0].shapes
  let gap=Infinity,rise=0,slip=0,bite=Infinity,top=-Infinity
  const v=new Vector3(),u=new Vector3()
  const bowl=ladle&&servingSpoon(ladle)
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const {at}=poses(t,oven,i)
    const a=at(oven.id+':0'),b=at(bread.id+':0')
    const cup=ladle&&at(ladle.id+':0')
    cup?.rotation.invert()
    const {x,y,z}=a.position
    rise=Math.max(rise,y)
    slip=Math.max(slip,Math.hypot(x,z),a.rotation.angleTo(a.rotation.clone().identity()),
      .11*oven.height-y,y-.901*oven.height)
    top=Math.max(top,b.position.y)
    for(const pt of vertices){
      const {x:X,y:Y,z:Z}=v.fromArray(pt).applyQuaternion(b.rotation).add(b.position)
      gap=Math.min(gap,Y,Math.max(Math.abs(X)-oven.length*.183,Math.abs(Y-y)-oven.height*.025,Math.abs(Z)-oven.width*.3965))
      if(Y<oven.height)for(const {pos,size} of walls)
        gap=Math.min(gap,Math.max(Math.abs(X-pos[0])-size[0]/2,Math.abs(Y-pos[1])-size[1]/2,Math.abs(Z-pos[2])-size[2]/2))
      if(cup&&ladle&&bowl){
        u.copy(v).sub(cup.position).applyQuaternion(cup.rotation)
        const r=Math.hypot(u.x,u.z)
        if(r>.5*ladle.width||u.y< -ladle.length-.276*ladle.width||u.y> -ladle.length+.008*ladle.width)continue
        let r0=0,y0=bowl.vertices[1]
        // Read off the actual triangles' lower meridian at this radius.
        for(let j=3;j<bowl.vertices.length;j+=3*bowl.steps){
          const r1=bowl.vertices[j],y1=bowl.vertices[j+1]
          if(r<=r1){
            bite=Math.min(bite,y0+(r-r0)*(y1-y0)/(r1-r0)-u.y)
            break
          }
          r0=r1
          y0=y1
        }
      }
    }
  }
  expect(slip).toBeLessThan(1e-6)
  expect(gap).toBeGreaterThan(-.00011)
  if(ladle){
    expect(bite).toBeLessThan(.0003)
    expect(bite).toBeGreaterThan(-.00012)
  }
  return {rise,top}
}

it('keeps the pin fixed during a glancing strike inside the bowl',async()=>{
  const p=part('ladle','p',[0,0,0],{material:'brass',mass:.015,width:.125})
  const ball=part('marble','w',[.029,.392,.016],{length:.024,mass:.046})
  const {take}=await replay(machine('First scoop',[p,ball],2))
  const gap=movingGap(take,p,ball,servingSpoon(p))
  expect(gap).toBeLessThan(.0001)
  expect(gap).toBeGreaterThan(-.00005)
  const {drift,hi,lo}=travel(take,p.id)
  expect(drift).toBeLessThan(.000001)
  expect(hi-lo).toBeGreaterThan(.2)
},20000)

it('keeps two six-turn springs seated in the well and moving plate at both stops',async()=>{
  const p=part('toaster','p',[0,0,0],{height:.155,mass:.004,tune:{rate:170}})
  const {take,flex,moving}=await replay(machine('Empty',[p],2))
  expect(moving).toHaveLength(2)
  expect(flex).toHaveLength(8)
  const h=p.height,r=Math.min(.0033*h,.009*p.length,.008*p.width)
  for(const [j,lift] of [[2,carriageTop(p)-.025*h],[4,take.samples[take.samples.length-6]]]){
    for(const stock of flex.slice(j,j+2)){
      const y=(ring:number)=>{
        let total=0
        for(let k=0;k<8;k++)total+=stock[(ring*8+k)*8+1]
        return total/8
      }
      expect(y(0)).toBeCloseTo(.019*h-r,6)
      expect(y(216)).toBeCloseTo(lift-.025*h+r,6)
      expect(y(36)-y(0)).toBeGreaterThan(2*r)
    }
  }
  expect(take.hits.filter(h=>h.type==='signal')).toHaveLength(1)
},20000)

it.each(['light','dark','weak'])('carries and releases the %s slice without clipping the slot',async kind=>{
  const heavy=kind==='dark',weak=kind==='weak'
  const p=part('toaster','p',[0,0,0],weak?{material:'ivory',tune:{rate:5,preload:42},yaw:.33}:
    heavy?{height:.149,length:.089,width:.137,material:'ivory',mass:.033,tune:{rate:113}}:{tune:{rate:79}})
  const w=part('toast','w',[0,carriageTop(p)+.0001,0],{yaw:p.yaw,...(weak?{length:.022,mass:.044,material:'walnut'}:
    heavy?{length:.0348,mass:.086,width:.111,material:'walnut'}:{})})
  expect(connection(w,p)?.problem).toBeUndefined()
  const {take,preview}=await replay(machine(kind,[p,w],2))
  const {rise,top}=clearance(take,p,w)
  if(weak){
    expect(top).toBeLessThan(p.height)
    expect(take.hits.some(h=>h.type==='signal')).toBe(false)
    return
  }
  expect(.901*p.height-rise).toBeLessThan(.0001)
  expect(top).toBeGreaterThan(.36)
  const r=Math.hypot(w.length,w.height,w.width)*.5
  let margin=Infinity
  for(let i=0;i<=take.fps*take.duration;i++){
    const {position}=poses(take,p,i).at(w.id+':0')
    const view=direct(preview,i/take.fps,16/9)
    const {x,y,scale}=project(view,position.toArray(),16/9)
    margin=Math.min(margin,Math.min(x,1-x)*16/9-r*scale,Math.min(y,1-y)-r*scale)
  }
  expect(margin).toBeGreaterThan(0)
},30000)

it('transfers the push through the slice and moving bowl, then catches the egg',async()=>{
  const m=breakfastIsServed()
  const {take,preview}=await replay(m)
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['toaster','ladle','lid','egg','mug'])
  const [oven,bread,ladle]=m.parts
  clearance(take,oven,bread,ladle)
  expect(travel(take,ladle.id).drift).toBeLessThan(1e-6)
  const view=direct(preview,.06,16/9)
  const axis=new Vector3(...view.eye).sub(new Vector3(...view.target)).normalize()
  expect(axis.y).toBeLessThan(.34)
},30000)

it('keeps the bowl in the second shot on both sides of the pivot',async()=>{
  const spoon=part('ladle','p',[0,0,0],{height:.337,length:.168,mass:.025,width:.118})
  const oven=part('toaster','t',[.031,0,0],{width:.129})
  const toast=part('toast','w',[.031,.026452,0])
  const {take,preview}=await replay(machine('Opposite swing',[spoon,oven,toast],2))
  clearance(take,oven,toast,spoon)
  let margin=Infinity
  for(let i=0;i<take.duration*take.fps;i++){
    const {position,rotation}=poses(take,spoon,i).at('p:0')
    const centre=new Vector3(0,-spoon.length,0).applyQuaternion(rotation).add(position)
    const {x,y,scale}=project(direct(preview,i/take.fps,16/9),centre.toArray(),16/9)
    margin=Math.min(margin,Math.min(x,1-x)*16/9-spoon.width*.5*scale,Math.min(y,1-y)-spoon.width*.5*scale)
  }
  expect(margin).toBeGreaterThan(0)
},30000)
