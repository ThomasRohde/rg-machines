import { beforeAll,expect,it,vi } from 'vitest'
import { Color,type Group,InstancedMesh,Matrix4,MeshStandardMaterial } from 'three/webgpu'
import { movingLayer } from '../src/art/detail'
import { retainPalette } from '../src/art/materials'
import { Sculpture } from '../src/viewport/sculpture'
import { machine,part } from '../src/collection/tools'
import { simulate } from '../src/physics/simulate'
import { workshopMeshes } from '../renderer/mesh'
import { sceneContract } from '../renderer/scene'

beforeAll(()=>retainPalette())

it('reconstructs particle colours, local transforms and visibility after a seek',async()=>{
  const rig=machine('Paper shower',[
    part('confetti','paper',[.046,0,.048],{yaw:.613}),
    part('marble','ball',[.027,.158,.061],{length:.024,mass:.016,material:'red'}),
  ],3.5)
  const take=await simulate(rig)
  const at=take.hits.find(h=>h.a==='paper'&&h.type==='signal')!.t
  const times=[0,at+.01,at+.46,at+1.37,at+2.9,at+.46,0]
  expect(sceneContract(rig)).toBe('rg-scene/3')
  const frames:Float32Array[]=[]
  const map=workshopMeshes(take,new Set(['paper']),times,(kind,data)=>{
    if(kind==='flex')frames.push(data as Float32Array)
  })
  const sections=map.get('paper:base')!.filter(s=>s.flex)
  const layers=sections.filter(s=>s.instances)
  expect(layers.length).toBe(6)
  expect(layers.reduce((n,s)=>n+s.instances!,0)).toBe(64)
  expect(frames).toHaveLength(times.length*sections.length)
  const model=new Sculpture()
  try{
    model.update(rig.parts,[])
    const mesh=model.root.children.flatMap(g=>g.children).find(o=>o instanceof InstancedMesh) as InstancedMesh
    const world=new Matrix4(),tint=new Color()
    for(const [f,time] of times.entries()){
      model.sample(take,time)
      model.root.updateMatrixWorld(true)
      const byColour=new Map<number,number[]>()
      for(let i=0;i<mesh.instanceMatrix.count;i++){
        mesh.getColorAt(i,tint)
        const colour=tint.multiply((mesh.material as MeshStandardMaterial).color).getHex()
        mesh.getMatrixAt(i,world)
        world.premultiply(mesh.matrixWorld)
        if(!byColour.has(colour))byColour.set(colour,[])
        const block=world.elements.filter((_,k)=>k%4!==3)
        if(!mesh.visible||i>=mesh.count||world.determinant()===0)block.fill(0)
        byColour.get(colour)!.push(...block)
      }
      for(const s of layers){
        const frame=frames[sections.length*f+sections.indexOf(s)]
        expect(frame).toEqual(new Float32Array(byColour.get(s.color)!))
        expect(frame.some(n=>n!==0)).toBe(true)
        if(f===2)expect(frame).not.toEqual(frames[sections.indexOf(s)])
        if(f===6)expect(frame).toEqual(frames[sections.indexOf(s)])
        if(f===5)expect(frame).toEqual(frames[sections.length*2+sections.indexOf(s)])
      }
    }
  }finally{model.dispose()}
})

it('streams a turning on a moving body once and seeks its full transform independently',async()=>{
  const rig=machine('Bearing',[part('weight','load',[.24,.42,-.45],{yaw:.53})],1)
  const take=await simulate(rig)
  const source=Sculpture.prototype.update,sample=Sculpture.prototype.sample
  const times=[.19,.25,0,.19,.16]
  let layer:Group
  const mount=vi.spyOn(Sculpture.prototype,'update').mockImplementation(function(this:Sculpture,...args){
    source.call(this,...args)
    const body=this.root.children[0] as Group
    layer=movingLayer(body,b=>b.cylinder(.012,.036,[0,0,0],'steel',64))
    layer.position.set(.085,.01,-.02)
  })
  const seek=vi.spyOn(Sculpture.prototype,'sample').mockImplementation(function(this:Sculpture,take,t){
    sample.call(this,take,t)
    layer.rotation.z=t*31
    layer.visible=t!==.25
  })
  try{
    const frames:Float32Array[]=[],stock:Float32Array[]=[]
    const layers=workshopMeshes(take,new Set(['load']),times,(type,data)=>{
      if(type==='flex')frames.push(data as Float32Array)
      if(type==='mesh'&&data instanceof Float32Array)stock.push(data)
    })
    expect(layers.get('load:0')!.filter(s=>s.flex)).toEqual([
      expect.objectContaining({finish:'steel',instances:1}),
    ])
    const proto=stock.at(-1)!
    expect(proto.length).toBeGreaterThan(300*8)
    expect(Math.hypot(proto[0],proto[2])).toBeCloseTo(.012,7)
    expect(frames).toHaveLength(times.length)
    expect(frames[0]).toEqual(frames[3])
    expect(frames[1]).toEqual(new Float32Array(12))
    for(const i of [0,2,4]){
      const f=frames[i],t=times[i]
      expect(f).toHaveLength(12)
      expect(f[0]).toBeCloseTo(Math.cos(.53)*Math.cos(31*t),6)
      expect(f[1]).toBeCloseTo(Math.sin(31*t),6)
      expect(f[9]).toBeCloseTo(.24+.085*Math.cos(.53)-.02*Math.sin(.53),6)
      const n=t*60,j=Math.floor(n)*7+1
      expect(f[10]).toBeCloseTo(take.samples[j]+(take.samples[j+7]-take.samples[j])*(n%1)+.01,6)
    }
  }finally{seek.mockRestore();mount.mockRestore()}
})
