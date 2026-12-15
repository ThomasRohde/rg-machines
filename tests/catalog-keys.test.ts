import {expect,it} from 'vitest'
import {Quaternion,Vector3} from 'three/webgpu'
import type {Part,Take} from '../src/model'
import {orchestra} from '../src/collection/music'
import {machine,part} from '../src/collection/tools'
import {bodies} from '../src/physics/layout'
import {castanet,clack,clapAngle,fork,keys,soundboard,thumb} from '../src/props/music-layout'
import {barrel,barrelPhase,button,needle,pins,pluck,release,tooth} from '../src/props/comb'
import {localPoint} from '../src/props/rig'
import {cues} from '../src/cinema/voices'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {flexGap,stockGap} from './catalog-contact'
import {movingGap,subdivide,watertight} from './catalog-solids'

const notes=(t:Take)=>t.hits.filter(h=>h.type==='signal'&&h.a==='p')

function travel(t:Take,p:Part,i=0){
  const k=t.keys.indexOf(p.id+':'+i)
  const {pos,rot}=bodies(p).find(b=>b.key===p.id+':'+i)!
  const inv=new Quaternion(...rot).invert(),origin=new Vector3(...pos)
  const angles:number[]=[]
  let drift=0
  for(let n=7*k;n<t.samples.length;n+=7*t.keys.length){
    const q=new Quaternion().fromArray(t.samples,n+3).premultiply(inv)
    angles.push(2*Math.atan2(q.z,q.w))
    drift=Math.max(drift,origin.distanceTo(new Vector3().fromArray(t.samples,n)),Math.abs(q.x),Math.abs(q.y))
  }
  expect(drift).toBeLessThan(1e-6)
  return angles
}

it.each([.416,.784])('joins hollow shells at the %s aspect limit',ratio=>{
  const p=part('castanets','p',[0,0,0],{width:.088*ratio})
  const {pivot,lever,a,x}=clack(p)
  for(const upper of [false,true]){
    const skin=castanet(p,upper)
    watertight(skin)
    const plane=pivot[1]-.634*a
    let gap=1,rim=0
    // Close around the actual transverse bearing, on both sides.
    for(let i=0;i<skin.vertices.length;i+=3){
      const v=new Vector3().fromArray(skin.vertices,i)
      if(upper)v.applyAxisAngle(new Vector3(0,0,1),-clapAngle).add(new Vector3(...pivot))
      const signed=(v.y-plane)*(upper?1:-1)
      gap=Math.min(gap,signed)
      if(Math.abs(signed)<1e-8&&Math.abs(Math.hypot(v.x-x-lever,v.z)-p.width*.386)<1e-8)rim++
    }
    expect(gap).toBeCloseTo(0,9)
    expect(rim).toBe(skin.steps)
  }
})

it.each([25,96,490])('claps on closure at %s mN m/rad and returns about the pin',async spring=>{
  const p=part('castanets','p',[0,0,0],spring===25?{length:.044,width:.032,material:'maple',mass:.0014,tune:{spring}}
    :spring===490?{length:.22,width:.093,mass:.14,tune:{spring}}:{})
  const m=part('marble','ball',spring===25?[.006,.168,0]:spring===490?[.043,.399,0]:[.022,.214,0],
    spring===25?{mass:.012,length:.019}:spring===490?{mass:.09,length:.04}:{mass:.036,length:.024})
  const {take}=await replay(machine('Close the rims',[p,m],1))
  const angles=travel(take,p),hit=notes(take)[0]
  expect(angles[Math.round(hit.t*take.fps)]).toBeCloseTo(-clapAngle,3)
  expect(Math.min(...angles)).toBeCloseTo(-clapAngle,5)
  expect(Math.max(...angles)).toBeGreaterThan(.01)
  const gap=movingGap(subdivide(take,156,5),p,m,castanet(p,true))
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0001)
})

