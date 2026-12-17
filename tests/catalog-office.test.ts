import { beforeAll,expect,it } from 'vitest'
import { Mesh,Quaternion,Vector3 } from 'three/webgpu'
import type { Take } from '../src/model'
import { part,machine } from '../src/collection/tools'
import { cues } from '../src/cinema/voices'
import { page,pressStock,sectors,tapeHull } from '../src/props/pencil-layout'
import { placementProblem } from '../src/documents/placement'
import { makeBody,disposeBody } from '../src/art/parts'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { simulate } from '../src/physics/simulate'
import { replay } from './catalog-check'
import { travel } from './catalog-hinges'

beforeAll(()=>retainPalette())

function slide(t:Take,id:string){
  const k=t.keys.indexOf(id+':0')
  const track=t.solverSamples??t.samples
  const p=t.machine.parts.find(p=>p.id===id)!
  const positions:number[]=[]
  for(let i=k*7+1;i<track.length;i+=7*t.keys.length)
    positions.push(.966-(track[i]-p.pos[1])/p.height)
  return positions
}

it('lands the full face of the driver on the anvil at the original angular limit',()=>{
  for(const length of [.063,.126,.315])for(const height of [.0195,.039,.0975]){
    const p=part('stapler','press',[0,0,0],{length,height})
    const {anvil,sole,reach,stroke,nose}=pressStock(p)
    expect(sole).toBeGreaterThan(0)
    expect(stroke).toBeCloseTo(Math.atan2(.38*height,.9*length)+Math.atan2(.244*height,.85*length),10)
    const offset=new Vector3(...nose.pos)
    const turn=new Quaternion(...nose.rot!)
    const axis=new Vector3(0,0,1)
    for(const a of [-1,1]){
      const foot=new Vector3(nose.size[0]*a/2,-nose.size[1]/2,0).applyQuaternion(turn).add(offset)
      for(let j=0;j<=32;j++){
        const tip=foot.clone().applyAxisAngle(axis,-stroke*j/32)
        expect(tip.y+height).toBeGreaterThanOrEqual(anvil-1e-10)
        if(j===32){
          expect(tip.y+height).toBeCloseTo(anvil,9)
          expect(Math.abs(tip.x-reach)).toBeLessThan(length*.081)
        }
      }
    }
  }
})

it('keeps the light, long stapler and stiff pen at rest until struck',async()=>{
  const short=part('pen','short',[-.184,0,0],{height:.062,length:.0575,tune:{spring:94}})
  const low=part('stapler','low',[.157,0,0],{length:.315,height:.0195,width:.085,tune:{spring:.02}})
  for(const hz of [120,240,480]){
    const quiet=await simulate(machine('Rest',[short,low],1),hz)
    expect(quiet.hits).toHaveLength(0)
    expect(travel(quiet,'low').lo).toBeCloseTo(0,6)
    expect(Math.max(...slide(quiet,'short'))).toBeCloseTo(0,6)
  }
  const {take}=await replay(machine('Click',[
    short,part('marble','ball',[-.184,.097,0],{length:.028,mass:.098,material:'steel'}),
    low,part('marble','tip',[.273,.051,0],{length:.029,mass:.041,material:'red'}),
  ],1.5))
  expect(cues(take).filter(c=>c.signal).map(c=>c.signal).sort()).toEqual(['pen','stapler'])
  expect(travel(take,'low').lo).toBeCloseTo(-pressStock(low).stroke,4)
  expect(Math.max(...slide(take,'short'))).toBeCloseTo(.074,5)
})

