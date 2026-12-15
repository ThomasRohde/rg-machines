import { beforeAll,expect,it } from 'vitest'
import { Color,InstancedMesh,Matrix4,MeshStandardMaterial } from 'three/webgpu'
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
