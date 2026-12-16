import {beforeAll,expect,it} from 'vitest'
import type {Part,Take} from '../src/model'
import {filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {cues,synthesize} from '../src/cinema/voices'
import {retainPalette} from '../src/art/materials'
import {machine,part} from '../src/collection/tools'
import {checkedTake,filmPoses} from '../src/documents/format'
import {simulate} from '../src/physics/simulate'
import {bodies} from '../src/physics/layout'
import {localPoint} from '../src/props/rig'
import {bowlRadius,distributor,pool,spindle} from '../src/props/water-forms'
import {capacity,channel,lip,nozzle,outlet,port,ride,tankDepth,tankFloor} from '../src/props/water-layout'
import {reading} from '../src/props/water-recording'
import {recordingInfo} from '../renderer/cli'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {guideGap,subdivide,watertight} from './catalog-solids'

beforeAll(()=>retainPalette())

function streams(take:Take,p:Part,times:number[]){
  const frames:Float32Array[]=[],indices:Uint32Array[]=[]
  const sections=workshopMeshes(take,new Set([p.id]),times,(type,data)=>{
    if(type==='mesh'&&data instanceof Uint32Array)indices.push(data)
    if(type==='flex')frames.push(data as Float32Array)
  }).get(p.id+':base')!
  const list=sections.filter(s=>s.flex)
  return list.map((s,i)=>({
    ...s,indices:indices[sections.indexOf(s)],sample:(f:number)=>frames[f*list.length+i],
  }))
}

function source(y:number,rate:number,fill=82){
  const p=part('tank','head',[0,y,0],{tune:{fill,rate}})
  p.pos[0]=-port(p)[0]
  return p
}

it('retains the water trace and the moving surface of a fixed installation through either file format',async()=>{
  const header=source(.548,1020)
  const valve=part('stopcock','valve',[0,.361,0],{material:'steel',tune:{open:100,rate:1020}})
  const run=part('gutter','run',[.09,.178,0],{material:'ivory'})
  const basin=part('tank','receiver',[.218,0,0],{tune:{rate:0,fill:0}})
  const {scene,take,moving}=await replay(machine('Stepped waterworks',[header,valve,run,basin],2))
  expect(scene.contract).toBe('rg-scene/3')
  expect(scene.keys).toEqual([])
  expect(take.samples.length).toBe(0)
  expect(recordingInfo(take).water).toEqual({nodes:4,hz:15})
  expect(take.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['head','valve','run'])
  const plan=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:true})
  expect(plan.shots.map(s=>s.label)).toEqual([valve.name,run.name,basin.name])
  for(const [i,s] of plan.shots.entries()){
    const feed=[header,valve,run][i]
    const spot=localPoint(feed,port(feed))
    spot[1]-=outlet(take.machine.parts,feed).fall
    for(let t=s.t;t<s.end;t+=1/120){
      const q=project(plan.view(t),spot,16/9)
      expect(Math.min(q.x,q.y,1-q.x,1-q.y)).toBeGreaterThan(.05)
    }
  }
  expect(moving.every(s=>s.finish==='liquid'&&s.roughness===.026)).toBe(true)
  expect(take.water!.levels.every(l=>l.rows.length===93)).toBe(true)
  const {held,flying,initial,spilled}=take.water!
  expect(spilled).toBe(0)
  expect(held+flying).toBeCloseTo(initial,12)
  const at=[0,.29,1.091,1.89,.29]
  const layer=streams(take,basin,at).find(s=>s.color===0x91ddf2)!
  expect(layer.sample(0).every(v=>v===0)).toBe(true)
  expect(layer.sample(1)).toEqual(layer.sample(4))
  for(const f of [2,3]){
    const v=layer.sample(f)
    const xs=v.filter((_,k)=>k%8===0),ys=v.filter((_,k)=>k%8===1),zs=v.filter((_,k)=>k%8===2)
    expect(Math.max(...xs)).toBeLessThan(basin.pos[0]+basin.length*.5-lip(basin))
    expect(Math.max(...zs)).toBeLessThan(basin.width*.5-lip(basin))
    expect(Math.min(...ys)).toBeGreaterThan(tankFloor(basin))
    expect(Math.abs(Math.max(...ys)-tankFloor(basin)-tankDepth(basin)*reading(take,basin.id,at[f]))).toBeLessThan(.003)
  }
  expect(()=>checkedTake({...take,water:undefined},take.samples)).toThrow(/water/)
  expect(()=>checkedTake({...take,water:{...take.water!,spilled:.001}},take.samples)).toThrow(/water/)
})