it('strikes five separate keys and plays the correct pitch on rebound',async()=>{
  const p=part('kalimba','p',[0,0,0],{material:'maple',length:.164,width:.144,tune:{pitch:550}})
  const balls=Array.from({length:keys},(_,i)=>part('marble','n'+i,
    [-p.length*.355+fork(p,i)*.885,.178+i*.071,thumb(p,i)[2]],{mass:.013,length:.018}))
  const {take}=await replay(machine('Roll across the keys',[p,...balls],1))
  const hits=notes(take),fine=subdivide(take,150,4)
  expect(new Set(hits.map(h=>h.note))).toEqual(new Set([0,1,2,3,4]))
  expect(cues(take).filter(c=>c.signal==='kalimba')).toHaveLength(hits.length)
  for(const [i,ball] of balls.entries()){
    const angle=travel(take,p,i)
    expect(Math.min(...angle)).toBeCloseTo(-.064,5)
    expect(Math.max(...angle)).toBeLessThan(.047001)
    const hit=hits.find(h=>h.note===i)!
    const n=Math.round(hit.t*take.fps)
    expect(angle[n-1]).toBeGreaterThan(-.01801)
    expect(angle[n-1]).toBeGreaterThan(angle[n-2])
    const gap=stockGap(fine,bodies(p)[1+i],ball).gap
    expect(gap).toBeGreaterThan(-.00005)
    expect(gap).toBeLessThan(.0001)
  }
})

it.each([false,true])('keeps the hollow soundboard closed around the aperture, tall = %s',async tall=>{
  const p=part('kalimba','p',[0,0,0],tall?{length:.0665,height:.115,width:.2475,mass:.06,material:'maple'}
    :{length:.3325,height:.023,width:.0495,mass:.0006})
  watertight(soundboard(p))
  const m=part('marble','ball',tall?[.022,.432,0]:[.104,.25,0],tall?{mass:.084,length:.033}:{mass:.018,length:.016})
  const {take}=await replay(machine('On the thumb piano',[p,m],1))
  const gap=stockGap(subdivide(take,160,5),bodies(p)[3],m).gap
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0001)
  expect(notes(take).some(h=>h.note===2)).toBe(true)
})

it.each([6,94])('loads and releases every tooth without crossing a pin at %s rpm',speed=>{
  const p=part('musicbox','p',[0,0,0],speed===6?{length:.4475,height:.038,width:.068}
    :{length:.0895,height:.19,width:.34})
  const b=barrel(p)
  expect(b.bow).toBeLessThan(b.r*.27)
  for(const {turn,key} of pins){
    const at=turn*2*Math.PI
    expect(pluck(b,key,at,0)).toBeCloseTo(b.drop,8)
    let gap=1
    for(let i=-240;i<=240;i++){
      const delta=i*.001,angle=at+delta,phi=angle+needle(turn)
      const age=i<0?Infinity:delta*30/(Math.PI*speed)
      const y=pluck(b,key,angle,age),blade=tooth(b,key,y)
      const reach=blade.pos[2]+b.span*1.019*Math.cos(blade.angle)
      expect(reach).toBeGreaterThan(b.clamp)
      gap=Math.min(gap,Math.hypot(blade.pos[1]-b.hub[1]+b.pin*Math.sin(phi),
        blade.pos[2]-b.hub[2]-b.pin*Math.cos(phi))-b.clearance)
    }
    expect(gap).toBeCloseTo(0,8)
  }
  expect(needle(pins[0].turn)).toBeLessThan(release)
})

it.each([0,1])('seats the start key without running through the marble, prewind %s',async turns=>{
  const p=part('musicbox','p',[0,0,0],{tune:{turns,speed:41}})
  const [x,,z]=button(p)
  const m=part('marble','ball',[x,.246,z],{mass:.036,length:.024})
  const {take}=await replay(machine('Push to play',[p,m],2))
  const key=bodies(p)[2]
  const {tag,gap}=stockGap(subdivide(take,160,5),key,m)
  expect(tag).toBe('key')
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0001)
  expect(notes(take).map(h=>h.note)).toEqual(turns?pins.map(p=>p.key):[])
  expect(Math.min(...Array.from({length:481},(_,i)=>take.samples[(i*take.keys.length+1)*7+1])))
    .toBeCloseTo(key.pos[1]-.195*p.height,5)
})

