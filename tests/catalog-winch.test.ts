import { expect,it } from 'vitest'
import type { Part,V3 } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { cable } from '../src/props/cables'
import { span } from '../src/props/anchors'
import { localPoint } from '../src/props/rig'
import { basketEye,cordRadius,drumLead,looseCable,returnHeight,wheel } from '../src/props/wire-layout'
import { reelTwist } from '../src/art/toy'
import { reeve,winding } from '../src/art/winch'
import { bodies } from '../src/physics/layout'
import { replay } from './catalog-check'
import { poses } from './catalog-rigging'
import { stockGap } from './catalog-contact'
import type { Vector3 } from 'three/webgpu'

/** Independently measure the actual line against both annular rim
 * pieces, including their outer faces when it passes behind a block. */
function clearance(p:Part){
  const r=cordRadius(p)
  const bore=p.kind==='drum'?.232*p.width:1.32*r
  const side=p.kind==='drum'?.313*p.width:.129*p.width
  const top:V3=[0,p.height,0]
  let lip=Infinity,bed=Infinity
  return {
    visit(path:Vector3[],[x,y,z]:V3=top){
      for(const q of path){
        const d=Math.hypot(q.x-x,q.y-y),a=Math.abs(q.z-z)
        const height=Math.max(0,bore-a,a-side)
        lip=Math.min(lip,Math.hypot(Math.max(0,d-p.width*.5),height)-r)
        bed=Math.min(bed,Math.hypot(Math.max(0,d-wheel(p)+r),Math.max(0,a-bore))-r)
      }
    },
    check(){
      expect(lip).toBeGreaterThan(.0001)
      expect(bed).toBeGreaterThan(-1e-7)
    },
  }
}

it.each(['release','full','swing'] as const)('drives the winding and crimp through %s and a reverse seek',async mode=>{
  const long=mode==='full',skew=mode==='swing'
  const p=part('drum','reel',[0,0,0],{height:long?.861:.55,material:skew?'brass':'walnut',
    yaw:skew?.418:0,tune:{wind:long?3:skew?1.11:0,spring:long?.016:skew?.027:.011}})
  const a=part('weight','a',localPoint(p,[-wheel(p)-(skew?.076:0),long?.045:.214,skew?.012:0]),{mass:.041})
  p.ends=[{part:'a',body:'0',local:[0,a.height*.5,0]},null]
  p.length=cable(p,...span(p,[a])).length+(skew?.023:0)
  const {take,preview,moving}=await replay(machine('Winding',[p,a],2))
  expect(moving.length).toBeGreaterThan(1)
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual([p.id])
  const twist=reelTwist(take,'reel:0'),legacy=reelTwist(preview,'reel:0')
  const solve=winding(p),stock=clearance(p)
  let min=0,max=0,alias=0,extra=0,high=0,crimp=0
  for(let i=0;i<=take.fps*take.duration;i++){
    const {at,eye}=poses(take,p,i)
    const t=i/take.fps,spin=twist(t)
    const {end,up}=eye(p.ends[0]!)
    const {path,route}=solve(end.toArray(),spin,up)
    const mark=path[0].clone()
    mark.y-=p.height
    mark.applyQuaternion(at('reel:0').rotation.invert())
    const first=-3.82*2*Math.PI
    crimp=Math.max(crimp,Math.hypot(mark.x+wheel(p)*Math.cos(first),mark.y+wheel(p)*Math.sin(first),
      mark.z-drumLead(p,first)),path.at(-1)!.distanceTo(end))
    stock.visit(path)
    if(i%4===0)alias=Math.max(alias,Math.abs(legacy(t)-spin))
    min=Math.min(min,spin)
    max=Math.max(max,spin)
    high=Math.max(high,end.y)
    extra=Math.max(extra,route.length-p.length-wheel(p)*spin)
  }
  stock.check()
  expect(extra).toBeLessThan(.00026)
  expect(crimp).toBeLessThan(1e-7)
  expect(alias).toBeLessThan(1e-5)
  expect(high).toBeLessThan(p.height-p.width)
  if(long)expect(min).toBeCloseTo(-6*Math.PI,2)
  else if(skew)expect(min).toBeLessThan(-2*Math.PI)
  else expect(max).toBeGreaterThan(1)
})

