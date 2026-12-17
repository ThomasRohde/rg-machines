import { expect,it } from 'vitest'
import { Vector3,Quaternion } from 'three/webgpu'
import type { Part,Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { connection } from '../src/documents/placement'
import { cues,synthesize } from '../src/cinema/voices'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { bodies } from '../src/physics/layout'
import { handrail,inclusions,whip } from '../src/art/mixing'
import { beater,wireGauge,ribLip } from '../src/props/breakfast-layout'
import { replay } from './catalog-check'
import { poses } from './catalog-rigging'
import { watertight } from './catalog-solids'
import { separation } from './catalog-paths'

it.each([[.074,.1725],[.37,.0345],[.148,.069]])(
  'seats a %s by %s cage on six pins without crossing the other loops',(length,width)=>{
    const p=part('whisk','w',[0,0,0],{length,width,height:length+.01})
    const r=wireGauge(p)
    for(let i=0;i<3;i++){
      const path=beater(p,i)
      watertight(whip(p,i))
      for(const [x,y,z] of path){
        expect(Math.hypot(x,z)+r).toBeLessThan(.5*width)
        expect(y-r+p.height).toBeGreaterThan(0)
      }
      for(let j=0;j<i;j++)expect(separation(path,beater(p,j))).toBeGreaterThan(2*r)
    }
  })

function inspectBearing(t:Take,p:Part){
  const bearing=bodies(p).find(b=>b.motion==='hinge')!
  let prev=0,turn=0,drift=0,peak=0
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const {position,rotation:q}=poses(t,p,i).at(bearing.key)
    drift=Math.max(drift,Math.hypot(q.x,q.z),Math.hypot(position.x,position.z,position.y+p.pos[1]-bearing.pos[1]))
    const a=2*Math.atan2(q.y,q.w)
    const d=Math.atan2(Math.sin(a-prev),Math.cos(a-prev))
    turn+=d
    peak=Math.max(peak,Math.abs(d*t.fps))
    prev=a
  }
  expect(drift).toBeLessThan(1e-6)
  expect(turn).toBeGreaterThan(3)
  expect(peak).toBeLessThan(p.kind==='spinner'?Math.sqrt(4*9.81/p.length)+.2:46.5)
}

it('records and reproduces a real wire strike through the winding and coast',async()=>{
  const p=part('whisk','w',[0,0,0])
  const pin=part('weight','pin',[.0286,0,-.0165],{mass:.012,length:.015,height:.158})
  const {take,scene}=await replay(machine('Wire and pin',[p,pin],2))
  inspectBearing(take,p)
  expect(take.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes('w'))).toBe(true)
  expect(scene.objects.find(o=>o.key==='w:0')!.sections?.some(s=>s.finish==='steel')).toBe(true)
  expect(poses(take,p,2*take.fps).at('pin:0').position.y).toBeLessThan(.012)
},30000)

it('closes both lip surfaces around real openings and drops between fins',()=>{
  const p=part('spinner','s',[0,0,0],{yaw:.78})
  const cube=part('ice','i',[0,0,0])
  watertight(handrail(p,false))
  watertight(handrail(p,true))
  const staves=bodies(p)[1].shapes.filter(s=>s.tag==='slat')
  expect(staves).toHaveLength(32)
  const {size:[w,,d],pos:[x]}=staves[0]
  expect(2*(x-w*.5)*Math.tan(Math.PI/32)-d).toBeGreaterThan(.005)
  const proposal=connection(cube,p)!
  expect(proposal.problem).toBeUndefined()
  expect(Math.hypot(proposal.part.pos[0],proposal.part.pos[2])).toBeCloseTo(p.length*.183*Math.SQRT2)
})

/** The support of each rounded corner in the rotating frame. Check
 * against the separate ribs and fins, including the staggered gaps. */
