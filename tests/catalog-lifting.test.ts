import {beforeAll,expect,it} from 'vitest'
import {Mesh,Quaternion,Vector3} from 'three/webgpu'
import {compileScene} from '../renderer/scene'
import {retainPalette} from '../src/art/materials'
import {enamelCan} from '../src/art/water-can'
import {jets} from '../src/art/water-jet'
import {flight,transport} from '../src/art/water-screw'
import {filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {obstacles} from '../src/cinema/visibility'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {checkedTake,filmPoses} from '../src/documents/format'
import {connection,openMounts,placementProblem} from '../src/documents/placement'
import type {Part,Take} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {eyelets} from '../src/props/anchors'
import {localPoint} from '../src/props/rig'
import {auger,canAxis,canCentre,canEye,canHead,canLevel,canLiner,canRadius,canTubes,
  capacity,cylinderFill,flute,inlet,initial,ml,outlet,port,screwSeat} from '../src/props/water-layout'
import {reading} from '../src/props/water-recording'
import {Sculpture} from '../src/viewport/sculpture'
import {replay} from './catalog-check'
import {uphill} from './catalog-watercourse'
import {watertight} from './catalog-solids'

beforeAll(()=>retainPalette())

it('keeps the handle eye, bent feed and closed enamel shell on the same tipping frame',()=>{
  for(const [length,width,height] of [[.4775,.2925,.0795],[.0955,.0585,.3975],[.0955,.09139,.0795]]){
    const p=part('wateringcan','can',[0,0,0],{length,width,height})
    const {grip,bar,spout,gauge}=canTubes(p)
    const {r,h}=canLiner(p)
    watertight(enamelCan(p))
    expect(eyelets(p).find(x=>x.label==='Handle')!.eye).toEqual({part:'can',body:'0',local:canEye(p)})
    expect(bar+2.35*grip).toBeCloseTo(canEye(p)[1],10)
    expect(bar-grip).toBeGreaterThan(canCentre(p)[1]+.524*canHead(p))
    expect(r).toBeLessThan(canRadius(p))
    expect(Math.PI*r*r*h).toBeCloseTo(capacity(p),12)
    for(let i=1;i<spout.length;i++){
      const [x,y,a]=spout[i-1],[u,v,b]=spout[i]
      const theta=(a+b)*.5
      expect((u-x)*Math.cos(theta)-(v-y)*Math.sin(theta)).toBeGreaterThan(0)
      if(a!==b)expect(Math.hypot(u-x,v-y)).toBeGreaterThan(Math.abs(a-b)*gauge)
    }
    for(const degrees of [0,.001,4,43,83])for(const q of [.00001,.18,.5,.75,.99999]){
      const c=Math.cos(degrees*Math.PI/180),y=canLevel(p,q,c)
      expect(cylinderFill(r,h,y,c)/capacity(p)).toBeCloseTo(q,6)
    }
  }
})

it('closes both ends of a three-turn screw and clears the inlet, bearing, sleeve and bench at all limits',()=>{
  for(const length of [.108,.54])for(const width of [.0235,.1175])for(const height of [.092,.46]){
    const p=part('screw','lift',[0,0,0],{length,height,width})
    const {base,pitch,plate,s,head,top,sleeve,line}=auger(p)
    const blade=flight(p),v=blade.vertices
    watertight(blade)
    let low=Infinity,high=-Infinity,outer=0
    for(let i=0;i<v.length;i+=3){
      low=Math.min(low,v[i+1])
      high=Math.max(high,v[i+1])
      outer=Math.max(outer,Math.hypot(v[i],v[i+2]))
    }
    expect(pitch*3).toBeCloseTo(top-base,10)
    expect(plate).toBeLessThan(.04*pitch)
    expect(low).toBeGreaterThan(-s*.5+.082*width)
    expect(high).toBeLessThan(head-.089*width)
    expect(outer).toBeLessThan(width*.479)
    expect(sleeve(-s*.5-.069*width,.52*width)[1]).toBeGreaterThan(0)
    expect(line.at(-1)!.slice(0,2)).toEqual(port(p).slice(0,2))
    expect(port(p)[1]-auger(p).rise+flute(p)).toBeGreaterThan(.02*width)
    expect(line.at(-2)![1]-port(p)[1]).toBeGreaterThan(.12*width)
  }
})

/** Measure the signed enclosed volume on the actual animated triangles.
 * Also check the flight clearance at mesh edges between level samples. */
function measure(take:Take,p:Part,times:number[]){
  const model=new Sculpture()
  const rotor=p.kind==='screw'
  model.update(take.machine.parts,[])
  const root=model.root.children.find(n=>n.userData.key===p.id+(rotor?':base':':0'))!
  const flow=rotor?transport(take,p):undefined
  const {base,plate,pitch}=auger(p)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),v=new Vector3()
  let gap=Infinity,error=0,minArea=Infinity
  for(const t of times){
    model.sample(take,t)
    let six=0
    const phase=flow?.frame(t).phase??0
    root.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node.material.name!=='water')return
      const x=node.geometry.attributes.position.array
      const f=node.geometry.index!.array
      for(let j=0;j<f.length;j+=3){
        a.fromArray(x,3*f[j])
        b.fromArray(x,3*f[j+1])
        c.fromArray(x,3*f[j+2])
        six+=a.dot(v.crossVectors(b,c))
        if(!rotor){
          minArea=Math.min(minArea,v.crossVectors(b.sub(a),c.sub(a)).length()/2)
          continue
        }
        if(a.equals(b)||a.equals(c)||b.equals(c))continue
        v.addVectors(a,b).multiplyScalar(.5)
        const r=Math.hypot(v.x,v.z)
        const k=phase-(v.y-base)/pitch-Math.atan2(v.x,v.z)/(Math.PI*2)
        gap=Math.min(gap,r-.163*p.width,.479*p.width-r,Math.abs(k-Math.round(k))*pitch-.5*plate)
      }
    })
    error=Math.max(error,Math.abs(six/(6*capacity(p))-reading(take,p.id,t)))
  }
  model.dispose()
  expect(gap).toBeGreaterThan(.00001)
  if(!rotor){
    expect(minArea).toBeLessThan(Infinity)
    expect(minArea).toBeGreaterThan(1e-14)
  }
  expect(error).toBeLessThan(.003)
}

