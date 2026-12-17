import { beforeAll,expect,it,vi } from 'vitest'
import { CylinderGeometry,Group,Mesh,PointLight,Vector3 } from 'three/webgpu'
import { filament,own,releaseDetails } from '../src/art/detail'
import { Sculpture } from '../src/viewport/sculpture'
import { retainPalette } from '../src/art/materials'
import { machine,part } from '../src/collection/tools'
import { simulate } from '../src/physics/simulate'
import { workshopMeshes } from '../renderer/mesh'
import { sceneContract } from '../renderer/scene'
import type { Take } from '../src/model'

beforeAll(()=>retainPalette())

function sample(take:Take,id:string,times:number[]){
  const frames:Float32Array[]=[]
  expect(sceneContract(take.machine)).toBe(take.machine.parts.some(p=>p.kind==='spotlight')?'rg-scene/6':'rg-scene/3')
  const map=workshopMeshes(take,new Set([id]),times,(kind,data)=>{
    if(kind==='lights')frames.push(data as Float32Array)
  })
  expect(map.lights).toBe(1)
  expect(frames).toHaveLength(times.length)
  expect(frames.every(frame=>frame.length===12&&frame.every(Number.isFinite))).toBe(true)
  return frames
}

it('moves the practical with the flame, fades in linear light and resets on seek',async()=>{
  const rig=machine('Draught',[
    part('bellows','pump',[-.22,0,0],{tune:{spring:19}}),
    part('marble','ball',[-.22,.23,0],{length:.028,mass:.091,material:'steel'}),
    part('candle','wax',[0,0,0],{length:.054,height:.049,tune:{wind:1.8}}),
  ],2)
  const take=await simulate(rig)
  const t=take.hits.find(h=>h.a==='wax'&&h.type==='signal')!.t
  const [lit,dim,dark,again]=sample(take,'wax',[0,t+.049,t+.32,0])
  expect(lit[1]).toBeGreaterThan(.049)
  expect(lit[3]).toBeGreaterThan(.05)
  expect(lit[4]).toBeGreaterThan(lit[5])
  expect(lit[5]).toBeGreaterThan(lit[6])
  expect(lit[7]).toBe(0)
  expect(dim[1]).toBeLessThan(lit[1])
  expect(dim[4]).toBeGreaterThan(0)
  expect(dim[4]).toBeLessThan(lit[4])
  expect(dark.slice(4,7)).toEqual(new Float32Array(3))
  expect(again).toEqual(lit)
})

it('aims a translated and rotated spotlight from the recorded power trace',()=>{
  const spot=part('spotlight','stage',[.13,.027,-.32],{yaw:Math.PI/2,tune:{tilt:30,focus:46}})
  const take:Take={machine:machine('Rehearsal',[spot],1),duration:1,fps:60,hz:240,keys:[],
    samples:new Float32Array(),computeMs:0,hits:[],
    circuit:[{id:'stage',rows:[0,0,0,0,40,0,0,7000,90,0,0,3500,180,0,0,0]}]}
  const [dim,lit,out,first]=sample(take,'stage',[.5,40/240,.8,0])
  expect(lit[0]).toBeCloseTo(.13,6)
  expect(lit[1]).toBeLessThan(.027+spot.height)
  expect(lit[2]).toBeLessThan(-.32)
  expect(lit[7]).toBeCloseTo(23*Math.PI/180,6)
  expect(lit[8]).toBeCloseTo(0,6)
  expect(lit[9]).toBeCloseTo(-.5,6)
  expect(lit[10]).toBeCloseTo(-Math.sqrt(.75),6)
  expect(lit[11]).toBeCloseTo(.356,6)
  for(const i of [4,5,6]){
    expect(dim[i]).toBeGreaterThan(0)
    expect(lit[i]).toBeCloseTo(2*dim[i],6)
    expect(first[i]).toBe(0)
  }
  expect(out).toEqual(first)
})

