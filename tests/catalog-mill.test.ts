import {beforeAll,expect,it} from 'vitest'
import {InstancedMesh,Mesh,Quaternion,Vector3} from 'three/webgpu'
import type {Part,Take,V3} from '../src/model'
import {cordSides,divisions} from '../src/art/cable-curve'
import {retainPalette} from '../src/art/materials'
import {filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {machine,part} from '../src/collection/tools'
import {cascade} from '../src/collection/water'
import {filmPoses} from '../src/documents/format'
import {bodies} from '../src/physics/layout'
import {simulate} from '../src/physics/simulate'
import {eyelets,span} from '../src/props/anchors'
import {cable} from '../src/props/cables'
import {Sculpture} from '../src/viewport/sculpture'
import {corkEdge,millRim,plug} from '../src/props/water-forms'
import {lip,millEye,paddle,port,tankFloor,tray,vanes} from '../src/props/water-layout'
import {immersed} from '../src/props/water-world'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {guideGap,movingGap,subdivide,watertight} from './catalog-solids'

beforeAll(()=>retainPalette())

it('keeps both rims closed and the twelve paddles, bearing and crank on separate lands',()=>{
  for(const length of [.084,.42])for(const width of [.032,.16]){
    const mill=part('waterwheel','mill',[0,0,0],{length,width,height:length*.68})
    for(const side of [-1,1])watertight(millRim(mill,side))
    const [stand,rotor]=bodies(mill)
    const journal=stand.shapes.find(s=>s.tag==='journal'&&s.pos[2]>0)!
    const hub=rotor.shapes.find(s=>s.tag==='hub')!
    const crank=rotor.shapes.find(s=>s.tag==='crank')!
    const pin=rotor.shapes.find(s=>s.tag==='stud')!
    expect(journal.pos[2]-journal.size[2]*.5).toBeGreaterThan(hub.size[1]*.5)
    expect(crank.pos[2]-crank.size[2]*.5).toBeGreaterThan(journal.pos[2]+journal.size[2]*.5)
    const point=eyelets(mill).find(v=>v.label==='Crank pin')!.eye
    expect(point.local).toEqual(millEye(mill))
    expect(pin.pos[0]).toBe(point.local[0])
    expect(pin.pos[2]+pin.size[1]*.5).toBeCloseTo(point.local[2],10)
    const blades=rotor.shapes.filter(s=>s.tag==='bucket')
    const tips=rotor.shapes.filter(s=>s.tag==='tip'||s.tag==='marker')
    expect(blades).toHaveLength(vanes)
    expect(tips).toHaveLength(vanes)
    const r=(v:V3)=>Math.hypot(v[0],v[1])
    for(const [i,s] of tips.entries()){
      const blade=blades[i]
      expect(r(s.pos)-s.size[0]*.5).toBeCloseTo(r(blade.pos)+blade.size[0]*.5,10)
      expect(r(s.pos)+s.size[0]*.5).toBeCloseTo((paddle.centre+paddle.length*.5)*length,10)
      expect(Math.hypot(r(s.pos)+s.size[0]*.5,s.size[1]*.5)).toBeLessThan(length*.52)
    }
  }
})

it('measures a falling marble on the brass lip, between the paddles and on the collecting tray',async()=>{
  const wheel=part('waterwheel','wheel',[0,0,0])
  const ball=part('marble','ball',[.062,.269,.012],{length:.024,mass:.028,material:'red'})
  const take=filmPoses(await simulate(machine('A dry turn',[wheel,ball],1)))
  const fine=subdivide(take,116,4)
  const data:(Float32Array|Uint32Array)[]=[]
  const list=workshopMeshes(take,new Set([wheel.id]),[0],(type,v)=>{if(type==='mesh')data.push(v)})
  let offset=0
  for(const [key,sections] of list){
    const vertices:number[]=[],indices:number[]=[]
    for(const s of sections){
      if(s.topology)continue
      const v=data[offset++],faces=data[offset++]
      if(s.flex)continue
      const start=vertices.length/3
      for(const j of faces)indices.push(j+start)
      for(let j=0;j<v.length;j+=8)vertices.push(v[j],v[j+1],v[j+2])
    }
    const measure=key.endsWith(':0')?movingGap:guideGap
    const gap=measure(fine,wheel,ball,{vertices,indices})
    expect(gap).toBeGreaterThan(0)
    expect(gap).toBeLessThan(.00005)
  }
  expect(take.hits.some(h=>h.type==='signal'&&h.a===wheel.id)).toBe(true)
},15000)

it('turns the artwork within the wet boundaries and follows the last jet with a coasting rotor',async()=>{
  const {scene,preview,take}=await replay(cascade())
  expect(scene.contract).toBe('rg-scene/4')
  expect(scene.keys).toEqual(['mill:0','float:0','beam:0','runner:0'])
  const wheel=take.machine.parts.find(p=>p.kind==='waterwheel')!
  const cork=scene.objects.find(o=>o.key==='float:0')!.sections!
  expect(cork.some(s=>s.porous&&s.finish==='buoy')).toBe(true)
  expect(cork.some(s=>s.finish==='teal')).toBe(true)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  const last=plan.shots.at(-1)!
  expect(last.label).toBe(wheel.name)
  const d=wheel.length,hub:V3=[wheel.pos[0],wheel.pos[1]+wheel.height,wheel.pos[2]]
  for(let i=0;i<60;i++){
    const camera=plan.view(last.t+(last.end-last.t)*i/60)
    const q=project(camera,hub,16/9)
    expect(Math.min(q.x,q.y,1-q.x,1-q.y)).toBeGreaterThan(.28)
  }
  const times=[0,.4,.5,.9,1.35,1.65,2.4,3.8,5,.9]
  const frames:Float32Array[]=[]
  const layers=workshopMeshes(take,new Set([wheel.id]),times,(type,data)=>{
    if(type==='flex')frames.push(data as Float32Array)
  }).get('mill:base')!.filter(s=>s.flex)
  const skin=layers.findIndex(s=>s.topology)
  const pool=layers.findIndex(s=>s.color===0x9eddeb)
  const surface=layers[skin]
  const rotor=take.keys.indexOf('mill:0')
  let count=0,gap=Infinity
  const p=new Vector3(),centre=new Vector3(...hub)
  for(const [i,time] of times.entries()){
    const [n]=surface.topology![i]
    const v=frames[i*layers.length+skin],trayWater=frames[i*layers.length+pool]
    const q=new Quaternion().fromArray(take.samples,(Math.round(take.fps*time)*take.keys.length+rotor)*7+3).invert()
    if(!time||time===5){
      expect(n).toBe(0)
      expect(trayWater.every(x=>!x)).toBe(true)
      continue
    }
    // Independent stock planes in the rotor's recorded frame.
    for(let j=0;j<8*n;j+=8){
      p.fromArray(v,j).sub(centre).applyQuaternion(q)
      const r=Math.hypot(p.x,p.y)/d,theta=Math.atan2(p.y,p.x),step=Math.PI/6
      const a=theta-Math.round(theta/step)*step
      const x=r*Math.cos(a),y=Math.abs(r*Math.sin(a))
      gap=Math.min(gap,r-.111,p.y/d-tray.floor-tray.base,
        Math.max(.301-x,x-.466,y-.013),Math.max(.466-x,x-.497,y-.02))
      count++
    }
    for(let j=0;j<trayWater.length&&trayWater[0];j+=8){
      const x=(trayWater[j]-hub[0])/d,y=(trayWater[j+1]-hub[1])/d,z=(trayWater[j+2]-hub[2])/wheel.width
      gap=Math.min(gap,x+.4731,.651-x,y+.578,-.52-y,.532-Math.abs(z))
    }
  }
  expect(count).toBeGreaterThan(12000)
  expect(gap).toBeGreaterThan(-1e-6)
  expect(frames[3*layers.length+skin]).toEqual(frames[9*layers.length+skin])
},20000)

it('integrates the displaced volume at every tilt without discontinuities or negative pockets',()=>{
  for(const [length,height] of [[.1625,.0215],[.0325,.1075],[.065,.043]]){
    const p=part('cork','plug',[0,0,0],{length,height,material:'red'})
    const shell=plug(p)
    watertight(shell)
    expect(Math.max(...shell.vertices.filter((_,k)=>k%3===1))).toBeCloseTo(p.height/2,10)
    const cap=Math.PI*.25*length**2*height
    for(const axis of [1,.999999,.81,.56,.27,.005,.0000001,0]){
      let last=0
      for(let j=-31;j<=31;j++){
        const y=j*Math.hypot(length,height)/60,volume=immersed(p,y,axis)
        expect(volume).toBeGreaterThanOrEqual(last-1e-14)
        expect(volume+immersed(p,-y,-axis)).toBeCloseTo(cap,12)
        last=volume
      }
      expect(last).toBeCloseTo(cap,12)
    }
    const dy=length*.25
    expect(immersed(p,dy,0)/cap).toBeCloseTo(2/3+Math.sqrt(3)/(4*Math.PI),10)
    expect(immersed(p,height*.18,1)/cap).toBeCloseTo(.68,10)
  }
})

it('lifts a very light cork without ejecting it, while a denser plug remains on the floor',async()=>{
  for(const floating of [false,true]){
    const tank=part('tank','tank',[0,0,0],{height:.129,width:.122,tune:{rate:0,fill:33}})
    const p=part('cork','plug',[.012,tankFloor(tank)+.0002,0],
      {length:.041,height:.034,mass:floating?.004:.32,tune:{drag:.13}})
    const head=part('tank','source',[0,.335,0],{tune:{rate:715,fill:90}})
    head.pos[0]=-.049-port(head)[0]
    const {take}=await replay(machine('Quick rise',[p,tank,head],2))
    const y=take.samples.filter((_,j)=>j%7===1)
    expect(take.hits.some(h=>h.type==='signal'&&h.a===p.id)).toBe(floating)
    expect(Math.max(...y)).toBeLessThan(tank.height)
    if(floating)expect(y.at(-1)).toBeGreaterThan(.105)
    else expect(Math.max(...y)).toBeLessThan(tankFloor(tank)+p.height/2+.001)
  }
})

function rigged(owner:Part,local:V3,length:number){
  return part('cord','twine',[0,.21,0],{width:.0028,length,material:'red',ends:[
    {part:owner.id,body:'0',local},{part:'pin',body:'0',local:[0,.018,0]}]})
}

function cordFrames(take:Take,times:number[],p:Part){
  const frames:Float32Array[]=[]
  const layers=workshopMeshes(take,new Set([p.id]),times,(type,data)=>{
    if(type==='flex')frames.push(data as Float32Array)
  }).get(p.id+':base')!.filter(s=>s.flex)
  const slot=layers.findIndex(s=>s.vertices===(divisions+1)*cordSides)
  expect(slot).toBeGreaterThanOrEqual(0)
  return times.map((_,i)=>frames[i*layers.length+slot])
}

function millGap(v:Float32Array,mill:Part){
  const axle=mill.pos[1]+mill.height
  let gap=Infinity
  for(let j=0;j<v.length;j+=8){
    const x=v[j],y=v[j+1]-axle,z=Math.abs(v[j+2])
    gap=Math.min(gap,Math.max(Math.hypot(x,y)-.498*mill.length,z-.55*mill.width),
      Math.max(Math.abs(x-.089*mill.length)-.575*mill.length,y+.52*mill.length,
        -y-.609*mill.length,z-.58*mill.width))
  }
  return gap
}

it('keeps the cork tether on the raised edges of the tank in either direction at an arbitrary yaw',async()=>{
  const tank=part('tank','basin',[0,0,0],{height:.129,width:.122,tune:{rate:0,fill:0}})
  const p=part('cork','plug',[.013,tankFloor(tank)+.0002,0],{height:.052})
  const weight=part('weight','pin',[.213,0,.044],{mass:.018})
  const line=rigged(p,[0,.026,0],.273)
  const parts=[tank,p,weight,line]
  const [a,b]=span(line,parts)
  const angle=.71
  const rotate=(v:V3):V3=>[v[0]*Math.cos(angle)+v[2]*Math.sin(angle),v[1],v[2]*Math.cos(angle)-v[0]*Math.sin(angle)]
  const forward=cable(line,a,b,0,parts)
  expect(forward.run!.wall).toBe(2)
  const {points,free}=forward.run!
  const pad=line.width*.5
  expect(points[free-1][0]).toBeLessThan(tank.length*.5-lip(tank)-pad)
  expect(points[free][0]).toBeGreaterThan(tank.length*.5+pad)
  expect(points[free][1]).toBeGreaterThan(tank.height+pad)
  const other=cable({...line,ends:[line.ends![1],line.ends![0]]},rotate(b),rotate(a),0,
    [{...tank,yaw:angle},p,weight])
  expect(other.length).toBeCloseTo(forward.length,10)
  for(const [i,v] of rotate(forward.a).entries())expect(other.b[i]).toBeCloseTo(v,10)
  const head=part('tank','source',[0,.335,0],{tune:{rate:1410,fill:90}})
  head.pos[0]=-.049-port(head)[0]
  const {take}=await replay(machine('Over the rim',[...parts,head],2))
  const times=[0,.05,.22,.46,.74,.98,1.35,1.7,1.9]
  for(const v of cordFrames(take,times,line)){
    let length=0,last=new Vector3()
    for(let k=0;k<=divisions;k++){
      const centre=new Vector3()
      for(let j=0;j<cordSides;j++){
        const at=new Vector3().fromArray(v,(k*cordSides+j)*8)
        if(at.y<tank.height)expect(Math.abs(at.x-tank.length/2+lip(tank)/2)).toBeGreaterThan(lip(tank)/2)
        centre.addScaledVector(at,1/cordSides)
      }
      if(k)length+=centre.distanceTo(last)
      last=centre
    }
    expect(Math.abs(length-line.length)).toBeLessThan(.00032)
  }
})

it('fits the old inboard crank pin to the new stud without rewriting coordinates or losing torque',async()=>{
  const p=part('waterwheel','mill',[0,.158,0],{tune:{drag:.29}})
  const weight=part('weight','pin',[.067,.016,.154],{mass:.012})
  const local:V3=[.339*p.length,0,.55*p.width]
  const line=rigged(p,local,.281)
  const head=part('tank','source',[0,.363+p.height+p.length*.23,0],{tune:{rate:1240,fill:87}})
  head.pos[0]=-.054-port(head)[0]
  const basin=part('tank','catch',[port(p)[0],0,0],{height:.094,tune:{rate:0,fill:0}})
  const parts=[p,head,basin,weight,line]
  expect(span(line,parts)[0][2]).toBeCloseTo(millEye(p)[2],10)
  const inspect=(t:Take)=>expect(t.machine.parts.at(-1)!.ends![0]!.local).toEqual(local)
  const {take}=await replay(machine('Outboard crank',parts,2),inspect)
  const driven=take.hits.find(h=>h.type==='signal'&&h.a===p.id)!
  const tension=take.hits.find(h=>h.type==='signal'&&h.a===line.id)!
  expect(tension.t).toBeGreaterThan(driven.t)
  // The barrel rolls over and later swings under the tray. Check
  // adjacent solver poses, including the instant its ferrule tips.
  const times=[104,105,106,107,108,109,110,111,373,374,375,376,377,378,379,380,381,418,419,420,421,422,423,424,425,426,427,428]
  const cord=cordFrames(take,times.map(i=>i/240),line)
  let jump=0
  for(const [i,v] of cord.entries()){
    expect(millGap(v,p)).toBeGreaterThan(0)
    // The descending weight lands in the receiving tank. Its line
    // has to follow it through the mouth, even on a slack frame.
    let glass=Infinity
    for(let j=0;j<v.length;j+=8){
      if(v[j+1]>=basin.height||v[j+1]<=0)continue
      const x=basin.length*.5-Math.abs(v[j]-basin.pos[0])
      const z=basin.width*.5-Math.abs(v[j+2])
      glass=Math.min(glass,Math.max(-x,-z,Math.min(x,z)-lip(basin)))
    }
    expect(glass).toBeGreaterThan(0)
    if(i===0||times[i]-times[i-1]!==1)continue
    for(let j=0;j<v.length;j+=cordSides*8){
      let near=Infinity
      const past=cord[i-1]
      for(let k=0;k<past.length;k+=cordSides*8)
        near=Math.min(near,Math.hypot(v[j]-past[k],v[j+1]-past[k+1],v[j+2]-past[k+2]))
      jump=Math.max(jump,near)
    }
  }
  expect(jump).toBeLessThan(.04)
  for(let i=0;i<take.samples.length;i+=take.keys.length*7){
    expect(Math.abs(take.samples[i])).toBeLessThan(1e-6)
    expect(Math.abs(take.samples[i+1]-p.pos[1]-p.height)).toBeLessThan(1e-6)
  }
})

it('drapes a single attached end over glass and clears both faces of the mill on a rear pull',async()=>{
  const tank=part('tank','basin',[0,0,0],{height:.129,width:.122,tune:{rate:0,fill:0}})
  const plug=part('cork','plug',[.013,tankFloor(tank)+.0002,0],{height:.052})
  const loose=rigged(plug,[0,.026,0],.305)
  loose.pos=[.048,0,.03]
  loose.ends![1]=null
  const parts=[tank,plug,loose]
  const [eye,end]=span(loose,parts)
  expect(end[1]).toBeCloseTo(loose.width*.745,10)
  const run=cable(loose,eye,end,0,parts).run!
  expect(run.wall).toBe(2)
  expect(run.points[run.free][1]).toBeGreaterThan(tank.height)
  await replay(machine('One end loose',parts,1))

  const mill=part('waterwheel','mill',[0,.158,0])
  const p=rigged(mill,millEye(mill),.473)
  const weight=part('weight','pin',[.05695,.236,-.155],{mass:.012})
  p.ends!.reverse()
  const back=[mill,weight,p]
  const [b,a]=span(p,back)
  const rear=cable(p,b,a,0,back)
  expect(rear.run!.rear).toBe(true)
  const [front,exit]=rear.run!.points.slice(2)
  expect(front[2]).toBeGreaterThan(.98*mill.width)
  expect(exit[2]).toBeLessThan(-.9*mill.width)
  expect(front[0]).toBeGreaterThan(mill.length*.5+p.width*.5)
  const {take}=await replay(machine('Behind the mill',back,1))
  const times=[0,.03,.075,.105,.10833,.15,.16667,.20,.25,.48,.9]
  for(const v of cordFrames(take,times,p))expect(millGap(v,mill)).toBeGreaterThan(0)
})

// Measure in the actual moving plug's coordinates. The rim and the
// printed rings are machined flush with this rounded cylinder.
function intrusion(take:Take,times:number[],id:string,partId:string,jet:boolean){
  const scene=new Sculpture()
  try{
    scene.update(take.machine.parts,[])
    const p=take.machine.parts.find(p=>p.id===id)!
    const cork=scene.root.children.find(o=>o.userData.part===id)!
    const source=scene.root.children.find(o=>o.userData.key===partId)!
    const radius=p.length*.5,h=p.height*.5,edge=corkEdge(p)
    let depth=-Infinity,count=0
    const test=(q:Vector3)=>{
      const x=Math.hypot(q.x,q.z)-radius+edge,y=Math.abs(q.y)-h+edge
      const d=Math.min(0,Math.max(x,y))+Math.hypot(Math.max(x,0),Math.max(y,0))
      depth=Math.max(depth,edge-d)
      count++
    }
    for(const time of times){
      scene.sample(take,time)
      scene.root.updateMatrixWorld(true)
      const local=cork.matrixWorld.clone().invert()
      source.traverseVisible(node=>{
        if(!(node instanceof Mesh)||node instanceof InstancedMesh)return
        if(jet&&node.material.name!=='cascade')return
        const world=local.clone().multiply(node.matrixWorld)
        const points=node.geometry.getAttribute('position'),index=node.geometry.index
        const a=new Vector3(),b=new Vector3()
        for(let i=0;i<points.count;i++)test(a.fromBufferAttribute(points,i).applyMatrix4(world))
        if(jet&&index)for(let i=0;i<index.count;i++){
          const j=i%3===2?i-2:i+1
          a.fromBufferAttribute(points,index.getX(i))
          b.fromBufferAttribute(points,index.getX(j))
          test(a.lerp(b,.5).applyMatrix4(world))
        }
      })
    }
    expect(count).toBeGreaterThan(2000)
    return depth
  }finally{scene.dispose()}
}

it('deflects the incoming sheet around the rolling cork and across an upright crown',async()=>{
  const take=filmPoses(await simulate(cascade()))
  const times=[1.925,2.1,2.367,2.48,2.5,2.708,2.833,3.1416667,3.8,2.48]
  const depth=intrusion(take,times,'float','run:base',true)
  expect(depth).toBeGreaterThan(-.0006)
  expect(depth).toBeLessThan(0)
  const tank=part('tank','basin',[0,0,0],{width:.122,height:.129,tune:{rate:0,fill:0}})
  const p=part('cork','plug',[.013,tankFloor(tank)+.0002,0],{height:.062,length:.064,mass:.061})
  for(const x of [.013,-.0135,-.0225]){
    const source=part('tank','source',[0,.335,0],{tune:{fill:90,rate:1090}})
    source.pos[0]=x-port(source)[0]
    const direct=filmPoses(await simulate(machine('Pour over',[p,tank,source],2)))
    const depth=intrusion(direct,[.2333,.342,.375,.63,.88,1.176],'plug','source:base',true)
    expect(depth).toBeGreaterThan(-.002)
    expect(depth).toBeLessThan(0)
  }
},20000)

it('carries a loose brass weight without driving its foot through the end grain',async()=>{
  const p=part('cork','plug',[.012,.009359,0],{height:.024,length:.104,mass:.091})
  const tank=part('tank','basin',[0,0,0],{width:.122,height:.129,tune:{rate:790,fill:78}})
  const q=part('weight','pin',[.012,.035,0],{mass:.032})
  const take=filmPoses(await simulate(machine('Test load',[p,tank,q],2)))
  const depth=intrusion(take,[1/60,.13,.462,.582,1,1.3,1.49,1.625,1.875,1.95],'plug','pin:0',false)
  expect(depth).toBeGreaterThan(-.0001)
  expect(depth).toBeLessThan(.00007)
})