it.each(['swing','slack','basket'] as const)('keeps a reeved return on both tangents through %s',async mode=>{
  const skew=mode==='swing',bin=mode==='basket'
  const p=part('tackle','hoist',[0,0,0],{height:bin?.707:.55,width:bin?.113:.064,material:skew?'red':'brass'})
  const r=wheel(p)
  const a=part('weight','a',[-r-(skew?.076:0),bin?.325:.214,skew?.012:0],{mass:.1})
  const b=bin?part('basket','b',[2*r,.123,0],{mass:.15,width:.105}):
    part('weight','b',[2*r+(skew?.047:0),.214,skew?-.011:0],{mass:.15})
  p.ends=[{part:'a',body:'0',local:[0,a.height*.5,0]},
    {part:'b',body:'0',local:bin?basketEye(b):[0,b.height*.5,0]}]
  p.length=cable(p,...span(p,[a,b])).length+(bin?.048:skew?.023:.7)
  const {take,moving}=await replay(machine('Reeving',[p,a,b],2))
  expect(take.keys).toEqual(['a:0','b:0'])
  expect(take.hits.some(h=>h.type==='signal'&&h.a===p.id)).toBe(mode!=='slack')
  expect(moving.length).toBeGreaterThan(5)
  const solve=reeve(p),stock=clearance(p)
  let extra=0,short=0,error=0
  for(let i=0;i<=take.fps*take.duration;i++){
    const {eye}=poses(take,p,i)
    const [u,v]=p.ends.map(e=>eye(e!))
    const {path,route}=solve(u.end.toArray(),v.end.toArray(),u.up)
    stock.visit(path)
    stock.visit(path,route.lower)
    const length=path.reduce((d,q,j)=>d+(j?q.distanceTo(path[j-1]):0),0)
    extra=Math.max(extra,length-p.length)
    short=Math.max(short,p.length-length)
    const [x,y,z]=route.lower
    error=Math.max(error,path[0].distanceTo(u.end),Math.hypot(x-v.end.x,y-returnHeight(p)-v.end.y,z-v.end.z))
  }
  stock.check()
  expect(error).toBeLessThan(1e-7)
  expect(extra).toBeLessThan(.00038)
  expect(short).toBeLessThan(.000025)
})

it('catches a marble on the travelling block and deflects it at the taut return',async()=>{
  const p=part('tackle','block',[0,0,0])
  const ball=part('marble','ball',[2*wheel(p)+.011,.218,.006],{length:.021,material:'red'})
  const {take}=await replay(machine('Drop',[p,ball],2))
  expect(take.hits.find(h=>h.type==='impact')).toMatchObject({a:'ball',b:'block'})
  const body=bodies(p)[0],a=looseCable(p,0),b=looseCable(p,1)
  const {path,route}=reeve(p)(a,b)
  body.pos=route.lower
  body.shapes=body.shapes.filter(s=>s.tag==='rim'||s.tag==='groove')
    .map(s=>({...s,pos:[0,0,s.pos[2]]}))
  const {tag,gap}=stockGap(take,body,ball)
  expect(tag).toBe('rim')
  expect(gap).toBeGreaterThan(-.000042)
  expect(gap).toBeLessThan(.00005)
  let line=Infinity
  for(let i=0;i<=take.fps*take.duration;i++){
    const {position}=poses(take,p,i).at('ball:0')
    for(const q of path)line=Math.min(line,position.distanceTo(q)-ball.length*.5-cordRadius(p))
  }
  expect(line).toBeGreaterThan(-1e-7)
  expect(line).toBeLessThan(.00005)
})