it('winds forward around the recorded shaft and renders seven moving teeth even after a seek',async()=>{
  const p=part('musicbox','p',[.21,0,-.17],{yaw:.72,tune:{speed:94,latch:0,turns:9}})
  const b=barrel(p),q=new Quaternion()
  const {take}=await replay(machine('The pinned cylinder',[p],2),t=>{
    const frames:Float32Array[]=[]
    const times=notes(t).slice(0,pins.length).map(h=>h.t)
    const layers=workshopMeshes(t,new Set([p.id]),[...times,0,times[0]],(type,d)=>{
      if(type==='flex')frames.push(d as Float32Array)
    }).get(p.id+':base')!.filter(s=>s.flex)
    expect(layers.filter(s=>s.finish==='satin')).toHaveLength(7)
    const blades=layers.map((l,i)=>l.finish==='satin'?i:-1).filter(i=>i>=0)
    for(const [j,{key}] of pins.entries()){
      const i=blades[key],loaded=frames[j*layers.length+i],rest=frames[times.length*layers.length+i]
      let stroke=0
      for(let k=1;k<loaded.length;k+=8)stroke=Math.max(stroke,rest[k]-loaded[k])
      // The nose centre drops by b.drop. At the frontmost vertex
      // the rounded end also sweeps the chord of that rotation.
      const sweep=2*b.tip*Math.sin(Math.atan2(b.drop,b.span)/2)
      expect(stroke).toBeCloseTo(b.drop+sweep,5)
      expect(frames[(times.length+1)*layers.length+i]).toEqual(frames[i])
    }
  })
  let last=0,phase=0,previousRate=0,peak=0
  const hits=notes(take)
  expect(hits.slice(0,17).map(h=>h.note)).toEqual(pins.map(p=>p.key))
  expect(hits.length).toBeGreaterThanOrEqual(3*pins.length)
  for(let i=0;i<take.samples.length;i+=7*take.keys.length){
    const turn=barrelPhase(p,q.fromArray(take.samples,i+3)),delta=turn-last
    const diff=Math.atan2(Math.sin(delta),Math.cos(delta))
    expect(diff).toBeGreaterThanOrEqual(-1e-6)
    phase+=diff
    last=turn
    const t=i/(take.keys.length*7*take.fps)
    // The governor limits speed after spin-up. A pluck loads the
    // shaft on the following tick. It cannot brake between pins.
    const rpm=diff*take.fps*30/Math.PI
    if(!hits.some(h=>Math.abs(h.t+1/take.fps-t)<1e-6))
      expect(rpm).toBeGreaterThan(previousRate-.05)
    peak=Math.max(peak,rpm)
    previousRate=rpm
    for(const note of hits.filter(h=>Math.abs(h.t-t)<1e-6)){
      const pin=pins[hits.indexOf(note)%pins.length]
      expect(note.note).toBe(pin.key)
      const at=(pin.turn+Math.floor(hits.indexOf(note)/pins.length))*2*Math.PI
      expect(phase).toBeGreaterThanOrEqual(at-1e-6)
      expect(phase-diff).toBeLessThan(at+1e-6)
      expect(note.pos).toEqual(localPoint(p,[b.hub[0]+b.lane(pin.key),b.hub[1]-b.drop,b.hub[2]+b.nose]))
    }
  }
  expect(peak).toBeGreaterThan(93)
  expect(peak).toBeLessThan(94.01)
  expect(phase/(2*Math.PI)).toBeGreaterThan(2+26/30)
  expect(phase/(2*Math.PI)).toBeLessThan(2*94/60)
})

it('carries the striker over the moving comb after the button goes down',async()=>{
  const {take}=await replay({...orchestra(),duration:2})
  const find=(id:string)=>take.machine.parts.find(p=>p.id===id)!
  const gap=flexGap(subdivide(take,306,3),find('box'),find('player'),252*3,306*3)
  expect(gap).toBeGreaterThan(-.00006)
  expect(gap).toBeLessThan(.0001)
},15000)