it('connects the stock auger and drain on the bench without a floating mount through either side of the pan',()=>{
  const tank=part('tank','h',[0,0,0],{yaw:.72,tune:{rate:0}})
  const screw=connection(part('screw','s',[0,0,0]),tank)!.part
  const drain=connection(part('drain','d',[0,0,0]),screw)!.part
  const doc=machine('Connected',[screw,tank,drain])
  expect(placementProblem(doc.parts)).toBeUndefined()
  expect(openMounts(doc)).toEqual([])
  expect(inlet(doc.parts,screw)).toBe(tank)
  expect(outlet(doc.parts,screw).to).toBe(drain)
  expect(openMounts(machine('One foot',[screw,{...drain,pos:localPoint(drain,[0,0,.044])}]))).toContain(screw)
  expect(openMounts(machine('No pan',[screw,tank]))).toContain(screw)
})

it('requires a grounded support at both feet, even across a pair of separate shelves',()=>{
  for(const kind of ['wateringcan','screw'] as const){
    const p=part(kind,'stand',[0,.119,0],{yaw:.61})
    const feet=[-1,1].map(side=>part('support','foot'+side,
      localPoint(p,[(kind==='screw'?.45:.27)*p.length,-.119,side*.62*p.width]),
      {length:.047,width:.03,height:.119,yaw:p.yaw}))
    expect(openMounts(machine('One shoe',[p,feet[0]]))).toContain(p)
    expect(openMounts(machine('Both shoes',[p,...feet]))).toEqual([])
    expect(openMounts(machine('Floating',[p,...feet.map(f=>({...f,height:.096,pos:localPoint(f,[0,.023,0])}))]))).toContain(p)
  }
})

it('plays the same uphill pour, first discharge, last pocket, drain and soundtrack after a seek',async()=>{
  const {design,screw,tank,can,sink}=uphill()
  expect(placementProblem(design.parts)).toBeUndefined()
  expect(openMounts(design)).toHaveLength(0)
  expect(inlet(design.parts,screw)).toBe(tank)
  expect(outlet(design.parts,can).to).toBe(tank)
  expect(outlet(design.parts,screw).to).toBe(sink)
  const {take,preview,scene}=await replay(design,t=>{
    const route=transport(t,screw)
    expect(route.frame(.4).wet).toHaveLength(0)
    const flight=route.frame(1.06)
    expect(flight.wet[0].from).toBe(0)
    expect(flight.wet[0].to).toBeGreaterThan(1.92)
    const last=route.frame(3.2).wet
    expect(last).toHaveLength(1)
    expect(last[0].from).toBeGreaterThan(1.5)
    expect(last[0].to).toBeCloseTo(3,2)
    expect(route.frame(3.63).wet).toHaveLength(0)
    expect(route.frame(1.06)).toEqual(flight)
  })
  expect(scene.keys).toEqual(['can:0','lift:0'])
  expect(scene.contract).toBe('rg-scene/3')
  expect(take.hits.map(h=>h.a)).toEqual(['can','lift','sink'])
  expect(take.water!.spilled).toBe(0)
  expect(take.water!.drained/ml).toBeCloseTo(248,0)
  expect(take.water!.held+take.water!.drained).toBeCloseTo(initial(can)+initial(tank),10)
  const parts=scene.objects.map(o=>o.sections!)
  expect(parts.every(a=>a.some(s=>!s.flex&&s.triangles>60))).toBe(true)
  expect(parts.flat().filter(s=>s.flex&&s.color===0x91ddf2).length).toBeGreaterThan(4)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  expect(plan.shots.map(s=>s.label)).toEqual([can.name,screw.name,sink.name,screw.name,sink.name])
  for(const p of [can,screw,sink]){
    const c=cues(take).find(c=>c.signal===p.kind&&c.flow)!
    expect(c.start).toBe(take.hits.find(h=>h.a===p.id)!.t)
    expect(synthesize(c,24000).some(x=>Math.abs(x)>.01)).toBe(true)
  }
  const pos=new Vector3(),rot=new Quaternion(),centre=new Vector3(...canCentre(can))
  centre.x-=canAxis(can)[0]
  for(let i=0;i<plan.shots[0].end*take.fps;i++){
    const j=i*14
    const at=centre.clone().applyQuaternion(rot.fromArray(take.samples,j+3)).add(pos.fromArray(take.samples,j))
    const {x,y}=project(plan.view(i/take.fps),at.toArray(),16/9)
    expect(Math.min(x,1-x,y,1-y)).toBeGreaterThan(.17)
  }
  const times=[0,.031,.2,.39,.492,.66,.82,1.219,1.34,1.464,2,2.4,2.75,3.187,3.411,3.53,3.68,4.5,.82]
  for(const p of [can,screw])measure(take,p,times)
},20000)

