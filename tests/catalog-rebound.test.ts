import { expect,it } from 'vitest'
import type { Part,Take,V3 } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { highWire } from '../src/collection/wire'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { bodies } from '../src/physics/layout'
import { drumhead,hoopSurface,springTop,springWire,stopStock } from '../src/props/wire-layout'
import { replay } from './catalog-check'
import { travel } from './catalog-hinges'
import { stockGap } from './catalog-contact'
import { guideGap,watertight } from './catalog-solids'

function path(t:Take,id:string){
  const key=t.keys.indexOf(id+':0')
  expect(key).toBeGreaterThanOrEqual(0)
  const points:V3[]=[]
  for(let i=key*7;i<t.samples.length;i+=7*t.keys.length){
    points.push([t.samples[i],t.samples[i+1],t.samples[i+2]])
  }
  return points
}
const rider=(p:Part)=>bodies(p).find(b=>b.motion!=='fixed')!

it('launches a brass weight, then seats its foot on the returning tread',async()=>{
  const p=part('spring','spring',[0,0,0],{tune:{preload:35,rate:98}})
  const h=p.height*.049
  const w=part('weight','w',[0,springTop(p)+h,0],{mass:.034})
  const {take,preview,moving}=await replay(machine('Tread',[p,w],2))
  const y=path(take,p.id).map(q=>q[1])
  const gaps=path(take,w.id).map((q,i)=>q[1]-w.height*.5-h-y[i])
  expect(moving.length).toBeGreaterThan(0)
  expect(take.hits.filter(e=>e.type==='signal').map(e=>e.a)).toEqual([p.id])
  expect(Math.max(...y)).toBeCloseTo(p.height*.94,6)
  expect(Math.max(...gaps)).toBeGreaterThan(.046)
  // The actual export uses the preview camera on full-rate positions.
  const margin=path(take,w.id).map((pt,i)=>{
    const view=direct(preview,i/take.fps,16/9)
    const {y,scale}=project(view,pt,16/9)
    return y-scale*Math.hypot(w.length,w.height)*.5
  })
  expect(Math.min(...margin)).toBeGreaterThan(.075)
  expect(Math.min(...gaps)).toBeGreaterThan(-.000042)
  expect(Math.abs(gaps.at(-1)!)).toBeLessThan(.0001)
})

it('preserves daylight between compressed turns and stops at both ends of the guide',async()=>{
  const p=part('spring','p',[0,0,0],{length:.105,height:.096,tune:{preload:0,rate:24},material:'red'})
  const ball=part('marble','ball',[.006,.24,0],{mass:.139,length:.036})
  const {take}=await replay(machine('Compress',[p,ball],2))
  const ys=path(take,p.id).map(q=>q[1])
  expect(Math.min(...ys)).toBeCloseTo(.4*p.height,6)
  expect(Math.max(...ys)).toBeCloseTo(.94*p.height,6)
  expect((Math.min(...ys)-p.height*(.137+.049))/7).toBeGreaterThan(2*springWire(p))
  expect(stockGap(take,rider(p),ball).gap).toBeGreaterThan(-.000042)
})

it.each([false,true])('keeps the pin fixed and the two ends of the coil clear, short = %s',async short=>{
  const p=part('doorstop','peg',[0,0,0],short
    ? {tune:{spring:5},mass:.0013,height:.043,length:.018}
    : {height:.121,yaw:.33,tune:{spring:.04},material:'brass'})
  const ball=short?part('marble','ball',[.011,.125,.001],{length:.02,mass:.029}):
    part('marble','ball',[.008,.322,-.003],{length:.042,mass:.156})
  const {take,moving}=await replay(machine('Twang',[p,ball],2))
  const {drift,lo,hi}=travel(take,p.id)
  const {d,turns,start,end,wire}=stopStock(p)
  expect(take.hits.filter(e=>e.type==='signal').map(e=>e.a)).toEqual([p.id])
  expect((end-start)/turns).toBeGreaterThan(2*wire)
  expect(start).toBeLessThan(.194*d)
  expect(end).toBeGreaterThan(p.height-stopStock(p).pivot-.274*d)
  expect(moving.length).toBeGreaterThan(0)
  expect(drift).toBeLessThan(1e-7)
  expect(hi-lo).toBeGreaterThan(short?.2:2)
  if(!short)expect(hi).toBeCloseTo(1.16,6)
  expect(stockGap(take,rider(p),ball).gap).toBeGreaterThan(-.000042)
})

it('arrests a heavy marble at full mat travel without pulling a tie across a leg',async()=>{
  const p=part('trampoline','mat',[0,0,0],{length:.37,height:.037,material:'maple',tune:{rate:82}})
  const ball=part('marble','ball',[.028,.34,0],{mass:.142,length:.036})
  const {take,moving}=await replay(machine('Low jump',[p,ball],2))
  const pts=path(take,p.id)
  expect(moving.length).toBe(24)
  expect(Math.max(...pts.map(([x,,z])=>Math.hypot(x,z)))).toBeLessThan(1e-7)
  expect(Math.min(...pts.map(pt=>pt[1]))).toBeCloseTo(.29*p.height,6)
  expect(drumhead(p).radius*Math.sin(Math.PI/24)).toBeGreaterThan((.027+.00347)*p.length)
  expect(stockGap(take,rider(p),ball).gap).toBeGreaterThan(-.000042)
  expect(take.hits.some(e=>e.type==='signal' && e.a===p.id)).toBe(true)
})

it('rebounds at the rounded frame without firing the mat',async()=>{
  const p=part('trampoline','rim',[0,0,0],{yaw:.172})
  const r=drumhead(p).radius
  const ball=part('marble','ball',[r*.849,.286,r*.541],{length:.024,mass:.061})
  const {take}=await replay(machine('On the rim',[p,ball],2))
  const hoop=hoopSurface(p)
  watertight(hoop)
  const gap=guideGap(take,p,ball,hoop)
  expect(gap).toBeGreaterThan(-.000042)
  expect(gap).toBeLessThan(.0002)
  expect(take.hits.some(e=>e.type==='signal')).toBe(false)
})

it('follows High Wire from the gate to the bounce and across to the tip',async()=>{
  const {take}=await replay(highWire())
  const signals=take.hits.filter(e=>e.type==='signal')
  expect(signals.map(e=>e.a)).toEqual(['basket','pulley','bounce','twang'])
  const pts=path(take,'ball')
  for(const ratio of [.47,16/9,2.6]){
    let margin=1
    for(let i=Math.ceil(take.fps*.37);i<take.fps*.91;i++){
      const {x,y,scale}=project(direct(take,i/take.fps,ratio),pts[i],ratio)
      margin=Math.min(margin,Math.min(x,1-x)-.019*scale/ratio,Math.min(y,1-y)-.019*scale)
      if(i===Math.round(signals[2].t*take.fps))expect(.038*scale).toBeGreaterThan(ratio<1?.03:.061)
    }
    expect(margin).toBeGreaterThan(.06)
  }
})
