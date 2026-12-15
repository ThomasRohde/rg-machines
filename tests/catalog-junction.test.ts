import { expect,it } from 'vitest'
import type { Part,Take } from '../src/model'
import { machine,onTrack,part,platform } from '../src/collection/tools'
import { impossibleTurn } from '../src/collection/turns'
import { bodies } from '../src/physics/layout'
import { forkStock,gateStock,tilt } from '../src/props/turns-layout'
import { Sculpture } from '../src/viewport/sculpture'
import { replay } from './catalog-check'
import { stockGap } from './catalog-contact'
import { travel } from './catalog-hinges'

function checkStock(t:Take,p:Part,ball:Part){
  const contacts=bodies(p).map(body=>stockGap(t,body,ball))
  for(const {gap} of contacts)expect(gap).toBeGreaterThan(-.000042)
  return contacts
}
const signals=(t:Take)=>t.hits.filter(h=>h.type==='signal')

it.each([.2,.22])('distinguishes a descent from a missed first step at %s m',async gap=>{
  const p=part('stairs','guide',[0,0,0])
  const lead=part('ramp','lead',[-.162-gap,p.height,0],{length:.33,height:.115,profile:'straight',bend:0})
  const ball=onTrack(lead,'ball',.032,.08)
  const foot=platform('base',[lead.pos[0],0,0],.234,p.height,.126,'maple')
  const {take}=await replay(machine('Treads',[p,ball,lead,foot],2))
  expect(signals(take)).toHaveLength(gap===.2?1:0)
  expect(checkStock(take,p,ball)[0].tag).toBe('step')
})

it.each([3,6,11])('keeps the slalom inside both panels and above each of %s rows',async rows=>{
  const p=part('pegboard','guide',[0,.12,0],{height:rows===11?.556:.39,tune:{rows}})
  const ball=part('marble','ball',[p.length*.067,p.pos[1]+p.height*1.04,0],
    {length:rows===11?.023:.032,mass:.045,material:'red'})
  const feet=[-1,1].map((s,i)=>platform('foot'+i,[s*.132,0,0],.03,.12,.079,'maple'))
  const {take,scene}=await replay(machine('Slalom',[p,ball,...feet],2))
  expect(signals(take).map(h=>h.b)).toEqual([ball.id])
  expect(checkStock(take,p,ball)[0].tag).toBe('stud')
  expect(scene.objects[0].sections!.some(s=>s.finish==='clear')).toBe(true)
  expect(bodies(p)[0].shapes.filter(s=>s.tag==='stud')).toHaveLength(4*rows-Math.floor(rows/2))
})

it.each([1,-1])('keeps the stopped flap on its pin for entry direction %s',async sign=>{
  const p=part('flap','guide',[0,0,0])
  const lead=part('ramp','lead',[-sign*.22,0,0],
    {length:.33,height:.115,profile:'straight',bend:0,yaw:sign>0?0:Math.PI})
  const ball=onTrack(lead,'ball',.032,.08)
  const {take}=await replay(machine('One way',[p,ball,lead],2))
  const {lo,hi,drift,last}=travel(take,p.id)
  expect(lo).toBeGreaterThanOrEqual(-1e-6)
  expect(drift).toBeLessThan(1e-7)
  expect(signals(take)).toHaveLength(sign>0?1:0)
  if(sign>0)expect(hi).toBeGreaterThan(1.38)
  else expect(hi).toBeLessThan(.035)
  expect(last).toBeCloseTo(0,5)
  expect(checkStock(take,p,ball)[1].tag).toBe('flap')
  const {span,depth}=gateStock(p)
  for(const stop of bodies(p)[0].shapes.filter(s=>s.tag==='stop')){
    expect(stop.pos[0]+stop.size[0]/2).toBeCloseTo(-depth/2,9)
    expect(Math.abs(stop.pos[2])-stop.size[2]/2).toBeLessThan(span/2)
  }
})