it('compresses the return spring and latches the cartridge after the click',async()=>{
  const press=part('stapler','press',[-.2,0,0],{material:'red'})
  const pen=part('pen','plunger',[.15,0,0])
  const {take,flex,moving}=await replay(machine('Two strokes',[
    press,part('marble','ball',[-.16,.184,0],{length:.021,mass:.035,material:'steel'}),
    pen,part('marble','button',[.15,.184,0],{length:.021,mass:.035,material:'red'}),
  ],1.5))
  const arm=travel(take,'press')
  expect(arm.lo).toBeCloseTo(-pressStock(press).stroke,3)
  expect(arm.last).toBeCloseTo(0,4)
  expect(arm.drift).toBeLessThan(.0001)
  expect(moving.map(s=>s.finish)).toEqual(['steel'])
  expect(flex[0].length).toBe(161*10*8)
  const click=slide(take,'plunger')
  expect(Math.min(...click)).toBeGreaterThan(-1e-6)
  expect(Math.max(...click)).toBeLessThan(.074001)
  expect(click.at(-1)).toBeCloseTo(.074,4)
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['plunger','press'])
  // Thumb cap above the collar and point inside the drilled socket.
  const body=makeBody(pen,bodies(pen)[1])
  try{
    let low=Infinity,cap=Infinity
    for(const node of body.children)if(node instanceof Mesh){
      const xyz=node.geometry.getAttribute('position')
      for(let i=0;i<xyz.count;i++){
        const y=.892+xyz.getY(i)/pen.height
        low=Math.min(low,y)
        if(Math.hypot(xyz.getX(i),xyz.getZ(i))>.236*pen.length)cap=Math.min(cap,y)
      }
    }
    expect(low).toBeGreaterThan(.023)
    expect(low).toBeLessThan(.081)
    expect(cap).toBeGreaterThan(.912)
  }finally{disposeBody(body)}
})

it('keeps every layer and the tape seal on the rolling radius and outside the opening',()=>{
  for(const [length,width,bore] of [[.037,.0625,83],[.074,.025,64],[.185,.0125,30]]){
    const p=part('tape','roll',[0,0,0],{length,width,tune:{bore}})
    const stock=bodies(p)[0],r=length/2,hole=r*bore/100
    expect(stock.shapes).toHaveLength(sectors)
    const shape=makeBody(p,stock)
    try{
      const hull=tapeHull(p)
      let inner=Infinity,outer=0,edge=0
      for(const node of shape.children)if(node instanceof Mesh){
        const xyz=node.geometry.getAttribute('position')
        for(let i=0;i<xyz.count;i++){
          const d=Math.hypot(xyz.getX(i),xyz.getY(i))
          inner=Math.min(d,inner)
          outer=Math.max(d,outer)
          edge=Math.max(Math.abs(xyz.getZ(i)),edge)
        }
      }
      expect(outer).toBeCloseTo(r,7)
      expect(inner).toBeCloseTo(hole,7)
      expect(edge).toBeCloseTo(width/2,7)
      for(let i=0;i<hull.length;i+=3){
        const d=Math.hypot(hull[i]+(r+hole)/2,hull[i+1])
        expect(d).toBeGreaterThanOrEqual(hole-1e-8)
        expect(d).toBeLessThanOrEqual(r+1e-8)
      }
    }finally{disposeBody(shape)}
  }
})

it('rolls from a clear page onto a brake and allows an independent ball inside the bore',async()=>{
  const book=part('book','page',[-.11,0,0],{length:.43,width:.21,angle:-.27})
  const [x,y,z]=page(book).onPage(-.139,.03845)
  const design=machine('Roll',[
    book,part('tape','roll',[x-.11,y-.038,z],{length:.076,material:'red'}),
    part('eraser','pad',[.214,0,0],{mass:.127,height:.033}),
  ],2)
  expect(placementProblem(design.parts)).toBeUndefined()
  const {take}=await replay(design)
  expect(take.hits.some(h=>h.type==='roll')).toBe(true)
  expect(take.hits.some(h=>h.a==='roll'&&h.b==='pad')).toBe(true)
  const inside=machine('Bore',[
    part('tape','roll',[.013,0,0],{length:.088,width:.032,tune:{bore:78}}),
    part('marble','ball',[.013,.051,0],{length:.017,mass:.032,material:'steel'}),
  ],1.5)
  expect(placementProblem(inside.parts)).toBeUndefined()
  const bore=await replay(inside)
  expect(bore.take.hits.some(h=>h.a==='roll'&&h.b==='ball')).toBe(true)
  expect(bore.take.samples.at(-6)).toBeCloseTo(.044*(1-.78)+.0085,3)
})
