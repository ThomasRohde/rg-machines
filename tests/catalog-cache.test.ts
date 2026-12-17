import {mkdtempSync,readdirSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {clearGeometry} from '../renderer/job'
import {beforeAll,expect,it} from 'vitest'
import {retainPalette} from '../src/art/materials'
import {part,machine} from '../src/collection/tools'
import {simulate} from '../src/physics/simulate'
import {localPoint} from '../src/props/rig'
import {port} from '../src/props/water-layout'
import {compileScene,stageScene} from '../renderer/scene'
import type {FitExposures} from '../renderer/mesh'

beforeAll(()=>retainPalette())

it('reserves deformation, changing topology and lights before sampling a long film',async()=>{
  const wheel=part('waterwheel','mill',[.1,0,.026],{yaw:.617})
  const tank=part('tank','head',localPoint(wheel,[-.052,.32,.014]),{
    height:.082,length:.094,width:.076,tune:{rate:1460,fill:52}})
  tank.pos[0]-=port(tank)[0]
  const take=await simulate(machine('A light on the water',[
    wheel,tank,part('candle','candle',[-.27,0,.1]),part('confetti','paper',[-.19,0,-.17])],2))
  function read(times:number[],fit?:FitExposures){
    const packets:Buffer[]=[]
    const scene=compileScene(take,times,(type,data)=>{
      if(type==='lights'||type==='flex')packets.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength))
    },fit)
    return {scene,packets}
  }
  const sample=[0,.315,1.9,.315]
  const reference=read(sample)
  const {objects,lights}=reference.scene
  expect(lights).toBe(1)
  const layers=objects.flatMap(o=>o.sections??[]).filter(s=>s.flex)
  expect(layers.some(s=>s.topology)).toBe(true)
  expect(layers.some(s=>s.instances)).toBe(true)
  const stride=layers.reduce((sum,s)=>sum+(s.topology?108*s.triangles:
    s.instances?48*s.instances:32*s.vertices),48*lights!)
  const limit=Math.floor(4*1024**3/stride)
  const requested=Array.from({length:limit+1},(_,i)=>i/limit)
  let calls=0
  const fitted=read(requested,n=>{
    calls++
    expect(n).toBe(limit)
    return sample
  })
  expect(calls).toBe(1)
  expect(fitted.packets.length).toBe(sample.length*(layers.length+1))
  expect(fitted.packets.every((p,i)=>p.equals(reference.packets[i]))).toBe(true)
  expect(fitted.scene.objects).toEqual(objects)
  // The CPU check reads geometry and the topology table. It must not
  // stage unused GPU streams or discard a file from a different step.
  const work=mkdtempSync(join(tmpdir(),'RG batch ')),manifest=join(work,'job.json')
  try{
    writeFileSync(manifest,'{}')
    const check=stageScene(take,work,requested,{check:true,fit:()=>sample})
    expect(check).toEqual(reference.scene)
    expect(readdirSync(work).sort()).toEqual(['job.json','job.mesh'])
    clearGeometry({work})
    const full=stageScene(take,work,sample)
    expect(full).toEqual(reference.scene)
    expect(readdirSync(work)).toEqual(expect.arrayContaining(['job.mesh','job.lights','job.flex']))
    clearGeometry({work})
    expect(readdirSync(work)).toEqual(['job.json'])
  }finally{
    clearGeometry({work})
    unlinkSync(manifest)
    rmdirSync(work)
  }
  expect(()=>read(requested,()=>requested)).toThrow('Invalid exposure selection')
  expect(()=>read(requested,()=>[])).toThrow('Invalid exposure selection')
},30000)
