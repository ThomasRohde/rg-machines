import { expect,it } from 'vitest'
import { Quaternion,Vector3 } from 'three/webgpu'
import type { Part,Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { connection,placementProblem } from '../src/documents/placement'
import { checkedTake } from '../src/documents/format'
import { cupSectors,cupSections,porcelain,saucepan } from '../src/props/crockery'
import { speckled } from '../src/art/breakfast'
import { movingGap,watertight } from './catalog-solids'
import { replay } from './catalog-check'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { poses } from './catalog-rigging'

function floor(t:Take,p:Part,vertices:number[]){
  const normal=new Vector3(),tilt=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),p.angle)
  let low=Infinity
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const {position,rotation}=poses(t,p,i).at(p.id+':0')
    if(p.kind==='lid')rotation.multiply(tilt)
    const {x,y,z}=normal.set(0,1,0).applyQuaternion(rotation.invert())
    for(let j=0;j<vertices.length;j+=3)
      low=Math.min(low,position.y+x*vertices[j]+y*vertices[j+1]+z*vertices[j+2])
  }
  return low
}

it.each([[.0295,.1075,26],[.1475,.0215,26],[.059,.043,0]])(
  'keeps the inlaid spots on a closed %s by %s shell with taper %s',(length,height,taper)=>{
    const egg=part('egg','p',[0,0,0],{length,height,tune:{taper}})
    const s=speckled(egg),t=s.indices,v=s.vertices
    watertight(s)
    expect(s.finishes.size).toBe(2)
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3(),n=new Vector3()
    let min=1
    for(let j=0;j<t.length;j+=3){
      a.fromArray(v,t[j]*3)
      b.fromArray(v,t[j+1]*3).sub(a)
      c.fromArray(v,t[j+2]*3).sub(a)
      normal.set(0,0,0)
      for(let k=j;k<j+3;k++)normal.add(n.fromArray(s.normals,t[k]*3))
      min=Math.min(min,b.cross(c).normalize().dot(normal.normalize()))
    }
    expect(min).toBeGreaterThan(.85)
  })

it.each([[.054,.23],[.108,.092],[.27,.046]])('closes both ear roots on a %s by %s mug',(length,height)=>{
  const p=part('mug','p',[0,0,0],{length,height})
  const s=porcelain(p)
  watertight(s)
  expect(s.finishes.size).toBe(2)
  expect(cupSections(p).reduce((a,c)=>a+c.share,0)).toBeCloseTo(1,10)
  const half=Math.PI/cupSectors(p)
  expect(length*.444*(1-Math.cos(half))/2).toBeLessThan(.000073)
})

it('tests the complete footprint at a circular opening',()=>{
  const mug=part('mug','p',[0,0,0],{length:.067,yaw:1.28})
  for(const p of [part('egg','w',[0,0,0],{length:.04,height:.079}),
    part('ice','i',[0,0,0],{length:.047})])expect(connection(p,mug)?.problem).toContain('opening')
  expect(connection(part('egg','w',[0,0,0],{length:.053}),mug)?.problem).toBeUndefined()
})

it('rolls on the rim, topples dominoes and accepts only the two legitimate starting heights',async()=>{
  const p=part('lid','p',[0,0,0],{angle:1.425})
  const d=part('domino','d',[-.008,0,-.05],{yaw:Math.PI*.5,count:4})
  expect(placementProblem([p,d])).toBeUndefined()
  const {take,preview}=await replay(machine('Tilt',[p,d],2))
  const s=saucepan(p)
  watertight(s)
  expect(take.hits.some(h=>h.type==='signal'&&h.a==='p')).toBe(true)
  expect(take.hits.some(h=>h.type==='impact'&&h.a==='p'&&h.b==='d')).toBe(true)
  expect(floor(take,p,s.vertices)).toBeGreaterThan(-.000042)
  for(const time of [0,.5,.75,1,1.5,2]){
    const view=direct(preview,time,16/9)
    const {at}=poses(take,p,Math.round(time*take.fps))
    for(const key of ['p:0','d:0','d:3']){
      const f=project(view,at(key).position.toArray(),16/9)
      expect(Math.min(f.x,f.y,1-f.x,1-f.y)).toBeGreaterThan(.055)
    }
    expect(Math.abs(view.eye[0]-view.target[0])).toBeGreaterThan(.25)
  }
  const samples=preview.samples.slice()
  samples[1]=p.length*(Math.sin(p.angle)*.5+Math.cos(p.angle)*.044)
  expect(checkedTake(preview,samples).samples).toBe(samples)
  samples[1]+=.0002
  expect(()=>checkedTake(preview,samples)).toThrow(/Initial recorded pose/)
},20000)

