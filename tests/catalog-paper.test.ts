import { beforeAll,expect,it } from 'vitest'
import { Quaternion,Vector3 } from 'three/webgpu'
import type { Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { makeAWish } from '../src/collection/wish'
import { cues } from '../src/cinema/voices'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { bandSteps,blowerStock,flagStock,paperPoint,printBands,vaneAngle,vaneHull,wing } from '../src/props/wish-layout'
import { replay } from './catalog-check'
import { travel } from './catalog-hinges'

beforeAll(()=>retainPalette())

function air(z=0){
  return [part('bellows','pump',[-.24,0,z],{height:.122,tune:{spring:19}}),
    part('marble','ball',[-.24,.23,z],{mass:.091,length:.028,material:'steel'})]
}

it('mounts the striker on the fold and binds all twelve vane hulls to the spindle',async()=>{
  const rig=makeAWish().parts.slice(0,9)
  const p=rig.find(p=>p.id==='wheel')!
  const shapes=bodies(p)[1].shapes
  expect(shapes.filter(s=>s.tag?.startsWith('vane'))).toHaveLength(12)
  const pin=shapes.find(s=>s.tag==='pin')!
  const [x,y]=pin.pos
  expect(Math.atan2(y,x)).toBeCloseTo(vaneAngle(1),10)
  for(const side of [-1,1]){
    const {prism,centre}=wing(p,side)
    const hull=vaneHull(p,side)
    prism.flat().forEach((v,i)=>expect(hull[i]+centre[i%3]).toBeCloseTo(v,7))
    const fold=prism.map(v=>v[0]).filter((_,i)=>prism[i][1]===0)
    expect(y-pin.size[0]*.5).toBeGreaterThan(Math.min(...fold))
    expect(y+pin.size[0]*.5).toBeLessThan(Math.max(...fold))
  }
  const {take}=await replay(machine('Pinwheel',rig,2.5))
  expect(cues(take).filter(c=>c.signal).map(c=>c.signal).sort()).toEqual(['bellows','cup','pinwheel'])
  expect(travel(take,'wheel').drift).toBeLessThan(.0001)
})

function rotation(t:Take,direction:number){
  const {samples}=travel(t,'wheel')
  const rates=samples.slice(1).map((a,i)=>{
    const d=a-samples[i]
    return direction*Math.atan2(Math.sin(d),Math.cos(d))*t.fps
  })
  expect(Math.min(...rates)).toBeGreaterThan(-.0001)
  expect(Math.max(...rates)).toBeLessThan(60*Math.PI)
  expect(Math.max(...rates)).toBeGreaterThan(2*rates.at(-1)!)
  return rates.reduce((a,b)=>a+b)/t.fps
}

it.each([[.046,.0006,0],[.127,.009,Math.PI]])('sustains signed rotation of a %s m paper wheel in a 60 Hz recording',async(length,mass,yaw)=>{
  const p=part('pinwheel','wheel',[.013,0,0],{height:.071,length,mass,yaw})
  const turns:number[]=[]
  await replay(machine('Jet',[...air(),p],1.5),t=>turns.push(rotation(t,yaw?-1:1)))
  expect(turns[0]).toBeGreaterThan(6*Math.PI)
  expect(turns[0]).toBeCloseTo(turns[1],5)
})

it('preserves the paper stock, solid curl and printed stripe boundaries throughout the stroke',()=>{
  for(const length of [.062,.124,.31])for(const height of [.022,.11]){
    const p=part('blower','horn',[0,0,0],{length,height})
    const rest=blowerStock(p,-1)
    expect(blowerStock(p,.72)).toEqual(rest)
    const full=blowerStock(p,.25)
    expect(full.start+full.flat+full.radius+length*.28).toBeCloseTo(length,9)
    expect(full.radius-full.core).toBeCloseTo(full.pitch,9)
    let worst=0
    for(let i=0;i<80;i++){
      const roll=blowerStock(p,i*.01)
      const {start,flat,pitch,total,core,radius,thickness}=roll
      expect(flat+Math.PI*(radius**2-core**2)/pitch).toBeCloseTo(rest.total,9)
      expect(pitch).toBeGreaterThan(thickness)
      expect(paperPoint(roll,flat,0)).toEqual([start+flat,0])
      const [x,y]=paperPoint(roll,total,0)
      expect(Math.hypot(x-start-flat,y-radius)).toBeCloseTo(core,8)
      let last=paperPoint(roll,0,0),arc=0
      for(let j=1;j<=printBands*bandSteps;j++){
        const next=paperPoint(roll,total*j/(printBands*bandSteps),0)
        arc+=Math.hypot(next[0]-last[0],next[1]-last[1])
        last=next
      }
      worst=Math.max(worst,Math.abs(arc/total-1))
    }
    expect(worst).toBeLessThan(.01)
  }
})

it.each(['on','miss','reverse'])('requires air through the inlet to tip the last domino, %s',async mode=>{
  const horn=part('blower','horn',[0,0,0],{height:.047,yaw:mode==='reverse'?Math.PI:0})
  const row=part('domino','line',[.076,0,0],{count:5,spacing:.035,height:.068,material:'ivory'})
  const {take,scene}=await replay(machine('Paper chase',[...air(mode==='miss'?.152:0),horn,row],2))
  const active=mode==='on'
  expect(cues(take).some(c=>c.signal==='blower')).toBe(active)
  const layers=scene.objects.find(o=>o.key==='horn:base')!.sections!.filter(s=>s.flex)
  expect(layers.map(s=>s.finish).sort()).toEqual(['scarlet','sunflower'])
  const last=take.keys.indexOf('line:4')
  expect(last).toBeGreaterThan(-1)
  const y=take.samples[take.samples.length-(take.keys.length-last)*7+1]
  expect(y<.02).toBe(active)
  if(!active)return
  const fire=take.hits.find(h=>h.a==='horn'&&h.type==='signal')!
  const v=new Vector3(),q=new Quaternion()
  let gap=Infinity
  const stride=7*take.keys.length
  for(let i=0;i<take.samples.length;i+=stride){
    const j=i+take.keys.indexOf('line:0')*7
    const roll=blowerStock(horn,i/stride/take.fps-fire.t)
    const centre=new Vector3().fromArray(take.samples,j)
    q.fromArray(take.samples,j+3).invert()
    for(let n=0;n<=printBands*bandSteps;n++){
      const [x,y]=paperPoint(roll,roll.total*n/(printBands*bandSteps),-roll.thickness*.5)
      v.set(x,horn.height+y,0).sub(centre).applyQuaternion(q)
      gap=Math.min(gap,Math.max(Math.abs(v.x)-row.length*.5,Math.abs(v.y)-row.height*.5))
    }
  }
  expect(Math.abs(gap)).toBeLessThan(.00005)
})

it.each(['loaded','edge','locked'])('keeps the pop-up pole inside the bored guide when %s',async mode=>{
  const edge=mode==='edge'
  const flag=part('flag','flag',[0,0,0],edge?{height:.14,length:.086,material:'ivory',
    tune:{spring:11,threshold:.015}}:mode==='locked'?{tune:{threshold:30}}:{})
  const ball=edge?part('marble','ball',[.03,.22,.006],{length:.023,mass:.016,material:'red'}):
    part('marble','ball',[.017,.19,0],{length:.021,mass:.009,material:'steel'})
  const {take}=await replay(machine('Finish',[flag,ball],1.5))
  const {pole}=flagStock(flag)
  const sheet=bodies(flag)[1].shapes.find(s=>s.tag==='pennant')!
  expect(cues(take).filter(c=>c.signal==='flag')).toHaveLength(mode==='locked'?0:1)
  const v=new Vector3(),q=new Quaternion()
  let drift=0,lo=Infinity,hi=0,gap=Infinity
  for(let i=0;i<take.samples.length;i+=14){
    const p=new Vector3().fromArray(take.samples,i)
    drift=Math.max(drift,Math.hypot(p.x+flag.length*.33,p.z))
    lo=Math.min(lo,p.y/flag.height)
    hi=Math.max(hi,p.y/flag.height)
    v.fromArray(take.samples,i+7).sub(p).applyQuaternion(q.fromArray(take.samples,i+3).invert())
    const d=v.toArray().map((c,r)=>Math.max(0,Math.abs(c-sheet.pos[r])-sheet.size[r]/2))
    gap=Math.min(gap,Math.hypot(...d)-ball.length*.5)
  }
  expect(drift).toBeLessThan(pole*.081)
  expect(gap).toBeGreaterThan(-.00005)
  expect(lo).toBeCloseTo(.6,6)
  expect(hi).toBeLessThan(1.06001)
  if(mode==='locked')expect(hi).toBeCloseTo(.6,6)
  else expect(hi).toBeGreaterThan(1.05)
})