it('preserves the nozzle, the trailing jet in flight, and the final dry state on direct seeks',async()=>{
  const p=source(.22,1800)
  p.length=.097;p.height=.073;p.width=.069;p.pos[0]=-port(p)[0]
  const take=await simulate(machine('A measured dose',[p],2))
  const {cy,r,bore}=nozzle(p)
  expect(cy-r).toBeGreaterThan(tankFloor(p))
  const off=take.water!.levels[0].rows.findIndex((q,i)=>i>4&&i%3===1&&q===0)
  expect(off).toBeGreaterThan(0)
  const tail=Math.floor(off/3)/15+.03
  const at=[0,.15,tail,2,.15,tail,0]
  const jet=streams(take,p,at).find(s=>!s.instances&&s.color===0xc7effe)!
  expect(jet.sample(0).every(x=>x===0)).toBe(true)
  const radius=(v:Float32Array)=>Math.max(...v.filter((_,i)=>i%8===2))
  expect(radius(jet.sample(1))).toBeLessThan(bore*1.04)
  expect(radius(jet.sample(2))).toBeGreaterThan(.0001)
  expect(radius(jet.sample(2).slice(0,8*24))).toBe(0)
  expect(jet.sample(3).every(x=>x===0)).toBe(true)
  expect(jet.sample(4)).toEqual(jet.sample(1))
  expect(jet.sample(5)).toEqual(jet.sample(2))
  expect(jet.sample(6)).toEqual(jet.sample(0))
})

it('seats the pool on the spun profile and keeps the handle clear through a full quarter turn',async()=>{
  const p=part('stopcock','valve',[0,0,0],{height:.082})
  const d=p.length,h=p.height
  const [x,y,z]=spindle(p)
  expect(x).toBe(0)
  watertight(distributor(p))
  const walls=bodies(p)[0].shapes.filter(s=>s.tag==='shoe'||s.tag==='staff')
  expect(z-d*.049).toBeGreaterThan(Math.max(...walls.map(s=>s.pos[2]+s.size[2]/2)))
  expect(y-d*.262).toBeGreaterThan(0)
  let volume=0,last=pool(0)
  for(let i=1;i<=200;i++){
    const next=pool(i/200)
    expect(next.radius).toBeGreaterThan(last.radius)
    volume+=Math.PI*h*d*d*(next.height-last.height)*(last.radius**2+last.radius*next.radius+next.radius**2)/3
    expect(Math.abs(volume/capacity(p)-i/200)).toBeLessThan(.0006)
    last=next
  }
  for(const open of [0,53,100]){
    p.tune!.open=open
    p.tune!.rate=770
    const {take}=await replay(machine('Valve',[source(.192,1170),p],1))
    expect(reading(take,p.id,.87,1)).toBeCloseTo(Math.round(open*.01*770),0)
    expect(reading(take,p.id,.87,2)).toBeGreaterThan(0)
    expect(take.hits.some(h=>h.a==='valve'&&h.type==='signal')).toBe(open>0)
  }
})

it('plays one valve click and follows the recorded stream or overflow even when shut',async()=>{
  for(const open of [0,100]){
    const p=part('stopcock','tap',[0,0,0],{tune:{open,rate:1800}})
    const {take}=await replay(machine('Drip test',[source(.215,800),p],2))
    const events=cues(take).filter(c=>c.signal==='stopcock')
    expect(events.filter(c=>!c.flow)).toHaveLength(open?1:0)
    const streams=events.filter(c=>c.flow)
    expect(streams.length).toBeGreaterThan(2)
    expect(streams.every(c=>c.flow!.spill===(open?0:1))).toBe(true)
    if(open)expect(streams[0].start).toBe(take.hits.find(h=>h.a===p.id)!.t)
    const output=streams.map(c=>synthesize(c,24000))
    expect(output.every(a=>a.every(Number.isFinite)&&a.some(n=>Math.abs(n)>.01))).toBe(true)
    expect(output[0]).toEqual(synthesize(streams[0],24000))
    expect(output[1]).not.toEqual(output[2])
    expect(output.every(a=>a[0]===0&&a.at(-1)===0)).toBe(true)
  }
  expect(cues(await simulate(machine('Dry',[source(0,0,0)],1)))).toEqual([])
})

