import { beforeAll,expect,it } from 'vitest'
import { InstancedMesh,Matrix4,Mesh,Vector3 } from 'three/webgpu'
import type { Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { makeAWish } from '../src/collection/wish'
import { cues } from '../src/cinema/voices'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { workSurfaceHeight } from '../src/physics/surfaces'
import { badgeStock,chargeFloor,wick } from '../src/props/wish-layout'
import { Sculpture } from '../src/viewport/sculpture'
import { replay } from './catalog-check'

beforeAll(()=>retainPalette())

it('records the whole party and retains the air and contact sources',async()=>{
  const {scene,take}=await replay(makeAWish())
  expect(scene.contract).toBe('rg-scene/3')
  expect(scene.lights).toBe(1)
  expect(take.keys).toHaveLength(4)
  const signals=take.hits.filter(h=>h.type==='signal')
  expect(signals.map(h=>h.a)).toEqual(['cup','pump','candle','wheel','party'])
  expect(signals.slice(2).map(h=>h.b)).toEqual(['pump','pump','wheel'])
  expect(cues(take).filter(c=>c.signal).map(c=>c.signal).sort()).toEqual(['bellows','candle','confetti','cup','pinwheel'])
  const wheel=take.machine.parts.find(p=>p.kind==='pinwheel')!
  const bead=bodies(wheel)[1].shapes.find(s=>s.tag==='bead')!
  const q=new Vector3()
  checkLaunch(take,(model)=>{
    const g=model.root.children.find(o=>o.userData.key==='wheel:0')!
    return {centre:q.set(...bead.pos).applyQuaternion(g.quaternion).add(g.position),radius:bead.size[0]/2}
  })
})

it.each([[.016,.19],[.08,.036]])('keeps the wax below the wick and seats the flame at %s m',async(length,height)=>{
  const candle=part('candle','wax',[0,0,0],{height,length,tune:{wind:9}})
  const {take,scene}=await replay(machine('Taper',[candle,part('marble','ball',[.15,.064,0])],1))
  expect(take.hits.some(h=>h.a==='wax')).toBe(false)
  const sections=scene.objects.find(o=>o.key==='wax:base')!.sections!
  expect(sections.filter(s=>s.flex).map(s=>s.finish)).toEqual(expect.arrayContaining(['flame','core','smoke','ember']))
  const model=new Sculpture()
  try{
    model.update(take.machine.parts,[])
    const flame=new Vector3(),tip=new Vector3(...wick(candle))
    for(const t of [0,.231,.917,1]){
      model.sample(take,t)
      model.root.updateMatrixWorld(true)
      const group=model.root.children.find(g=>g.userData.key==='wax:base')!
      let wax=0,base=Infinity
      group.traverse(mesh=>{
        if(!(mesh instanceof Mesh))return
        const data=mesh.geometry.getAttribute('position')
        if(mesh.material.name==='wax')for(let i=0;i<data.count;i++)wax=Math.max(wax,data.getY(i))
        if(mesh.material.name==='flame')for(let i=0;i<data.count;i++){
          flame.fromBufferAttribute(data,i).applyMatrix4(mesh.matrixWorld)
          base=Math.min(base,flame.distanceTo(tip))
        }
      })
      expect(wax).toBeCloseTo(height,7)
      expect(base).toBeLessThan(1e-7)
    }
  }finally{model.dispose()}
})

it('leaves the paper loaded under a sub-threshold strike',async()=>{
  const {take}=await replay(machine('Soft tap',[
    part('confetti','party',[0,0,0],{tune:{threshold:20}}),
    part('marble','light',[-.02,.156,0],{length:.012,mass:.002,material:'red'}),
  ],1))
  expect(take.hits.some(h=>h.type==='impact')).toBe(true)
  expect(take.hits.some(h=>h.type==='signal')).toBe(false)
})

it.each([[.061,.084],[.0305,.21],[.1525,.053]])('clears the marble and the %s m drum before settling',async(length,height)=>{
  const party=part('confetti','party',[0,0,0],{length,height,material:'brass'})
  const {radius,depth,z,y}=badgeStock(party)
  expect(y-radius).toBeGreaterThan(.125*height)
  expect(y+radius).toBeLessThan(.88*height)
  expect(z-depth).toBeLessThan(.41*length)
  const ball=part('marble','ball',[-length*.329,height+.072,0],{length:.024,mass:.017,material:'red'})
  const {take}=await replay(machine('Pop',[party,ball],3))
  checkLaunch(take,model=>({centre:model.root.children.find(g=>g.userData.key==='ball:0')!.position,radius:.012}))
})

/** Test the corners and the nearest point of each oriented slip through
 * the impulse and descent. A point at its centre misses rim and edge clips. */
function checkLaunch(take:Take,striker:(s:Sculpture)=>{centre:Vector3,radius:number}){
  const p=take.machine.parts.find(part=>part.kind==='confetti')!
  const t0=take.hits.find(h=>h.a===p.id&&h.type==='signal')!.t
  const model=new Sculpture()
  const pose=new Matrix4(),inverse=new Matrix4(),point=new Vector3(),relative=new Vector3()
  try{
    model.update(take.machine.parts,[])
    const drum=model.root.children.find(g=>g.userData.key==='party:base')!
    const paper=drum.children.find(o=>o instanceof InstancedMesh) as InstancedMesh
    const pad=drum.getObjectByName('detail/midnight')!.parent!
    expect(paper.count).toBe(64)
    const stock=paper.geometry
    stock.computeBoundingBox()
    const box=stock.boundingBox!
    let min=Infinity,clearance=Infinity,peak=0,last=0
    const ends:Vector3[]=[]
    for(let i=0;i<=(take.duration-t0)*240;i+=i<36?1:4){
      model.sample(take,t0+i/240)
      const {centre,radius}=striker(model)
      relative.subVectors(centre,drum.position)
      if(!i)expect(pad.position.y).toBeCloseTo(chargeFloor(p),8)
      if(i>14)expect(pad.position.y).toBeCloseTo(p.height,8)
      for(let j=0;j<paper.count;j++){
        paper.getMatrixAt(j,pose)
        point.copy(relative).applyMatrix4(inverse.copy(pose).invert())
        point.clamp(box.min,box.max).applyMatrix4(pose)
        clearance=Math.min(clearance,point.distanceTo(relative)-radius)
        for(let mask=0;mask<8;mask++){
          point.set((mask&1?box.min:box.max).x,(mask&2?box.min:box.max).y,(mask&4?box.min:box.max).z)
            .applyMatrix4(pose)
          const r=Math.hypot(point.x,point.z)
          const ground=workSurfaceHeight(take.machine.space,point.x+p.pos[0],point.z+p.pos[2])!
          const support=r<.363*p.length?pad.position.y:r<.41*p.length?p.height:r<.5*p.length?.125*p.height:ground
          min=Math.min(min,point.y-support)
          peak=Math.max(peak,point.y)
        }
        if(i+4>(take.duration-t0)*240){
          ends.push(new Vector3().setFromMatrixPosition(pose))
          last=Math.max(last,Math.abs(point.y-workSurfaceHeight(take.machine.space,point.x+p.pos[0],point.z+p.pos[2])!))
        }
      }
    }
    expect(peak).toBeGreaterThan(p.height+.14)
    expect(clearance).toBeGreaterThan(-1e-6)
    expect(min).toBeGreaterThan(-1e-6)
    expect(last).toBeLessThan(.00026)
    expect(ends).toHaveLength(64)
    for(const [i,v] of ends.entries())expect(ends.slice(i+1).every(w=>w.distanceTo(v)>.08*p.length)).toBe(true)
  }finally{model.dispose()}
}