it('keeps the inclined rim and a short egg above the table through every solver pose',async()=>{
  const p=part('lid','p',[.24,0,0],{angle:.518,material:'brass'})
  const e=part('egg','e',[-.24,0,0],{length:.03,height:.107,tune:{taper:26}})
  const {take}=await replay(machine('Edge',[p,e],1))
  expect(floor(take,p,saucepan(p).vertices)).toBeGreaterThan(-.000042)
  expect(floor(take,e,speckled(e).vertices)).toBeGreaterThan(-.000042)
},20000)

it('glances off a sloping lid instead of resting on the dome',async()=>{
  const p=part('lid','p',[0,0,0],{length:.175,angle:0,material:'brass'})
  const ball=part('marble','ball',[.038,.171,.011],{length:.021,mass:.055})
  const {take}=await replay(machine('Glancing blow',[p,ball],1))
  const gap=movingGap(take,p,ball,saucepan(p))
  expect(gap).toBeLessThan(.0001)
  expect(gap).toBeGreaterThan(-.000055)
  expect(poses(take,p,take.fps).at('ball:0').position.x).toBeGreaterThan(.17)
},20000)

it('resolves a glancing strike inside the bowl including the transition into the foot',async()=>{
  const p=part('mug','p',[0,0,0],{length:.161,height:.084})
  const ball=part('marble','ball',[.044,.247,.037],{length:.029,mass:.082})
  const {take}=await replay(machine('Near the wall',[p,ball],1))
  const gap=movingGap(take,p,ball,porcelain(p))
  expect(gap).toBeLessThan(.0001)
  expect(gap).toBeGreaterThan(-.000075)
  expect(take.hits.filter(h=>h.type==='signal'&&h.a==='p').map(h=>h.b)).toEqual(['ball'])
},20000)

it('catches a tilted egg and supports it on the moving mug base',async()=>{
  const p=part('mug','p',[0,0,0],{material:'red',yaw:.65})
  const e=part('egg','w',[.004,.179,.008],{yaw:.29})
  const {take,preview}=await replay(machine('Poached',[p,e],1))
  for(const time of [0,.25,.5,.75,1]){
    const view=direct(preview,time,16/9)
    const axis=new Vector3(...view.eye).sub(new Vector3(...view.target)).normalize()
    expect(axis.y).toBeGreaterThan(.94)
    const {at}=poses(take,p,Math.round(time*take.fps))
    const {position,rotation}=at('p:0')
    for(const dx of [-.5,.5]){
      const rim=new Vector3(dx*p.length,p.height*.5,0).applyQuaternion(rotation).add(position)
      const f=project(view,rim.toArray(),16/9)
      expect(Math.min(f.x,f.y,1-f.x,1-f.y)).toBeGreaterThan(.04)
    }
  }
  expect(take.hits.filter(h=>h.type==='signal'&&h.a==='p').map(h=>h.b)).toEqual(['w'])
  const v=speckled(e).vertices
  const normal=new Vector3()
  let gap=Infinity
  for(let i=0;i<=take.fps;i++){
    const {at}=poses(take,p,i)
    const a=at('p:0'),b=at('w:0')
    const inv=a.rotation.invert()
    const base=b.position.sub(a.position).applyQuaternion(inv).y+.406*p.height
    const {x,y,z}=normal.set(0,1,0).applyQuaternion(b.rotation.premultiply(inv).invert())
    for(let j=0;j<v.length;j+=3)gap=Math.min(gap,base+x*v[j]+y*v[j+1]+z*v[j+2])
  }
  expect(gap).toBeGreaterThan(-.000042)
  expect(gap).toBeLessThan(.0001)
},20000)
