import {beforeAll,expect,it} from 'vitest'
import {kinds,type Part,type Take} from '../src/model'
import {makePart,mechanisms,type Adjustable} from '../src/catalog/mechanisms'
import {machine} from '../src/collection/tools'
import {machineFrom} from '../src/documents/format'
import {property} from '../src/documents/fields'
import {round} from '../src/documents/placement'
import {retainPalette} from '../src/art/materials'
import {bodies} from '../src/physics/layout'
import {compileScene} from '../renderer/scene'

beforeAll(()=>retainPalette())

// Exercise the actual end stops in the inspector, including its rounding
// when converting display units back into metres, radians and kilograms.
function stops(p:Part,k:Adjustable){
  const {min,max,factor}=property(p,k)
  return [round(min/factor),round(max/factor)]
}

function check(p:Part){
  const design=machineFrom(machine('Construction',[p],1,'room'))
  const active=bodies(p).filter(b=>b.motion!=='fixed')
  const pose=active.flatMap(b=>[...b.pos,...b.rot])
  const take:Take={machine:design,keys:active.map(b=>b.key),duration:1,hz:240,fps:1,
    samples:new Float32Array([...pose,...pose]),hits:[],computeMs:0}
  const {objects}=compileScene(take,[.125])
  expect(objects.some(o=>o.sections?.length||o.profiles.length)).toBe(true)
  for(const o of objects){
    expect(o.shapes).toEqual([])
    expect([...o.pos,...o.rot,...o.profiles.flatMap(p=>p.points.flat())].every(Number.isFinite)).toBe(true)
  }
}

it.each(kinds)('compiles %s at the limits of each adjustable control',kind=>{
  const m=mechanisms[kind],p=makePart(kind,'case')
  p.yaw=-.73
  const dimensions=Object.fromEntries(m.fields.map(k=>[k,stops(p,k)]))
  // Geometry can also constrain dimensions that have no separate control.
  for(const [key,ends] of Object.entries(m.bounds??{}))dimensions[key]??=ends
  const parameters=Object.entries(m.parameters??{})
  for(const [key,ends] of Object.entries(dimensions))for(const value of ends){
    check({...p,[key]:value})
  }
  for(const [key,{min,max}] of parameters)for(const value of [min,max]){
    check({...p,tune:{...p.tune,[key]:value}})
  }
  // Combine the per-mechanism limits only. Independent unrestricted
  // settings can form assemblies larger than the room.
  if(m.bounds||m.parameters)for(const high of [false,true]){
    const geometry=Object.fromEntries(Object.entries(m.bounds??{}).map(([k,v])=>[k,v[high?1:0]]))
    const tune=Object.fromEntries(parameters.map(([k,v])=>[k,high?v.max:v.min]))
    check({...p,...geometry,...(p.tune?{tune}:{})})
  }
},60000)
