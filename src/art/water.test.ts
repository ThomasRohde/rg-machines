import type { Group, Mesh } from 'three/webgpu'
import { beforeAll, expect, it } from 'vitest'
import type { Take } from '../model'
import { machine, part } from '../collection/tools'
import { cascade } from '../collection/water'
import { bodies } from '../physics/layout'
import { simulate } from '../physics/simulate'
import { localPoint } from '../props/rig'
import { outlet, port, tray } from '../props/water-layout'
import { animate } from './detail'
import { disposeBody, makeBody } from './parts'
import { jet, jetRadius } from './water-jet'
import { WheelFlow } from './wheel-flow'

let take:Take
const design=cascade()
const wheel=design.parts.find(p=>p.kind==='waterwheel')!
const tap=design.parts.find(p=>p.kind==='stopcock')!
beforeAll(async()=>{take=await simulate(design)},15000)

function parcels(flow:WheelFlow,time:number){
  const water:number[][]=[],spray:number[][]=[],splash:number[][]=[]
  flow.sample(time,{
    water:(...p)=>water.push(p),
    spray:(...p)=>spray.push(p),
    splash:(...p)=>splash.push(p),
  })
  return {water,spray,splash}
}

it('follows the valve, carries water past the axle and lands inside the tray',()=>{
  const flow=new WheelFlow(take,wheel)
  const open=take.hits.find(h=>h.type==='signal' && h.a===tap.id)!.t
  const stream=jet(take,tap)
  expect(stream(open-.001)).toBe(0)
  expect(parcels(flow,open).water).toHaveLength(0)
  const full=jetRadius(.007,stream(.5),0)
  expect(jetRadius(.007,stream(.5),.05)).toBeLessThan(full)
  expect(jetRadius(.007,stream(3.5),0)).toBeLessThan(full)
  const {water,spray,splash}=parcels(flow,.52)
  expect(water.some(([,y])=>y>.4)).toBe(true)
  expect(water.some(([,y])=>y<-.4)).toBe(true)
  expect(spray.length).toBeGreaterThan(0)
  expect(splash.length).toBeGreaterThan(0)
  expect(splash.every(([x,z])=>Math.abs(x-tray.centre)<tray.length/2 &&
    Math.abs(z)*wheel.length<wheel.width*.532)).toBe(true)
  expect(parcels(flow,4.6)).toEqual({water:[],spray:[],splash:[]})
})

it('matches a fresh seek when stepping, pausing, scrubbing backwards and replaying',()=>{
  const flow=new WheelFlow(take,wheel)
  for(const time of [.42,.425,.439,.439,.765,2.4,.51,3.8,0,.51]){
    expect(parcels(flow,time)).toEqual(parcels(new WheelFlow(take,wheel),time))
  }
})

it('keeps a reversed, off-centre feed in paddle coordinates and ignores a missed wheel',async()=>{
  const mill={...wheel,yaw:Math.PI*.5}
  const source=part('tank','tank',[0,0,0],{yaw:mill.yaw,tune:{rate:735}})
  source.pos=localPoint(mill,[.045-port(source)[0],.28,-.017])
  const doc=machine('Quarter turn',[mill,source],1)
  const route=outlet(doc.parts,source)
  expect(route.to).toBe(mill)
  expect(route.arm).toBeCloseTo(.045)
  expect(route.offset).toBeCloseTo(-.017)
  const rotated=await simulate(doc)
  const {water}=parcels(new WheelFlow(rotated,mill),.6)
  const incoming=water.filter(([,y])=>y>.5)
  expect(incoming.length).toBeGreaterThan(0)
  expect(incoming.every(([x,,z])=>x>0 && z<0)).toBe(true)
  source.pos[0]+=.15
  const miss=new WheelFlow({...rotated,machine:doc},mill)
  expect(parcels(miss,.6).water).toHaveLength(0)
})

function effects(g:Group,material:string){
  const found:Mesh[]=[]
  g.traverseVisible(obj=>{if(obj.name==='detail/'+material)found.push(obj as Mesh)})
  return found
}

it('draws the cascade, tray and gutter only while wet, reusing the surface on rewind',()=>{
  const run=design.parts.find(p=>p.kind==='gutter')!
  const mill=makeBody(wheel,bodies(wheel)[0]),channel=makeBody(run,bodies(run)[0])
  const draw=(t:number)=>{
    animate(mill,wheel,new Map(),take,t)
    animate(channel,run,new Map(),take,t)
  }
  try{
    draw(.21)
    expect(effects(mill,'shallows')).toHaveLength(0)
    expect(effects(channel,'shallows')).toHaveLength(0)
    draw(.62)
    const sheet=effects(mill,'cascade').find(o=>Number.isFinite(o.geometry.drawRange.count))!
    const geo=sheet.geometry
    const n=geo.drawRange.count
    const positions=geo.getAttribute('position')
    const indices=geo.getIndex()!.array.slice(0,n)
    expect(n).toBeGreaterThan(0)
    expect(n%3).toBe(0)
    expect(indices.every(i=>i<positions.count)).toBe(true)
    const y=Array.from(indices,i=>positions.getY(i))
    expect(y.some(v=>v>wheel.length*.4)).toBe(true)
    expect(y.some(v=>v< -wheel.length*.4)).toBe(true)
    expect(effects(mill,'shallows')).toHaveLength(1)
    expect(effects(channel,'shallows')).toHaveLength(1)
    const trayWidth=()=>{
      const p=effects(mill,'shallows')[0].geometry.getAttribute('position')
      const z=Array.from({length:p.count},(_,i)=>p.getZ(i))
      return Math.max(...z)-Math.min(...z)
    }
    const full=trayWidth()
    draw(3.55)
    expect(trayWidth()).toBeGreaterThan(0)
    expect(trayWidth()).toBeLessThan(full)
    draw(4.6)
    for(const g of [mill,channel]){
      expect(effects(g,'cascade')).toHaveLength(0)
      expect(effects(g,'shallows')).toHaveLength(0)
    }
    draw(.62)
    expect(effects(mill,'cascade')).toContain(sheet)
    expect(geo.drawRange.count).toBe(n)
    expect(geo.getIndex()!.array.slice(0,n)).toEqual(indices)
  }finally{
    disposeBody(mill)
    disposeBody(channel)
  }
})
