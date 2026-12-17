import {beforeAll,expect,it} from 'vitest'
import {Vector3} from 'three/webgpu'
import type {Part,Take,V3} from '../src/model'
import {retainPalette} from '../src/art/materials'
import {foamSkin} from '../src/art/water-sponge'
import {filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {filmPoses} from '../src/documents/format'
import {simulate} from '../src/physics/simulate'
import {localPoint} from '../src/props/rig'
import {siphonGlass,siphonPath} from '../src/props/water-forms'
import {capacity,grate,grateFloor,grateLevel,openings,port,spongeEdge,suction} from '../src/props/water-layout'
import {reading} from '../src/props/water-recording'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {watercourse} from './catalog-watercourse'
import {guideGap,subdivide,watertight} from './catalog-solids'

beforeAll(()=>retainPalette())

function layers(take:Take,p:Part,times:number[]){
  const frames:Float32Array[]=[]
  const list=workshopMeshes(take,new Set([p.id]),times,(type,data)=>{
    if(type==='flex')frames.push(data as Float32Array)
  }).get(p.id+':base')!.filter(s=>s.flex)
  return list.map((s,i)=>({...s,at:(k:number)=>frames[k*list.length+i]}))
}

it('keeps the bore open through two elbows, the brass saddle and the inlet and outlet flares',()=>{
  for(const length of [.0895,.4475])for(const height of [.079,.395])for(const bore of [4,22]){
    const p=part('siphon','glass',[0,0,0],{length,height,tune:{depth:78,bore}})
    const {sample,turns,length:long,rise,fall,r,inner,bend}=siphonPath(p)
    expect(inner).toBe(bore*.0005)
    expect(Math.min(rise,fall,bend-r,r-inner)).toBeGreaterThan(0)
    const [x,y]=sample(0),[u,v]=sample(long)
    expect([x,y,0]).toEqual(suction(p))
    expect(u).toBe(port(p)[0])
    expect(v).toBeCloseTo(port(p)[1],12)
    const shell=siphonGlass(p)
    // The annular ends carry their own sharp normals.
    const vertices:number[]=[],seen=new Map<string,number>()
    const indices=shell.indices.map(i=>{
      const a=shell.vertices.slice(3*i,3*i+3),key=a.join()
      if(!seen.has(key))seen.set(key,vertices.push(...a)/3-1)
      return seen.get(key)!
    })
    watertight({vertices,indices})
    const t=turns[1]-turns[0]
    for(const i of [1,26]){
      const [x,y]=sample(turns[i]-t)
      const [u,v]=sample(turns[i])
      expect(Math.hypot(u-x,v-y)).toBeCloseTo(2*bend*Math.sin(t/(2*bend)),12)
    }
  }
})

it('has outward faces on both the rounded foam and the bottoms of its pores, without texture seams',()=>{
  for(const [length,width,height] of [[.285,.185,.022],[.057,.037,.11]]){
    const s=foamSkin(part('sponge','wick',[0,0,0],{length,width,height,tune:{porosity:96}}))
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
    let min=1
    expect(s.indices.length).toBeGreaterThan(30000)
    expect(s.uv.every(u=>u>.1&&u<.9)).toBe(true)
    const edges=new Map<string,number>()
    let shared=0,jump=0
    for(let i=0;i<s.uv.length/2;i++){
      const key=s.vertices.slice(i*3,i*3+3).map(v=>Math.round(v*1e9)).join()
      const j=edges.get(key)
      if(j===undefined)edges.set(key,i)
      else{
        shared++
        jump=Math.max(jump,Math.hypot(s.uv[2*i]-s.uv[2*j],s.uv[2*i+1]-s.uv[2*j+1]))
      }
    }
    expect(shared).toBeGreaterThan(150)
    expect(jump).toBeLessThan(1e-10)
    for(let i=0;i<s.indices.length;i+=3){
      const x=s.indices[i]*3,y=s.indices[i+1]*3,z=s.indices[i+2]*3
      a.fromArray(s.vertices,x)
      b.fromArray(s.vertices,y).sub(a).cross(c.fromArray(s.vertices,z).sub(a)).normalize()
      a.fromArray(s.normals,x).add(n.fromArray(s.normals,y)).add(n.fromArray(s.normals,z)).normalize()
      min=Math.min(min,b.dot(a))
    }
    expect(min).toBeGreaterThan(.6)
  }
})

it('seats a rolling marble on the actual bent glass, rounded pad and bevelled bars between exposures',async()=>{
  for(const [kind,pos] of [['siphon',[-.071,.306,0]],['sponge',[.052,.185,.029]],['drain',[.00644,.196,0]]] as const){
    const p=part(kind,'p',[0,0,0])
    const ball=part('marble','ball',[...pos],{length:.022,mass:.025,material:'red'})
    const take=filmPoses(await simulate(machine('Contact',[p,ball],1)))
    const fine=subdivide(take,116,4)
    function bars(){
      const data:(Float32Array|Uint32Array)[]=[]
      const list=workshopMeshes(take,new Set([p.id]),[0],(type,v)=>{if(type==='mesh')data.push(v)})
      const vertices:number[]=[],indices:number[]=[]
      for(const s of list.get('p:base')!){
        const points=data.shift()!,faces=data.shift()!
        if(s.flex)continue
        const base=vertices.length/3
        for(const j of faces)indices.push(j+base)
        for(let j=0;j<points.length;j+=8)vertices.push(points[j],points[j+1],points[j+2])
      }
      return {vertices,indices}
    }
    const gap=guideGap(fine,p,ball,kind==='siphon'?siphonGlass(p):kind==='sponge'?foamSkin(p):bars())
    expect(gap).toBeGreaterThan(0)
    expect(gap).toBeLessThan(.00005)
  }
},20000)

it('replays the feed, saturation, spill, air break and final drawdown across both formats',async()=>{
  const {design,pipe,pad,sink,inlet}=watercourse()
  const {take,scene}=await replay(design)
  expect(scene.contract).toBe('rg-scene/4')
  expect(scene.keys).toEqual([])
  expect(take.hits.map(h=>h.a)).toEqual(['glass','wick','slats'])
  const {absorbed,drained,initial,spilled,flying,held}=take.water!
  expect(held+absorbed+drained+spilled+flying).toBeCloseTo(initial,11)
  expect(absorbed).toBeCloseTo(capacity(pad),11)
  expect(flying).toBe(0)
  expect(drained).toBeGreaterThan(spilled)
  expect(spilled).toBeGreaterThan(0)
  const plan=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
  expect(plan.shots.map(s=>s.label)).toEqual([pipe.name,pad.name,sink.name,pipe.name,sink.name])
  for(const [t,pos] of [[1.1875,pad.pos],[3.3,sink.pos],[4.2,inlet]] as [number,V3][]){
    const q=project(plan.view(t),pos,16/9)
    expect(Math.min(q.x,q.y,1-q.x,1-q.y)).toBeGreaterThan(.05)
  }
  for(const p of [pipe,pad,sink]){
    const flow=cues(take).filter(c=>c.signal===p.kind&&c.flow)
    expect(flow[0].start).toBe(take.hits.find(h=>h.a===p.id)!.t)
    expect(synthesize(flow[0],24000).some(x=>Math.abs(x)>.01)).toBe(true)
    expect(flow.some(c=>c.flow!.spill>0)).toBe(p===sink)
  }
  const times=[0,.04,.68,1.18,1.35,4.2,4.5,5.5,.68]
  const coats=layers(take,pad,times)
  const wet=coats.find(s=>s.finish==='wetRed')!,dry=coats.find(s=>s.finish==='cochineal')!
  expect(dry.porous&&wet.porous).toBe(true)
  expect(wet.topology![1]).toEqual([0,0])
  expect(dry.topology![2][0]).toBeGreaterThan(100)
  expect(wet.topology![2][0]).toBeGreaterThan(100)
  expect(dry.topology![4]).toEqual([0,0])
  expect(Buffer.from(wet.at(2).buffer).equals(Buffer.from(wet.at(8).buffer))).toBe(true)
  const jet=coats.find(s=>s.color===0xc7effe&&!s.instances)!
  expect(jet.at(3).every(n=>n===0)).toBe(true)
  expect(jet.at(4).some(n=>n!==0)).toBe(true)
  const column=layers(take,pipe,times).find(s=>s.color===0x9eddeb)!
  expect(column.at(0)[1]).toBeCloseTo(inlet[1],6)
  expect(column.at(5)[1]).toBeGreaterThan(inlet[1])
  expect(column.at(6).every(n=>n===0)).toBe(true)
  expect(reading(take,sink.id,3.3)).toBe(1)
  expect(reading(take,sink.id,5.5)).toBeLessThan(.1)
},20000)

it('requires a covered and primed inlet and retains a continuous column when the movie stops mid-flow',async()=>{
  for(const [prime,depth,flow] of [[0,27,false],[1,63,false],[1,14,true]] as const){
    const p=part('siphon','s',[0,.058,0],{material:'steel',tune:{bore:4,prime,depth}})
    const tank=part('tank','head',[suction(p)[0],0,0],{length:.111,width:.071,yaw:Math.PI,tune:{rate:0,fill:93}})
    const take=await simulate(machine('Air lock',[p,tank],2))
    expect(reading(take,p.id,1,1)>0).toBe(flow)
    const col=layers(take,p,[.67,1.99,2]).find(s=>s.color===0x9eddeb)!
    expect(col.at(0).some(n=>n!==0)).toBe(flow)
    expect(col.at(2)).toEqual(col.at(0))
    expect(col.at(1)).toEqual(col.at(0))
  }
},15000)

it('fits the calibrated water volume under and between the grate bars over the full fill range',()=>{
  for(const [length,width,height] of [[.0795,.28,.06],[.3975,.056,.012]]){
    const p=part('drain','sink',[0,0,0],{length,width,height})
    const slots=openings(p)
    expect(slots).toHaveLength(12)
    const span=slots.reduce((a,{left,right})=>a+right-left,0)
    for(let i=0;i<=100;i++){
      const level=grateLevel(i/100)
      const area=(Math.min(level,grate.bottom)-grateFloor)*.9*length+Math.max(0,level-grate.bottom)*span
      expect(area*.86*width*height).toBeCloseTo(capacity(p)*i/100,12)
    }
  }
})

it('steers a grazing jet onto the foam and through the nearest open slot on a blocked drain',async()=>{
  for(const kind of ['sponge','drain'] as const){
    const sponge=kind==='sponge'
    const p=part(kind,'sink',[0,0,0],sponge?{height:.093,width:.038,length:.068,tune:{fill:100}}:
      {height:.056,yaw:.81,tune:{rate:0}})
    const head=part('tank','head',[0,0,0],{tune:{rate:1227,fill:55}})
    head.pos=localPoint(p,sponge?[-.03,.287,.016]:[-.074,.233,.042])
    head.pos[0]-=port(head)[0]
    const take=await simulate(machine('Glancing blow',[head,p],2))
    const times=Array.from({length:24},(_,i)=>.26+i*.04)
    const jet=layers(take,head,times).find(s=>s.color===0xc7effe&&!s.instances)!
    let low=Infinity,gap=Infinity
    const a=Math.cos(p.yaw),b=Math.sin(p.yaw),slots=openings(p)
    for(const i of times.keys()){
      const v=jet.at(i)
      for(let j=0;j<v.length;j+=8){
        const y=v[j+1]
        if(y>p.height+(sponge?1e-7:-1e-7))continue
        const x=v[j]*a-v[j+2]*b,z=v[j]*b+v[j+2]*a
        low=Math.min(low,y)
        if(sponge)gap=Math.min(gap,p.length*.5-Math.abs(x)-spongeEdge(p),p.width*.5-Math.abs(z)-spongeEdge(p))
        else gap=Math.min(gap,p.width*.43-Math.abs(z),Math.max(...slots.map(s=>Math.min(x-s.left,s.right-x))))
      }
    }
    expect(gap).toBeGreaterThan(0)
    expect(low).toBeGreaterThanOrEqual((sponge?1:grateFloor)*p.height-1e-7)
    expect(low).toBeLessThan(p.height+(sponge?1e-7:-.001))
    if(!sponge){
      expect(take.water!.drained).toBe(0)
      expect(take.water!.spilled).toBeGreaterThan(0)
    }
  }
})

it('ignores a closed spout and starts the second wet patch only when the jet arrives',async()=>{
  for(const rate of [0,307]){
    const p=part('sponge','wick',[0,.061,0],{length:.221,width:.129,height:.034,tune:{porosity:72}})
    const left=part('tank','left',[-.072,.19,0],{tune:{fill:85,rate:326}})
    const right=part('tank','right',[.072,.399,0],{yaw:Math.PI,tune:{fill:85,rate}})
    left.pos[0]-=port(left)[0]
    right.pos[0]+=port(right)[0]
    const take=await simulate(machine('Two taps',[p,left,right],2))
    const times=[.22,.58,.883,.22]
    const skin=layers(take,p,times).find(s=>s.finish==='wetGold')!
    const sides=times.map((_,j)=>{
      const v=skin.at(j),n=skin.topology![j][0]
      let left=0,right=0
      for(let i=0;i<n;i++)if(v[i*8+1]>.0948){
        if(v[i*8]>.05)right++
        if(v[i*8]<-.05)left++
      }
      return [left,right]
    })
    expect(sides[0][0]).toBeGreaterThan(0)
    expect(sides[0][1]).toBe(0)
    expect(sides[1][1]>0).toBe(rate>0)
    expect(sides[3]).toEqual(sides[0])
    expect(skin.at(3)).toEqual(skin.at(0))
  }
},15000)
