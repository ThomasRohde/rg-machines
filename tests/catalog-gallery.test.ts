import {beforeAll,expect,it} from 'vitest'
import {Box3,Mesh} from 'three/webgpu'
import {Build,disposeGroup} from '../src/art/craft'
import {gallery,sides} from '../src/art/furnishings'
import {retainPalette,surface} from '../src/art/materials'
import {machine,part} from '../src/collection/tools'
import {rearCut,roomFloor,roomGallery,sideCut,workshopSurfaces} from '../src/physics/surfaces'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

it('keeps every cabinet, wall, handle and leaf beyond the work surface',()=>{
  const back=roomFloor.pos[2]-roomFloor.size[2]/2
  const side=roomFloor.size[0]/2
  expect(rearCut).toBeLessThan(back)
  expect(sideCut).toBeGreaterThan(side)
  for(const s of [-1,0,1] as const){
    const b=new Build(),glass=surface('warmWhite'),plaster=surface('ivory')
    if(s)sides(b,s,glass,plaster)
    else gallery(b,glass,plaster)
    const group=b.finish('Gallery')
    let near=Infinity,low=Infinity
    try{
      for(const m of group.children)if(m instanceof Mesh){
        const a=m.geometry.attributes.position
        for(let i=0;i<a.count;i++){
          near=Math.min(near,s?s*a.getX(i)-sideCut:rearCut-a.getZ(i))
          low=Math.min(low,a.getY(i))
        }
      }
      expect(near).toBeGreaterThan(.005)
      expect(near).toBeLessThan(1)
      expect(low).toBeCloseTo(-roomGallery.step,6)
    }finally{disposeGroup(group)}
  }
})

it('seats the window tree on the aisle with its own shadow, clear of the playing surface',()=>{
  const wall=new Build(),pot=new Build()
  sides(wall,-1,surface('warmWhite'),surface('ivory'),pot)
  const glass=wall.finish('Wall',false),tree=pot.finish('Tree')
  try{
    const bounds=new Box3().setFromObject(tree)
    expect(bounds.min.y).toBeCloseTo(-roomGallery.step,6)
    expect(bounds.max.x).toBeLessThan(-sideCut)
    expect(tree.children.every(m=>m.castShadow)).toBe(true)
    expect(glass.children.every(m=>!m.castShadow)).toBe(true)
  }finally{disposeGroup(glass);disposeGroup(tree)}
})

it('shares the recessed aisle with both workers while preserving the original floor',async()=>{
  for(const space of ['table','room'] as const){
    const {scene}=await replay(machine('Floor',[part('marble','ball',[0,.21,0])],1,space))
    expect(scene.surfaces).toEqual(workshopSurfaces(space))
    expect(scene.gallery).toEqual(space==='room'?roomGallery:undefined)
  }
})
