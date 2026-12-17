import {beforeAll,expect,it} from 'vitest'
import {Matrix3,Mesh,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {machine,part} from '../src/collection/tools'
import {simulate} from '../src/physics/simulate'
import {localPoint} from '../src/props/rig'
import {port} from '../src/props/water-layout'
import {Sculpture} from '../src/viewport/sculpture'
import {workshopMeshes} from '../renderer/mesh'
import {sceneContract} from '../renderer/scene'

beforeAll(()=>retainPalette())

it('keeps every live corner of a changing surface on a dry start, a stop and a rewind',async()=>{
  const wheel=part('waterwheel','mill',[.1,0,.026],{yaw:.617})
  const tank=part('tank','head',localPoint(wheel,[-.052,.32,.014]),{
    height:.082,length:.094,width:.076,tune:{rate:1460,fill:52}})
  tank.pos[0]-=port(tank)[0]
  const design=machine('Turning water',[wheel,tank],2)
  const take=await simulate(design)
  expect(sceneContract(design)).toBe('rg-scene/4')
  const times=[0,.24,.315,.41,1.9,.315,0]
  const frames:Float32Array[]=[]
  const sections=workshopMeshes(take,new Set(['mill']),times,(type,data)=>{
    if(type==='flex')frames.push(data as Float32Array)
  }).get('mill:base')!.filter(s=>s.flex)
  const slot=sections.findIndex(s=>s.topology)
  const {topology,triangles,vertices,finish}=sections[slot]
  expect(finish).toBe('liquid')
  expect(topology).toHaveLength(times.length)
  expect(vertices).toBe(triangles*3)
  expect(triangles).toBeGreaterThanOrEqual(Math.max(...topology!.map(([,f])=>f)))
  // A dry seek must reserve the same primitive ranges as a whole
  // sequence. A sample-dependent maximum changes ray hits on replay.
  const dry=workshopMeshes(take,new Set(['mill']),[0],()=>{}).get('mill:base')!.find(s=>s.topology)!
  expect(dry.topology).toEqual([[0,0]])
  expect(dry.triangles).toBe(triangles)
  expect(dry.vertices).toBe(vertices)
  expect(new Set(topology!.map(([,f])=>f)).size).toBeGreaterThan(3)
  const at=(index:number)=>frames[index*sections.length+slot]
  expect(Buffer.from(at(2).buffer).equals(Buffer.from(at(5).buffer))).toBe(true)
  const model=new Sculpture()
  try{
    model.update(design.parts,[])
    for(const [i,t] of times.entries()){
      model.sample(take,t)
      model.root.updateMatrixWorld(true)
      const meshes:Mesh[]=[]
      model.root.traverseVisible(node=>{
        if(node instanceof Mesh&&node.userData.remesh)meshes.push(node)
      })
      const data=at(i)
      const [count,faces]=topology![i]
      expect(data.byteLength).toBe(count*32+12*faces)
      if(!t||t>1){
        expect(meshes).toHaveLength(0)
        expect(data.byteLength).toBe(0)
        continue
      }
      expect(meshes).toHaveLength(1)
      const mesh=meshes[0],g=mesh.geometry
      const normal=new Matrix3().getNormalMatrix(mesh.matrixWorld)
      expect(g.drawRange.count).toBe(3*faces)
      const ids=new Uint32Array(data.buffer,count*32)
      expect(ids.every((v,k)=>v===g.index!.array[k]&&v<count)).toBe(true)
      const out=new Float32Array(count*8),v=new Vector3()
      for(let j=0;j<count;j++){
        v.fromBufferAttribute(g.getAttribute('position'),j).applyMatrix4(mesh.matrixWorld).toArray(out,j*8)
        v.fromBufferAttribute(g.getAttribute('normal'),j).applyNormalMatrix(normal).toArray(out,j*8+3)
      }
      expect(out.every((v,k)=>v===data[k])).toBe(true)
    }
  }finally{model.dispose()}
},15000)
