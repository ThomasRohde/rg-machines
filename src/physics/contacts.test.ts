import R from '@dimforge/rapier3d-deterministic-compat'
import { expect,it } from 'vitest'
import { contact,gauge,type Surface } from './contacts'
import { roomFloor } from './surfaces'

// A 48 mm weight nearly upright on the wide room floor. At this
// recorded pose the scaled convex query returned a 98.9 mm diagonal
// instead of the 0.01 mm vertical contact under the rounded foot.
it('seats a grazing cylinder on the bench without a sideways jump',async()=>{
  await R.init()
  const world=new R.World({x:0,y:-9.81,z:0})
  try{
    const mount=(desc:R.ColliderDesc):Surface=>{
      const body=world.createRigidBody(R.RigidBodyDesc.fixed())
      return {body,collider:world.createCollider(desc,body),mass:Infinity}
    }
    const [x,y,z]=roomFloor.size
    const slab=mount(R.ColliderDesc.cuboid(x/2,y/2,z/2).setTranslation(...roomFloor.pos))
    const foot=mount(R.ColliderDesc.roundCylinder(.00078752,.02307552,.00092448)
      .setTranslation(-.2767189145088196,.002311727963387966,.2676486372947693)
      .setRotation({x:-.005353105720132589,y:.000026486679416848347,z:-.012091710232198238,w:.9999125599861145}))
    const stock=new Map([slab,foot].map(s=>[s,gauge(s)]))
    const h=contact(slab,foot,stock)!
    expect(h.distance).toBeCloseTo(-.01,2)
    expect(h.normal1.y).toBeCloseTo(1,4)
  }finally{world.free()}
})
