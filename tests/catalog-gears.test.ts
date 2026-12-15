import { expect,it } from 'vitest'
import type { Part,Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { cues,synthesize } from '../src/cinema/voices'
import { placementProblem } from '../src/documents/placement'
import { gearing,inputPort,shaft,tau } from '../src/props/gearing'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { localPoint } from '../src/props/rig'
import { journal,wheelPitch,flank,cutRack,cutWheel } from '../src/props/teeth'
import { watertight } from './catalog-solids'
import { replay } from './catalog-check'
import { poses } from './catalog-rigging'

/** In the follower's own frame, find the signed space between successive
 * teeth for a full pitch. Sample the finished polylines, not the solver's
 * velocity equation. Distances are expressed in modules. */
function meshGap(p:Part,subdivisions=36){
  const one=wheelPitch(p,true),other=wheelPitch(p,false)
  const {m,r,n}=one
  const side=other.r,corner=p.kind==='bevel'
  const f=flank(p,false)
  const right=f.slice(f.length/other.n/2,f.length/other.n)
  const edge=right.map(({angle,delta})=>[angle-other.phase,delta/m])
  const h=flank(p,true),count=h.length/n
  let nearest=Infinity
  const D=Math.hypot(r,side)
  for(let i=0;i<=subdivisions;i++){
    const t=(i/subdivisions-.5)*one.pitch
    for(let j=0;j<count*2;j++){
      const {angle,delta}=h[j]
      const a=angle-one.phase+t
      const x=Math.sin(a)*(r+one.radial*delta),y=Math.cos(a)*(r+one.radial*delta)
      const u=corner?side-one.axial*delta:r+side-y
      const R=Math.hypot(x,u)
      const q=corner?(r*y+side*R)/(D*D):1
      const d=(corner?(R*r-y*side)/(D*q):R-side)/m
      if(d>.835)continue
      const theta=(Math.atan2(x,u)-t*r/side)/other.pitch
      const offset=Math.abs(theta-Math.round(theta))
      if(d<edge.at(-1)![1])return d-edge.at(-1)![1]
      let k=1
      while(k<edge.length-1&&edge[k][1]>d)k++
      const [a0,d0]=edge[k-1],[a1,d1]=edge[k]
      const width=(a0+(a1-a0)*Math.min(1,(d0-d)/(d0-d1)))/other.pitch
      nearest=Math.min(nearest,(.5-offset-width)*Math.PI)
    }
  }
  return nearest
}

it.each(['spur','bevel'] as const)('checks the %s line of action over all 729 pairs',kind=>{
  let closest=Infinity
  for(let input=10;input<=36;input++)for(let output=10;output<=36;output++){
    const p=part(kind,'p',[0,0,0],{tune:{input,output}})
    closest=Math.min(closest,meshGap(p))
  }
  expect(closest).toBeGreaterThan(.05)
  expect(closest).toBeLessThan(.08)
},15000)

// Pair every triangle of a tooth face with its projected orientation.
// Closed topology alone does not catch a tiny fold on a radial flank.
function checkFaces(p:Part,driver:boolean){
  const cut=cutWheel(p,driver)
  watertight(cut)
  const n=flank(p,driver).length,v=cut.vertices,t=cut.indices
  const side=p.kind==='bevel'&&!driver
  const count=3*n+cut.steps
  let min=Infinity
  for(let i=0;i<2*count;i++){
    const j=3*(6*n+i)
    const a=3*t[j],b=3*t[j+1],c=3*t[j+2]
    const axis=side?2:1
    const cross=(v[b]-v[a])*(v[c+axis]-v[a+axis])-(v[b+axis]-v[a+axis])*(v[c]-v[a])
    min=Math.min(min,(side?-1:1)*(i>=count?1:-1)*cross)
  }
  expect(min).toBeGreaterThan(1e-14)
}

it('keeps the pinion lands clear over an entire rack pitch',()=>{
  const p=part('rack','p',[0,0,0])
  const {m,r,pitch}=wheelPitch(p,true)
  const face=cutRack(p).vertices
  const outline=flank(p,true)
  let min=Infinity
  for(let i=0;i<=120;i++){
    const t=pitch*(i/120-.5)
    for(const {angle,delta} of outline){
      const x=(r+delta)*Math.cos(angle+t)-r*t
      const y=(r+delta)*Math.sin(angle+t)+p.length*.663
      if(y>.23*p.length)continue
      // Top edge of the rear face, including both bevels of the tip.
      for(let j=3;j<face.length/4;j+=3){
        if(x>face[j]||x<face[j-3])continue
        const f=(x-face[j-3])/(face[j]-face[j-3])
        min=Math.min(min,(y-(face[j-2]+f*(face[j+1]-face[j-2])))/m)
        break
      }
    }
  }
  expect(min).toBeGreaterThan(.04)
  expect(min).toBeLessThan(.19)
})

it('keeps the hub, six windows and rim on a closed wheel through the pitch range',()=>{
  for(const kind of ['spur','bevel'] as const)for(const [input,output] of [[10,36],[16,24],[25,11],[36,36]]){
    const p=part(kind,'p',[0,0,0],{tune:{input,output}})
    for(const first of [true,false])checkFaces(p,first)
  }
  for(const [length,run] of [[.034,340],[.17,30]]){
    const rack=part('rack','p',[0,0,0],{length,tune:{run}})
    watertight(cutRack(rack))
    checkFaces(rack,true)
  }
})

function bench(p:Part,wind:number){
  const [x,h,z]=inputPort(p)
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const motor=part('clockmotor','power',[x*c+(z-.195)*s,0,(z-.195)*c-x*s],{height:h,yaw:p.yaw,tune:{wind}})
  p.ends=[shaft(motor),null]
  return machine('A turn of the key',[motor,p],2)
}

function phase(t:Take,p:Part){
  const k=p.tune!
  let a=0,b=0,worst=0
  const rack=p.kind==='rack'
  const ratio=rack?1:gearing(p).ratio
  for(let i=0;i<=t.duration*t.fps;i++){
    const {at}=poses(t,p,i)
    const driver=at('p:0'),follower=at('p:1')
    const u=driver.rotation,v=follower.rotation
    const alpha=2*Math.atan2(u.z,u.w),beta=2*Math.atan2(p.kind==='bevel'?v.y:v.z,v.w)
    a+=Math.atan2(Math.sin(alpha-a),Math.cos(alpha-a))
    if(rack)b=follower.position.x
    else b+=Math.atan2(Math.sin(beta-b),Math.cos(beta-b))
    worst=Math.max(worst,Math.abs(b-(rack?a*p.length*.5:k.engaged?a*ratio:0)))
  }
  expect(worst).toBeLessThan(.00001)
  return {a,b}
}

it.each([['spur',36,10,11],['bevel',10,36,-4],['bevel',22,14,-4]] as const)(
  'preserves the yawed %s ratio %s to %s on both portable and solver tracks',async(kind,input,output,wind)=>{
    const p=part(kind,'p',[0,0,0],{yaw:.61,tune:{input,output}})
    const {take,scene}=await replay(bench(p,wind),t=>{
      expect(phase(t,p).a*Math.sign(wind)).toBeGreaterThan(tau)
    })
    expect(take.hits.some(h=>h.a==='p'&&h.type==='signal')).toBe(true)
    const sound=cues(take).find(c=>c.signal===kind&&c.bearing)!
    expect(sound.bearing!.teeth).toBe(input)
    expect(synthesize(sound,12000).some(x=>Math.abs(x)>.01)).toBe(true)
    for(const id of ['p:0','p:1','power:0'])expect(scene.objects.find(o=>o.key===id)!.sections!.length).toBeGreaterThan(1)
  })

it.each(['spur','bevel'] as const)('keeps a disengaged %s silent while the input turns',async kind=>{
  const p=part(kind,'p',[0,0,0],{tune:{engaged:0}})
  const {take}=await replay(bench(p,3),t=>expect(phase(t,p).a).toBeGreaterThan(tau))
  expect(cues(take).some(c=>c.signal===kind)).toBe(false)
  expect(cues(take).some(c=>c.signal==='clockmotor'&&c.bearing)).toBe(true)
})

it.each([1,-1])('holds the rack against stop %s including the impact frame',async dir=>{
  const p=part('rack','p',[0,0,0],{tune:{run:124}})
  const m=bench(p,dir*4)
  m.parts.push(part('weight','pin',[.114*dir,0,0],{mass:.024,length:.032,height:.119}))
  const {take}=await replay(m,t=>{
    expect(phase(t,p).b).toBeCloseTo(.062*dir,6)
    expect(poses(t,p,2*t.fps).at('pin:0').position.x*dir).toBeGreaterThan(.142)
  })
  const cue=cues(take).find(c=>c.signal==='rack'&&c.bearing)!
  const {rates,rate}=cue.bearing!
  expect(Math.max(...rates)).toBeGreaterThan(1)
  expect(Math.max(...rates.slice(-rate/2))).toBeLessThan(.01)
})

it('caps joint extension at the small follower and across the full diameter range',()=>{
  const length=.034,socket=length*.058*.921
  for(const kind of ['spur','bevel','rack'] as const)for(const d of [.0425,.184,.2125]){
    const p=part(kind,'p',[0,0,0],{length:d,tune:{input:36,output:10}})
    const {front,r,side}=wheelPitch(p,kind==='rack')
    const seat=kind==='bevel'?d*1.19:front+Math.min(r,.5*d)*.073+Math.min(.094*r,d*.049)*.4
    const rear=side?-wheelPitch(p,false).back:.431*d
    expect(journal(p,false,1,length)-seat).toBeLessThan(socket)
    expect(journal(p,false,-1,length)-rear).toBeLessThan(socket)
  }
})

it('keeps both ends of a reversing rack and the whole pinion in frame',async()=>{
  const p=part('rack','p',[0,0,0],{tune:{run:296},yaw:1.02})
  const {take}=await replay(bench(p,-5))
  const half=.148+p.length*.415
  for(const aspect of [16/9,9/16]){
    let margin=1
    for(let i=0;i<=take.fps*take.duration;i++){
      const view=direct(take,i/take.fps,aspect)
      const x=poses(take,p,i).at('p:1').position.x
      for(const q of [[x-half,p.height-.663*p.length,0],[x+half,p.height-.663*p.length,0],[0,p.height+.554*p.length,0]] as const){
        const hit=project(view,localPoint(p,[...q]),aspect)
        margin=Math.min(margin,hit.x,hit.y,1-hit.x,1-hit.y)
      }
    }
    expect(margin).toBeGreaterThan(.04)
  }
})

it('unwinds and seeks the indicator while leaving a stopped barrel silent',async()=>{
  for(const wind of [0,1,-1]){
    const p=part('clockmotor','power',[0,0,0],{tune:{wind,brake:1.75,stiffness:.0098}})
    const {take,moving,flex}=await replay(machine('One turn',[p],2))
    expect(take.hits.filter(h=>h.type==='signal')).toHaveLength(Math.abs(wind))
    expect(cues(take).some(c=>c.bearing)).toBe(!!wind)
    expect(moving.length).toBeGreaterThan(0)
    expect(flex.slice(0,moving.length).some((a,i)=>a.some((x,j)=>x!==flex[i+moving.length][j]))).toBe(!!wind)
    expect(placementProblem([{...p,length:.214,height:.09}])).toMatch(/axle/)
  }
})