it.each(['tank','stopcock'] as const)('guides a grazing jet down the inside of a rotated %s',async kind=>{
  const tap=kind==='stopcock'
  const p=part(kind,'sink',[0,0,0],{yaw:.438,
    tune:tap?{open:97,rate:1800}:{fill:8,rate:0}})
  const x=tap?.0295:p.length*.5-lip(p)-.00005
  const z=tap?-.024:p.width*.5-lip(p)-.00033
  const head=source(.255,820,94)
  head.pos=localPoint(p,[x,.255,z])
  head.pos[0]-=port(head)[0]
  const take=await simulate(machine('Just inside the rim',[head,p],2))
  expect(outlet([head,p],head).to).toBe(p)
  const jet=streams(take,head,[.68,1.52,.68]).find(s=>!s.instances&&s.color===0xc7effe)!
  expect(jet.sample(0)).toEqual(jet.sample(2))
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  for(const f of [0,1]){
    let margin=Infinity,low=Infinity
    const v=jet.sample(f)
    for(let i=0;i<v.length;i+=8){
      const y=v[i+1]
      if(y>p.height)continue
      const u=v[i]*c-v[i+2]*s,w=v[i]*s+v[i+2]*c
      low=Math.min(y,low)
      margin=Math.min(margin,tap?bowlRadius(y/p.height)*p.length-Math.hypot(u,w)
        :Math.min(p.length*.5-Math.abs(u),p.width*.5-Math.abs(w))-lip(p))
    }
    expect(margin).toBeGreaterThan(.0001)
    expect(margin).toBeLessThan(.002)
    expect(low).toBeLessThan(p.height*.87)
  }
})

it('tracks an oblique feed, wet front and overflow along the pitched bed',async()=>{
  for(const loss of [5,94]){
    const p=part('gutter','run',[0,0,0],{width:.031,yaw:.76,tune:{loss}})
    const head=source(.32,1640)
    head.pos=localPoint(p,[-.119,.32,.0132])
    head.pos[0]-=port(head)[0]
    const {take}=await replay(machine('Edge feed',[head,p],2))
    const {arm,offset,fall}=outlet([head,p],head)
    expect(offset).toBeCloseTo(.0132)
    const entry=Math.sqrt(2*fall/9.81)
    const exit=entry+ride(p)*(.5-arm/p.length)
    const first=take.hits.find(h=>h.a===p.id&&h.type==='signal')
    if(exit>2){
      expect(first).toBeUndefined()
      expect(reading(take,p.id,.68,2)).toBeGreaterThan(0)
    }else expect(Math.abs(first!.t-exit)).toBeLessThan(.01)
    const {pitch,y}=channel(p)
    const film=streams(take,p,[entry-.021,entry+.088,.647]).find(s=>s.color===0x9eddeb)!
    expect(film.sample(0).every(v=>v===0)).toBe(true)
    for(const f of [1,2]){
      const v=film.sample(f)
      expect(v.some(a=>a!==0)).toBe(true)
      let side=0,base=Infinity,top=-Infinity
      for(let j=0;j<v.length;j+=8){
        const x=v[j]*Math.cos(p.yaw)-v[j+2]*Math.sin(p.yaw)
        const z=v[j]*Math.sin(p.yaw)+v[j+2]*Math.cos(p.yaw)
        const height=(v[j+1]-y)*Math.cos(pitch)-x*Math.sin(pitch)
        side=Math.max(side,Math.abs(z))
        top=Math.max(top,height)
        base=Math.min(base,height)
      }
      expect(base).toBeGreaterThan(p.width*.0295)
      expect(side).toBeLessThan(p.width*.441)
      expect(top).toBeGreaterThan(base)
      expect(top).toBeLessThan(p.width*.5095)
    }
  }
})

it.each(['tank','stopcock','gutter'] as const)('measures ball clearance against the finished %s between solver ticks',async kind=>{
  const p=part(kind,'stock',[0,0,0],kind==='tank'?{tune:{fill:0,rate:0}}:{})
  const at=kind==='gutter'?[-.076,.164,0] as const:[-.014,.263,0] as const
  const ball=part('marble','ball',[...at],{material:'red',length:.022,mass:.025})
  const take=filmPoses(await simulate(machine('Wet bench contact',[p,ball],1)))
  const fine=subdivide(take,134,3)
  const vertices:number[]=[],indices:number[]=[]
  let start=0
  const data:(Float32Array|Uint32Array)[]=[]
  const list=workshopMeshes(take,new Set([p.id]),[0],(type,v)=>{if(type==='mesh')data.push(v)})
  for(const [i,s] of list.get('stock:base')!.entries()){
    if(s.flex)continue
    for(const j of data[i*2+1])indices.push(j+start)
    const v=data[i*2]
    for(let j=0;j<v.length;j+=8)vertices.push(v[j],v[j+1],v[j+2])
    start+=s.vertices
  }
  const gap=guideGap(fine,p,ball,{vertices,indices})
  expect(gap).toBeGreaterThan(-.00006)
  expect(gap).toBeLessThan(.00025)
})