function cargo(t:Take,preview:Take,p:Part,load:Part){
  const l=load.length,cube=load.kind==='ice',round=l*(cube?.11:.5),d=cube?.39*l:0
  const corners=Array.from({length:cube?8:1},(_,i)=>new Vector3(i&1?d:-d,i&2?d:-d,i&4?d:-d))
  const ribs=bodies(p)[1].shapes.filter(s=>s.tag==='slat'||s.tag==='fin').map(s=>({
    pos:new Vector3(...s.pos),q:new Quaternion(...s.rot!).invert(),half:s.size.map(v=>v*.5-ribLip(p)),
  }))
  const u=new Vector3(),v=new Vector3()
  let gap=Infinity,radius=0,margin=Infinity
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const at=poses(t,p,i).at,drum=at(p.id+':0'),item=at(load.id+':0')
    const inv=drum.rotation.invert()
    const {x,y,scale}=project(direct(preview,i/t.fps,16/9),item.position.toArray(),16/9)
    margin=Math.min(margin,Math.min(x,1-x)*16/9-(round+d*Math.sqrt(3))*scale,Math.min(y,1-y)-(round+d*Math.sqrt(3))*scale)
    radius=Math.max(radius,Math.hypot(item.position.x,item.position.z))
    for(const pt of corners){
      u.copy(pt).applyQuaternion(item.rotation).add(item.position).sub(drum.position).applyQuaternion(inv)
      gap=Math.min(gap,u.y-.07*p.height-round)
      for(const r of ribs){
        const {x,y,z}=v.copy(u).sub(r.pos).applyQuaternion(r.q)
        const outside=Math.hypot(Math.max(0,Math.abs(x)-r.half[0]),Math.max(0,Math.abs(y)-r.half[1]),Math.max(0,Math.abs(z)-r.half[2]))
        gap=Math.min(gap,outside-round-ribLip(p))
      }
    }
  }
  expect(gap).toBeGreaterThan(-.0001)
  expect(radius).toBeLessThan(.49*p.length)
  expect(margin).toBeGreaterThan(.01)
}

it.each([true,false])('keeps both loads visible and in the basket, ice=%s',async ice=>{
  const p=part('spinner','s',[0,0,0],ice?{material:'ivory',mass:.059,tune:{turns:6}}:{tune:{turns:3.21}})
  const items=ice?[part('ice','i',[.048,.068,.04],{material:'ivory'}),part('ice','j',[-.044,.076,-.049],{length:.041})]:
    [part('marble','i',[.062,.172,.037],{length:.018}),part('marble','j',[-.051,.193,-.043],{length:.036,material:'ivory'})]
  const {take,preview,scene}=await replay(machine('Loose loads',[p,...items],2))
  inspectBearing(take,p)
  for(const item of items)cargo(take,preview,p,item)
  const whirr=cues(take).find(c=>c.signal==='spinner')!
  const sound=synthesize(whirr,48000)
  expect(sound.subarray(48000).some(x=>Math.abs(x)>.01)).toBe(true)
  expect(sound.every((x,i)=>Number.isFinite(x)&&Math.abs(x)<2&&i<96000)).toBe(true)
  if(ice)expect(scene.objects.flatMap(o=>o.sections?.map(s=>s.finish)??[]))
    .toEqual(expect.arrayContaining(['iceAir','iceBlue','frost','icePrint']))
},30000)

it('preserves the opposite winding of closed air cells beneath a rounded cube',()=>{
  const {s,cells}=inclusions(part('ice','i',[0,0,0]))
  expect(cells.length).toBeGreaterThan(30)
  watertight({vertices:s.vertices,indices:[...s.indices].reverse()})
  for(const [i,[x,y,z,r]] of cells.entries()){
    expect(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))+r).toBeLessThan(.45)
    for(const [a,b,c,h] of cells.slice(0,i))
      expect(Math.hypot(x-a,y-b,z-c)).toBeGreaterThan(r+h)
  }
})

it('slides off the ramp into a row of tiles without sinking through the table',async()=>{
  const ramp=part('ramp','r',[-.16,0,0],{length:.4,height:.056,width:.4,bend:0,profile:'straight'})
  const block=part('ice','ice',[-.30,.121,0])
  const row=part('domino','tile',[.157,0,0],{count:5})
  const {take}=await replay(machine('Skating',[ramp,block,row],2))
  const ref={...block,pos:[0,0,0] as [number,number,number]}
  let low=Infinity
  for(let i=0;i<=take.fps*take.duration;i++){
    const {position,rotation}=poses(take,ref,i).at('ice:0')
    const {x,y,z}=new Vector3(0,1,0).applyQuaternion(rotation.invert())
    const h=block.length*(.11+.39*(Math.abs(x)+Math.abs(y)+Math.abs(z)))
    low=Math.min(low,position.y-h)
  }
  expect(low).toBeGreaterThan(-.00006)
  expect(take.hits.some(h=>h.type==='signal'&&h.a==='ice')).toBe(true)
  expect(poses(take,ref,2*take.fps).at('tile:4').position.y).toBeLessThan(.02)
})