it('bakes a fitted socket once and binds its cold and hot filament to the second light',()=>{
  const lamp=part('lamp','test',[.57,.14,.29],{yaw:1.55})
  const take:Take={machine:machine('Socket',[lamp],1),duration:1,fps:60,hz:240,keys:[],
    samples:new Float32Array(),computeMs:0,hits:[]}
  expect(sceneContract(take.machine)).toBe('rg-scene/5')
  // Attach a test winding with two independent rotations and a secondary light.
  const source=Sculpture.prototype.update
  const fixtures=new WeakMap<Sculpture,()=>void>()
  const control=new PointLight(0xffaf52,0,.26)
  const mount=new Group()
  const stock=new CylinderGeometry(.001,.001,.012,16)
  const start=new Vector3().fromBufferAttribute(stock.attributes.position,0)
  const normal=new Vector3().fromBufferAttribute(stock.attributes.normal,0)
  const updater=vi.spyOn(Sculpture.prototype,'update').mockImplementation(function(this:Sculpture){
    source.call(this,[part('support','test',lamp.pos,{yaw:lamp.yaw})],[])
    const body=this.root.children[0] as Group
    mount.position.set(.007,.009,.014)
    mount.rotation.y=.35
    const other=new PointLight()
    body.add(mount,other,control)
    const power=filament(mount,stock,control,780)
    const wire=mount.children[0] as Mesh
    wire.position.set(.001,-.003,.004)
    wire.rotation.z=.647
    start.applyQuaternion(wire.quaternion).add(wire.position).applyQuaternion(mount.quaternion).add(mount.position)
    normal.applyQuaternion(wire.quaternion).applyQuaternion(mount.quaternion)
    own(body,()=>{releaseDetails(mount);other.dispose();control.dispose()})
    fixtures.set(this,power)
  })
  const sampler=vi.spyOn(Sculpture.prototype,'sample').mockImplementation(function(this:Sculpture,_,t){
    control.intensity=.03*t
    fixtures.get(this)!()
  })
  try{
    const points:Float32Array[]=[],frames:Float32Array[]=[]
    const layers=workshopMeshes(take,new Set(['test']),[.92,0,.46,.92],(kind,data)=>{
      if(data instanceof Float32Array&&kind==='mesh')points.push(data)
      if(kind==='lights')frames.push(data as Float32Array)
    })
    expect(layers.lights).toBe(2)
    expect([...layers.values()][0].at(-1)).toMatchObject({finish:'filament',emitter:[1,780],flex:false,color:0x584431})
    const v=points.at(-1)!
    expect(new Vector3().fromArray(v).distanceTo(start)).toBeLessThan(1e-8)
    expect(new Vector3().fromArray(v,3).distanceTo(normal)).toBeLessThan(1e-6)
    expect(frames[0]).toEqual(frames[3])
    expect(frames[0][16]).toBeCloseTo(.0276,6)
    expect(frames[1][16]).toBe(0)
    expect(frames[2][16]).toBeCloseTo(.0138,6)
  }finally{updater.mockRestore();sampler.mockRestore()}
})

it('holds the three reflector zones at the same brightness on short and tall stands beside a bulb',()=>{
  const parts=[part('lamp','bulb',[-.22,0,0]),...[.158,.288,.53,.686,.831,1.255,2.54].map(
    (height,i)=>part('spotlight','pin'+i,[.22*i,0,0],{height}))]
  const take:Take={machine:machine('Mixed lighting',parts,1,'room'),duration:1,fps:60,hz:240,
    samples:new Float32Array(),keys:[],computeMs:0,hits:[],circuit:parts.map(({id})=>({
      id,rows:[0,0,0,0,1,1,1,10000,120,0,0,2180],
    }))}
  expect(sceneContract(take.machine)).toBe('rg-scene/6')
  const times=[0,.21,.65,.21]
  const frames:Float32Array[]=[]
  const sections=workshopMeshes(take,new Set(parts.map(p=>p.id)),times,(kind,data)=>{
    if(kind==='lights')frames.push(data as Float32Array)
  })
  expect(sections.lights).toBe(parts.length)
  expect(frames[1]).toEqual(frames[3])
  const bindings=Array.from(sections.values()).flat().filter(s=>s.emitter)
  expect(bindings[0]).toMatchObject({finish:'filament',emitter:[0,282]})
  expect(bindings.slice(1).every(s=>s.finish==='reflector')).toBe(true)
  const studio=new Sculpture()
  try{
    studio.update(parts,[])
    for(const [index,time] of times.entries()){
      studio.sample(take,time)
      const live:number[][]=[]
      studio.root.traverse(node=>{
        if(node instanceof Mesh&&node.userData.emitter){
          const m=node.material
          live.push(m.emissive.clone().multiplyScalar(m.emissiveIntensity).toArray())
        }
      })
      expect(live).toHaveLength(22)
      expect(bindings).toHaveLength(live.length)
      for(const [i,s] of bindings.entries()){
        const [slot,units]=s.emitter!
        expect(slot).toBe(Math.ceil(i/3))
        const gain=s.finish==='reflector'?units/1024:units
        const level=[0,1,.218,1][index]
        const red=i?[11,6,3][(i-1)%3]:282*.052
        expect(Math.abs(live[i][0]-level*red)).toBeLessThan(.03)
        for(let c=0;c<3;c++)
          expect(frames[index][12*slot+4+c]*gain).toBeCloseTo(live[i][c],5)
      }
    }
  }finally{studio.dispose()}
})
