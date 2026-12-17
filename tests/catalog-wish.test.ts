import { beforeAll,expect,it } from 'vitest'
import { Mesh,Quaternion,Vector3 } from 'three/webgpu'
import type { Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { makeAWish } from '../src/collection/wish'
import { cues } from '../src/cinema/voices'
import { retainPalette } from '../src/art/materials'
import { Sculpture } from '../src/viewport/sculpture'
import { bodies } from '../src/physics/layout'
import { eyelets } from '../src/props/anchors'
import { boltStock,cupStock,throat } from '../src/props/wish-layout'
import { travel } from './catalog-hinges'
import { replay } from './catalog-check'

beforeAll(()=>retainPalette())

function firstStroke(slack=false){
  const rig=makeAWish().parts.filter(p=>!['wheel','candle','party'].includes(p.id))
  const band=rig.find(p=>p.kind==='band')!
  if(slack)band.length=.26
  return machine('First stroke',rig,2)
}

function wallClearance(t:Take,id:string){
  const box=t.machine.parts.find(p=>p.id===id)!
  const ball=t.machine.parts.find(p=>p.kind==='marble')!
  const walls=bodies(box)[1].shapes
  let closest=Infinity
  const p=new Vector3(),q=new Quaternion()
  for(let i=0;i<t.samples.length;i+=7*t.keys.length){
    const j=i+t.keys.indexOf(id+':0')*7
    p.fromArray(t.samples,i+t.keys.indexOf(ball.id+':0')*7)
      .sub(new Vector3().fromArray(t.samples,j)).applyQuaternion(q.fromArray(t.samples,j+3).invert())
    for(const {size,pos} of walls){
      const separation=p.toArray().map((x,k)=>Math.max(0,Math.abs(x-pos[k])-size[k]/2))
      closest=Math.min(closest,Math.hypot(...separation)-ball.length*.5)
    }
  }
  expect(closest).toBeLessThan(.0001)
  expect(closest).toBeGreaterThan(-.00005)
}

it('tips the open cup, draws down the pump and preserves both events through a seek',async()=>{
  const rig=firstStroke()
  const tie=rig.parts.find(p=>p.id==='tie')!
  for(const end of tie.ends!){
    const mount=rig.parts.find(p=>p.id===end!.part)!
    const stud=eyelets(mount).find(v=>v.label.endsWith('stud'))!
    expect(stud.eye.body).toBe(end!.body)
    stud.eye.local.forEach((v,i)=>expect(v).toBeCloseTo(end!.local[i],8))
  }
  const {take,scene}=await replay(rig,t=>wallClearance(t,'cup'))
  const tip=travel(take,'cup')
  // The bored bush has 5% radial clearance around the trunnion.
  const pin=cupStock(rig.parts.find(p=>p.kind==='cup')!).t
  expect(tip.drift).toBeLessThan(pin*.05)
  expect(tip.lo).toBeLessThan(-1)
  expect(tip.lo).toBeGreaterThan(-1.24001)
  const belt=scene.objects.find(o=>o.key==='tie:base')!.sections![0]
  expect(belt.flex).toBe(true)
  expect(belt.triangles).toBe(belt.vertices*2) // no open seam
  expect(cues(take).filter(c=>c.signal).map(c=>c.signal).sort()).toEqual(['bellows','cup'])
})

it.each([false,true])('keeps both returns on their studs and clear of the moving stock, slack %s',async slack=>{
  const {take}=await replay(firstStroke(slack))
  const sculpture=new Sculpture()
  try{
    sculpture.update(take.machine.parts,[])
    const get=(key:string)=>sculpture.root.children.find(o=>o.userData.key===key)!
    const root=get('tie:base')
    const strand=(root.children[0] as Mesh).geometry.getAttribute('position')
    const supports=take.machine.parts.filter(p=>p.kind==='cup'||p.kind==='bellows').flatMap(bodies)
    const v=new Vector3()
    let depth=-Infinity,gap=0
    // At 120 Hz include the approach, stop, rebound and recovery.
    for(let i=96;i<=174;i++){
      sculpture.sample(take,i/120)
      sculpture.root.updateMatrixWorld(true)
      for(const b of supports){
        const inverse=get(b.key).matrixWorld.clone().invert().multiply(root.matrixWorld)
        for(let j=0;j<strand.count;j++){
          v.fromBufferAttribute(strand,j).applyMatrix4(inverse)
          for(const s of b.shapes)if(s.type==='box')
            depth=Math.max(depth,Math.min(s.size[0]*.5-Math.abs(v.x-s.pos[0]),
              s.size[1]*.5-Math.abs(v.y-s.pos[1]),s.size[2]*.5-Math.abs(v.z-s.pos[2])))
        }
      }
      for(const knot of root.children.slice(1)){
        let best=Infinity
        for(let j=0;j<strand.count;j++)
          best=Math.min(best,v.fromBufferAttribute(strand,j).distanceTo(knot.position))
        gap=Math.max(gap,best)
      }
    }
    expect(gap).toBeLessThan(.00294)
    expect(depth).toBeLessThan(.00001)
    expect(take.hits.some(h=>h.a==='pump'&&h.type==='signal')).toBe(!slack)
  }finally{sculpture.dispose()}
})

it('allows the whole cup sweep above the foot and a continuous passage through the guides',()=>{
  for(const length of [.058,.116,.29])for(const height of [.046,.092,.23])for(const width of [.038,.19]){
    const p=part('cup','cup',[0,0,0],{height,width,length})
    const {limit,bottom}=cupStock(p)
    for(let i=0;i<=72;i++){
      const angle=limit*i/72
      expect(height-length*.5*Math.sin(angle)-bottom*Math.cos(angle)).toBeGreaterThan(.07*height)
    }
    for(const pin of bodies(p)[0].shapes.filter(s=>s.tag==='axle'))
      expect(Math.abs(pin.pos[2])-pin.size[1]*.5).toBeCloseTo(width*.5,8)
  }
  for(const length of [.056,.112,.28])for(const height of [.013,.065])for(const width of [.013,.065]){
    const {post,grip,r}=boltStock(part('bolt','bolt',[0,0,0],{height,width,length}))
    expect(length*.165+post).toBeLessThan(length*(.24-.0425*1.115))
    expect(grip).toBeGreaterThan(post)
    expect(r*1.29).toBeLessThan(Math.min(.34*height,.445*width))
  }
})

it('holds a heavy load at full compression without cutting through the press',async()=>{
  const p=part('bellows','pump',[0,0,0],{height:.088,tune:{spring:12}})
  const {take,moving,flex}=await replay(machine('Compress',[p,
    part('marble','ball',[0,.249,0],{length:.039,mass:.11,material:'steel'})],1.5),
    t=>wallClearance(t,'pump'))
  const levels=take.samples.filter((_,i)=>i%14===1)
  expect(Math.min(...levels)).toBeCloseTo(p.height*.4625,5)
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['pump'])
  expect(moving.map(m=>m.finish).sort()).toEqual(['ebony','faded','red','scarlet'])
  // The valley of the lowest and highest fold stays seated on each board.
  const positions=flex[moving.findIndex(m=>m.finish==='ebony')].filter((_,i)=>i%8===1)
  expect(Math.min(...positions)).toBeCloseTo(p.height*.115,6)
  expect(Math.max(...positions)).toBeCloseTo(p.height*.405,5)
  for(const height of [.036,.18])for(const width of [.038,.19])
    expect(throat({...p,height,width})*1.18).toBeLessThan(Math.min(width*.21,height*.085))
})

it('runs the bolt to both sides of centre and seats the stop after impact',async()=>{
  const bolt=part('bolt','bolt',[.23,0,0])
  const {take}=await replay(machine('Release',[bolt,
    part('pendulum','striker',[.137,0,0],{height:.163,angle:-.85,mass:.08})],1.5))
  const positions=take.samples.filter((_,i)=>i%14===0)
  expect(Math.max(...positions)).toBeCloseTo(.23+.165*bolt.length,6)
  expect(Math.min(...positions)).toBeLessThan(.222)
  expect(Math.min(...positions)).toBeGreaterThan(.23-.165*bolt.length-.000001)
  expect(cues(take).some(c=>c.signal==='bolt')).toBe(true)
})