it('keeps a closed valve and an obstructed handle distinct from a free pour',async()=>{
  const p=part('wateringcan','can',[0,0,0],{tune:{lean:83,rate:0}})
  const block=part('support','stop',[-.118,.262,0],{width:.194,length:.102,height:.076})
  const leg=part('support','leg',[-.134,0,-.08],{length:.053,width:.032,height:.262,material:'maple'})
  const locked=await simulate(machine('Closed',[p],2))
  p.tune!.rate=1800
  const held=machine('Held',[{...p,tune:{...p.tune}},block,leg],2)
  expect(openMounts(held)).toHaveLength(0)
  expect(placementProblem(held.parts)).toBeUndefined()
  const halted=filmPoses(await simulate(held))
  const free=await simulate(machine('Open',[p],2))
  const angle=(t:Take)=>Math.abs(t.samples.at(-2)!)
  expect(angle(locked)).toBeGreaterThan(.63)
  expect(locked.water!.held).toBeCloseTo(initial(p),10)
  expect(angle(halted)).toBeLessThan(.4)
  expect(halted.water!.held).toBeGreaterThan(free.water!.held)
  expect(free.water!.spilled).toBeCloseTo(initial(p),10)
  const model=new Sculpture()
  model.update(halted.machine.parts,[])
  const root=model.root.children.find(n=>n.userData.key==='can:0')!
  const v=new Vector3()
  let closest=Infinity
  for(const time of [24,25,26,27,28,29,30,90,120,240,479].map(f=>f/240)){
    model.sample(halted,time)
    root.updateMatrixWorld(true)
    let gap=Infinity
    root.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node.material.name!=='spunGold')return
      const x=node.geometry.attributes.position
      for(let j=0;j<x.count;j++){
        v.fromBufferAttribute(x,j).applyMatrix4(node.matrixWorld)
        if(Math.abs(v.x-block.pos[0])<block.length*.5&&Math.abs(v.z)<block.width*.5)
          gap=Math.min(gap,block.pos[1]-v.y)
      }
    })
    closest=Math.min(closest,gap)
    if(time>=.375)expect(gap).toBeLessThan(.000093)
  }
  expect(closest).toBeGreaterThan(0)
  expect(closest).toBeLessThan(.00003)
  model.dispose()
})

it('seats fixed fittings against older wide screws without moving the saved axle or the stream endpoint',async()=>{
  const p=part('screw','lift',[.112,.007,.13],{length:.54,height:.092,width:.1175,yaw:.79})
  const t=filmPoses(await simulate(machine('Lay flat',[p],1)))
  expect(screwSeat(p,t)).toBe(0)
  const modern={...t,samples:t.samples.slice()}
  const shift=flute(p)-auger(p).rise
  expect(shift).toBeLessThan(-.01)
  for(let i=1;i<t.samples.length;i+=7)t.samples[i]+=shift
  const copy=t.samples.slice()
  const old=checkedTake(t,t.samples)
  for(const i of [0,1,2,3]){
    const invalid=copy.slice()
    invalid[i]+=.001
    expect(()=>checkedTake(t,invalid)).toThrow('Initial recorded pose')
  }
  const scene=compileScene(old,[0,.532,1])
  expect(scene.objects.find(o=>o.key==='lift:base')!.pos[1]).toBeCloseTo(p.pos[1]+shift,8)
  expect(jets(t).get(p.id)!.fall).toBeCloseTo(p.pos[1]+shift+port(p)[1],8)
  const [before]=obstacles(old),[after]=obstacles(modern)
  expect(before.max[1]-after.max[1]).toBeCloseTo(shift,7)
  const model=new Sculpture()
  model.update([p],[])
  const base=model.root.children.find(n=>n.userData.key==='lift:base')!
  for(const take of [old,modern,old]){
    model.sample(take,.65)
    const heights:number[]=[]
    base.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node.material.name!=='walnut')return
      const x=node.geometry.attributes.position
      for(let j=0;j<x.count;j++)heights.push(x.getY(j)+base.position.y)
    })
    expect(Math.min(...heights)).toBeCloseTo(p.pos[1],7)
    expect(Math.max(...heights)).toBeCloseTo(take.samples[1]+p.height*.5,7)
  }
  model.dispose()
  expect(t.samples).toEqual(copy)
})
