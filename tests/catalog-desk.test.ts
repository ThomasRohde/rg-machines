import { beforeAll,expect,it } from 'vitest'
import { Mesh,Quaternion,Vector3 } from 'three/webgpu'
import { retainPalette } from '../src/art/materials'
import { part,machine } from '../src/collection/tools'
import { pencilEscape } from '../src/collection/pencil'
import { clampJoint } from '../src/props/clamp'
import { openAngle } from '../src/props/pencil-layout'
import { simulate } from '../src/physics/simulate'
import { bodies } from '../src/physics/layout'
import { cues } from '../src/cinema/voices'
import { Sculpture } from '../src/viewport/sculpture'
import { replay } from './catalog-check'
import { travel } from './catalog-hinges'

beforeAll(()=>retainPalette())

it('plays the coin, catch, pencil and case through both recording formats and a seek',async()=>{
  const {take,flex,moving}=await replay(pencilEscape(),record=>{
    const clip=travel(record,'catch'),lid=travel(record,'case')
    expect(clip.lo).toBeGreaterThan(-1e-6)
    expect(clip.hi).toBeCloseTo(.57,5)
    expect(lid.hi).toBeCloseTo(openAngle,5)
    expect(lid.last).toBeCloseTo(openAngle,5)
    expect(Math.max(clip.drift,lid.drift)).toBeLessThan(.0001)
    expect(record.hits.filter(h=>h.type==='signal').map(h=>[h.a,h.b])).toEqual([['catch',''],['case','lead']])
  })
  expect(cues(take).filter(c=>c.signal).map(c=>c.signal)).toEqual(['clothespin','pencilcase'])
  const coil=moving.findIndex(s=>s.finish==='steel')
  expect(coil).toBeGreaterThanOrEqual(0)
  const center=(v:Float32Array,i:number)=>{
    const point=new Vector3()
    for(let j=0;j<12;j++)point.add(new Vector3().fromArray(v,(i*12+j)*8))
    return point.divideScalar(12)
  }
  const start=flex[moving.length+coil]
  expect(center(flex[coil],0).distanceTo(center(start,0))).toBeLessThan(1e-7)
  expect(center(flex[coil],136).distanceTo(center(start,136))).toBeGreaterThan(.003)
  expect(moving.filter((_,i)=>!Buffer.from(flex[i].buffer as ArrayBuffer)
    .equals(Buffer.from(flex[moving.length+i].buffer as ArrayBuffer))).length).toBeGreaterThanOrEqual(3)
})

it('allows the lever to return and keeps the heel and fixed spring leg clear at both limits',async()=>{
  for(const [length,height,width] of [[.3125,.019,.055],[.0625,.095,.011],[.125,.038,.022]]){
    const p=part('clothespin','clip',[0,0,0],{length,height,width})
    const {stop,pivot,depth,r,wire,gap}=clampJoint(p)
    const s=Math.sin(stop),c=Math.cos(stop)
    expect(pivot-s*length*.5-depth*c).toBeGreaterThanOrEqual(-1e-9)
    expect(pivot-(s*length*.407+depth)/c).toBeGreaterThanOrEqual(height*.105-1e-9)
    expect(gap*c-depth*s-r-wire).toBeGreaterThan(0)
  }
  const {take}=await replay(machine('Release',[
    part('clothespin','clip',[0,0,0],{width:.029,height:.051,yaw:.14,tune:{spring:.062}}),
    part('marble','ball',[-.047,.166,.007],{length:.036,mass:.061,material:'steel',bounce:.49}),
  ],1.5))
  const t=travel(take,'clip')
  expect(t.hi).toBeCloseTo(.57,5)
  expect(t.last).toBeCloseTo(0,4)
  expect(take.hits.filter(h=>h.type==='signal')).toHaveLength(1)
})

it('supports the dead load with joint friction and keeps a subthreshold case open',async()=>{
  const fixed=part('ruler','stay',[-.124,0,-.224],{angle:.91,width:.036,material:'ivory',tune:{drag:85}})
  const design=machine('Latch',[
    part('pencilcase','chest',[.216,0,0],{tune:{threshold:80}}),
    part('marble','ball',[.221,.063,0],{length:.017,mass:.011,material:'steel'}),
    part('ruler','swing',[-.145,0,0],{length:.34,angle:2.58,width:.041,tune:{drag:.11}}),fixed,
  ],1.5)
  const {take}=await replay(design)
  for(const t of [take,await simulate(design,120),await simulate(design,480)]){
    expect(t.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['swing'])
    expect(travel(t,'stay').last).toBeCloseTo(0,6)
    expect(travel(t,'chest').hi).toBeCloseTo(0,6)
    expect(travel(t,'swing').last).toBeCloseTo(Math.PI-2.58,5)
  }
})

it('keeps printed scales and labels on one face and rebuilds the folded blade when edited',()=>{
  const sculpture=new Sculpture()
  try{
    for(const kind of ['ruler','pencilcase'] as const){
      const p=part(kind,'p',[0,0,0])
      const blade=bodies(p)[1].shapes[0]
      sculpture.update([p],[])
      const g=sculpture.root.children[1],v=new Vector3()
      const reverse=new Quaternion(...blade.rot!).invert()
      let size=0,error=0
      for(const node of g.children)if(node instanceof Mesh&&node.material.name===(kind==='ruler'?'ink':'parchment')){
        const xyz=node.geometry.getAttribute('position')
        for(let i=0;i<xyz.count;i++){
          v.fromBufferAttribute(xyz,i).sub(new Vector3(...blade.pos)).applyQuaternion(reverse)
          error=Math.max(error,Math.abs(v.y-blade.size[1]/2))
          size++
        }
      }
      expect(size).toBeGreaterThan(3)
      expect(error).toBeLessThan(1e-7)
      if(kind==='ruler'){
        sculpture.update([{...p,angle:2.8}],[])
        expect(sculpture.root.children[1]).not.toBe(g)
      }
    }
  }finally{sculpture.dispose()}
})
