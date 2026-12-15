import { expect,it } from 'vitest'
import type { Part,Take } from '../src/model'
import { Vector3 } from 'three/webgpu'
import { highWire } from '../src/collection/wire'
import { machine,part } from '../src/collection/tools'
import { cable } from '../src/props/cables'
import { span } from '../src/props/anchors'
import { basketEye,cordRadius,wheel } from '../src/props/wire-layout'
import { runningLine } from '../src/art/hoist'
import { bodies } from '../src/physics/layout'
import { replay } from './catalog-check'
import { stockGap } from './catalog-contact'
import { cargoFloor,poses } from './catalog-rigging'

function checkLine(t:Take,p:Part,load?:Part){
  const solve=runningLine(p),r=cordRadius(p)
  const v=new Vector3()
  let eyeError=0,lip=Infinity,clear=Infinity,extension=0,short=0
  for(let i=0;i<=Math.round(t.duration*t.fps);i++){
    const {eye,at}=poses(t,p,i)
    const [a,b]=p.ends!.map(e=>eye(e!))
    const {path}=solve(a.end.toArray(),b.end.toArray(),[a.up,b.up])
    eyeError=Math.max(eyeError,path[0].distanceTo(a.end),path.at(-1)!.distanceTo(b.end))
    const mass=load&&at(load.id+':0')
    mass?.rotation.invert()
    let length=0
    for(const [j,q] of path.entries()){
      if(j)length+=q.distanceTo(path[j-1])
      const reach=Math.hypot(q.x,q.y-p.height)
      const outside=Math.max(0,reach-.5*p.width)
      lip=Math.min(lip,reach-wheel(p),Math.hypot(outside,Math.max(0,1.32*r-Math.abs(q.z)))-r)
      if(load&&mass){
        v.copy(q).sub(mass.position).applyQuaternion(mass.rotation)
        const d=Math.max(0,Math.hypot(v.x,v.z)-load.length*.5)
        clear=Math.min(clear,Math.hypot(d,Math.max(0,Math.abs(v.y)-load.height*.5))-r)
      }
    }
    extension=Math.max(extension,length-p.length)
    short=Math.max(short,p.length-length)
  }
  expect(eyeError).toBeLessThan(1e-7)
  expect(lip).toBeGreaterThan(-1e-7)
  expect(clear).toBeGreaterThan(.001)
  expect(short).toBeLessThan(.00005)
  return extension
}

it('routes both legs clear of the falling load and catches it on the moving bottom',async()=>{
  const rig=highWire().parts.filter(p=>!['ball','bounce','twang','landing'].includes(p.id))
  const [p,b]=rig,load=rig.find(x=>x.id==='load')!
  const {take,moving,scene}=await replay(machine('Gate',rig,2))
  expect(take.fps).toBe(240)
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['basket','pulley'])
  expect(moving.length).toBeGreaterThan(4)
  expect(scene.objects[0].sections!.some(s=>!s.flex)).toBe(true)
  expect(cargoFloor(take,b,load)).toBeGreaterThan(-.000042)
  expect(checkLine(take,p,load)).toBeLessThan(.00035)
})

it.each(['marble','weight'] as const)('keeps a falling %s from striking through the basket',async kind=>{
  const b=part('basket','basket',[0,0,0],{width:.119,material:kind==='weight'?'walnut':'maple'})
  const load=part(kind,'load',[.012,.266,kind==='marble'?.027:-.032],
    {mass:.059,length:.033,material:kind==='marble'?'red':'brass'})
  const {take}=await replay(machine('Drop',[b,load],2))
  const hit=take.hits.filter(h=>h.type==='impact'&&[h.a,h.b].includes(load.id))
  expect(hit.length).toBeGreaterThan(0)
  expect(hit.every(h=>[h.a,h.b].includes(b.id))).toBe(true)
  const gap=kind==='marble'?stockGap(take,bodies(b)[0],load).gap:cargoFloor(take,b,load)
  expect(gap).toBeGreaterThan(-.000042)
  expect(gap).toBeLessThan(.00003)
})

it.each(['swing','slack','limit'] as const)('keeps a continuous seated rope through %s',async mode=>{
  const skew=mode==='swing',lift=mode==='limit'
  const p=part('pulley','p',[0,0,0],{height:.55,...skew?{width:.139,material:'red'}:lift?{width:.196}:{}})
  const r=wheel(p)
  const a=part('weight','a',[-r-(skew?.103:0),.214,skew?.012:0],{mass:.1})
  const b=lift?part('basket','b',[r,.213,0],{mass:.042,width:.102}):
    part('weight','b',[r+(skew?.071:0),.214,skew?-.005:0],{mass:.06})
  p.ends=[{part:'a',body:'0',local:[0,a.height*.5,0]},
    {part:'b',body:'0',local:lift?basketEye(b):[0,b.height*.5,0]}]
  p.length=cable(p,...span(p,[a,b])).length+(lift?.042:skew?.014:.7)
  const {take}=await replay(machine('Hoist',[p,a,b],2))
  expect(take.hits.some(h=>h.type==='signal'&&h.a===p.id)).toBe(mode!=='slack')
  expect(checkLine(take,p)).toBeLessThan(skew?.002:.00036)
})

it('turns the sheave by differential travel, including a direct seek in reverse',()=>{
  const p=part('pulley','p',[0,0,0],{height:.51})
  const r=wheel(p),solve=runningLine(p)
  const pose=(x:number,y:number)=>solve([-r,x,0],[r,y,0]).angle
  expect(pose(.4-r,.4+r)).toBeCloseTo(1,8)
  expect(pose(.29,.29)).toBeCloseTo(0,8)
  expect(pose(.4+r,.4-r)).toBeCloseTo(-1,8)
})
