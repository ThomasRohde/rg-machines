import {beforeAll,expect,it} from 'vitest'
import {retainPalette} from '../src/art/materials'
import {scenes} from '../src/collection'
import {breakfast,room} from '../src/physics/examples'
import {recordedBodies} from '../src/physics/layout'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

// Follow the workshop menu, including future examples. All parts must
// have finished surfaces after taking both file paths through the reader.
const examples=[{slug:'table',build:breakfast},{slug:'room',build:room},...scenes]

it.each(examples)('preserves $slug and compiles every authored part after a seek',async({build})=>{
  const machine=build()
  const {scene,take}=await replay(machine)
  expect(take.machine.parts.map(p=>p.id)).toEqual(machine.parts.map(p=>p.id))
  expect(take.fps).toBe(240)
  expect(take.duration).toBe(machine.duration)
  expect(take.hits.length).toBeGreaterThan(0)
  const byKey=new Map(scene.objects.map(o=>[o.key,o]))
  expect(byKey.size).toEqual(scene.objects.length)
  let bound=0
  for(const p of take.machine.parts){
    let faces=0
    for(const body of recordedBodies(p,take)){
      const object=byKey.get(body.key)!
      expect(object?.kind,body.key).toBe(p.kind)
      expect(object.material,body.key).toBe(p.material)
      expect(object.shapes,body.key).toEqual([])
      if(object.index!==undefined)expect(take.keys[object.index]).toBe(body.key)
      faces+=object.sections?.reduce((sum,s)=>sum+s.triangles,0)??0
      faces+=object.profiles.reduce((sum,s)=>sum+s.points.length-1,0)
      bound++
    }
    expect(faces,p.id).toBeGreaterThan(0)
  }
  expect(bound).toBe(scene.objects.length)
},60000)