it('seats a direct overhead drop on the barrel of the hinge, clear of the inner pin',async()=>{
  const p=part('flap','guide',[0,0,0])
  const ball=part('marble','ball',[0,p.height+.155,0],{length:.02,mass:.025,material:'red'})
  const {take}=await replay(machine('On the pin',[p,ball],2))
  const [base,leaf]=checkStock(take,p,ball)
  expect(leaf.tag).toBe('knuckle')
  expect(leaf.gap).toBeLessThan(.0001)
  expect(base.gap).toBeGreaterThan(.0016)
  expect(signals(take)).toHaveLength(0)
})

it('catches an oblique fall on the centre stud without tripping the switch',async()=>{
  const yaw=.43
  const p=part('switchtrack','guide',[0,0,0],{yaw})
  const z=p.width*.555+.019
  const ball=part('marble','ball',[z*Math.sin(yaw),p.height+.155,z*Math.cos(yaw)],{length:.02,mass:.025})
  const {take}=await replay(machine('Off target',[p,ball],2))
  const [cap,arm]=checkStock(take,p,ball)
  expect(cap.tag).toBe('stud')
  expect(cap.gap).toBeLessThan(.0001)
  expect(arm.gap).toBeGreaterThan(.016)
  expect(signals(take)).toHaveLength(0)
})

it.each([[.01,.286],[.481,.042],[2,.007]])(
  'drives both needles from the recorded angle, including partial travel at spring %s',async(spring,mass)=>{
    const p=part('switchtrack','guide',[0,0,0],{mass,tune:{spring}})
    const red=part('marble','red',[.018,.219,0],{length:.032,mass:.061,material:'red'})
    const blue=part('marble','blue',[-.013,1.083,0],{length:.036,mass:.062})
    const {take,moving}=await replay(machine('Trip',[p,red,blue],2))
    expect(signals(take).map(h=>h.b)).toEqual(spring===.01?['red']:['red','blue'])
    const {lo,hi,drift,samples}=travel(take,p.id)
    expect(lo).toBeGreaterThan(-1e-6)
    expect(hi).toBeCloseTo(2*tilt,6)
    expect(drift).toBeLessThan(1e-7)
    for(const ball of [red,blue])checkStock(take,p,ball)
    expect(moving.length).toBeGreaterThan(0)
    const {sides}=forkStock(p)
    for(const pin of sides.filter(s=>s.tag==='pin')){
      expect(Math.abs(pin.pos[2])-pin.size[1]/2).toBeCloseTo(bodies(p)[1].shapes[0].size[2]/2,9)
    }
    const view=new Sculpture()
    try{
      view.update(take.machine.parts,[])
      const base=view.root.children.find(o=>o.userData.key==='guide:base')!
      const pointer=base.children.find(o=>o.name==='detail')!
      const mid=samples.findIndex(a=>a>tilt*.3&&a<tilt*1.7)
      expect(mid).toBeGreaterThan(0)
      for(const i of [mid,samples.length-1,0,mid]){
        view.sample(take,i/take.fps)
        expect(pointer.rotation.z).toBeCloseTo(Math.PI*samples[i]/(tilt*2),5)
      }
    }finally{view.dispose()}
  })

it('preserves both recorded routes and two instrument strikes through the whole example',async()=>{
  const {take}=await replay(impossibleTurn())
  const guide=take.machine.parts.find(p=>p.kind==='switchtrack')!
  for(const ball of take.machine.parts.filter(p=>p.kind==='marble'))checkStock(take,guide,ball)
  expect(signals(take).filter(h=>h.a===guide.id).map(h=>[h.b,h.result])).toEqual([
    ['red',undefined],['blue','alternate'],
  ])
  expect(take.hits.filter(h=>h.type==='bell'||h.type==='chime').map(h=>[h.type,h.a,h.b])).toEqual([
    ['bell','red','right'],['chime','blue','left'],
  ])
})
