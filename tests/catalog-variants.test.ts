import { afterEach,beforeAll,describe,expect,it,vi } from 'vitest'
import { Plate } from '../src/art/joinery'
import { catalog,families } from '../src/catalog/inventory'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { machine,part } from '../src/collection/tools'
import { machineFrom } from '../src/documents/format'
import { filmKinds,unsupportedParts,workshopGeometry } from '../src/documents/filmSupport'
import { compileScene } from '../renderer/scene'
import type { Take } from '../src/model'

beforeAll(()=>retainPalette())
afterEach(()=>vi.restoreAllMocks())

// Exercise every concrete shelf choice, including presets with a different
// finish from their default. This is a construction fixture at rest. The
// simulation and film tests exercise movement and event timelines separately.
describe.each(families.filter(f=>filmKinds.includes(f.kind)))('$name geometry',family=>{
  it('binds every body and emits valid sections for each preset and finish',()=>{
    const panels=vi.spyOn(Plate.prototype,'finish')
    for(const variant of family.variants)for(const finish of family.finishes){
      const choice=catalog.choose(family.id,variant.id,finish)
      const p={...catalog.sample(choice),id:'subject',yaw:.37}
      const design=machineFrom(machine('Construction',[p,part('marble','reference',[.51,.05,.22],{material:'red'})],1))
      const context=[family.id,variant.id,finish].join('/')
      expect(unsupportedParts(design),context).toEqual([])
      const required=workshopGeometry(design).has(p.id)
      const layout=bodies(p)
      const moving=design.parts.flatMap(bodies).filter(b=>b.motion!=='fixed')
      const frame=moving.flatMap(b=>[...b.pos,...b.rot])
      const take:Take={machine:design,keys:moving.map(b=>b.key),
        duration:1,computeMs:0,hz:240,fps:1,hits:[],samples:new Float32Array([...frame,...frame])}
      let geometry=0,flex=0,lights=0,grain=0
      const scene=compileScene(take,[0,1],(stream,data)=>{
        if(stream==='mesh')geometry+=data.byteLength
        else if(stream==='flex')flex+=data.byteLength
        else if(stream==='grain')grain+=data.byteLength
        else lights+=data.byteLength
      })

      // The face is still rectangular before its cutouts. A line with
      // swapped dimensions can extend into the air as a detached strip.
      if(p.kind==='escapement')expect(panels).toHaveBeenCalled()
      for(const [i,[,w,h]] of panels.mock.calls.entries()){
        const plate=panels.mock.contexts[i] as Plate
        for(const hole of plate['surface'].extractPoints(1).holes){
          const excess=Math.max(...hole.map(({x,y})=>Math.max(Math.abs(x)-w/2,Math.abs(y)-h/2)))
          expect(excess,context+' inlay '+i).toBeLessThan(1e-8)
        }
      }
      panels.mockClear()
      expect(lights,context).toBe(96*(scene.lights??0))
      const objects=scene.objects.slice(0,-1)
      expect(objects.map(o=>o.key),context).toEqual(layout.map(b=>b.key))
      expect(objects.map(o=>o.pos),context).toEqual(layout.map(b=>b.pos))
      expect(objects.map(o=>o.rot),context).toEqual(layout.map(b=>b.rot))
      expect(objects.every(o=>o.material===p.material),context).toBe(true)
      const all=scene.objects.flatMap(o=>o.sections??[])
      expect(grain,context).toBe(all.some(s=>s.porous)?256*256*4:0)
      expect(geometry,context).toBe(all.reduce((n,s)=>n+(s.topology?0:32*s.vertices+12*s.triangles),0))
      expect(flex,context).toBe(all.filter(s=>s.flex).reduce((n,s)=>n+(s.topology?
        s.topology.reduce((total,[v,f])=>total+32*v+12*f,0):2*(s.instances?48*s.instances:32*s.vertices)),0))
      if(!required){
        expect(objects.every(o=>o.shapes.length || o.profiles.length || o.track),context).toBe(true)
        continue
      }
      const sections=objects.flatMap(o=>o.sections??[])
      expect(sections.length,context).toBeGreaterThan(0)
      expect(objects.every(o=>o.sections!==undefined && !o.shapes.length),context).toBe(true)
      expect(sections.every(s=>s.finish && s.vertices>0 && s.triangles>0 &&
        Number.isInteger(s.color) && s.color>=0 && s.color<=0xffffff &&
        s.roughness>=0 && s.roughness<=1 && s.metalness>=0 && s.metalness<=1),context).toBe(true)
    }
  },15000)
})
