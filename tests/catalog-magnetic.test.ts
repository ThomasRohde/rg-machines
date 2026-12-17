import {beforeAll,expect,it} from 'vitest'
import {CatmullRomCurve3,Mesh,Quaternion,TubeGeometry,Vector3} from 'three/webgpu'
import {bobbin,capsule} from '../src/art/magnetic'
import {retainPalette} from '../src/art/materials'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {timeline} from '../src/cinema/timeline'
import {cues} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {localPoint} from '../src/props/rig'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {magnetEdge,sensor,terminal} from '../src/props/power-layout'
import {powerAt} from '../src/props/power-recording'
import {Sculpture} from '../src/viewport/sculpture'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {holding} from './catalog-magnetic'

beforeAll(()=>retainPalette())

function track(take:Take,p:Part,i:number){
  const k=(i*take.keys.length+take.keys.indexOf(p.id+':0'))*7
  return {p:new Vector3().fromArray(take.samples,k),q:new Quaternion().fromArray(take.samples,k+3)}
}

it('keeps the suspension bush, enamel and metal shoes flush and tiles both reading faces exactly once',()=>{
  const rig=new Sculpture()
  try{
    for(const length of [.039,.078,.195]){
      const p=part('magnet','bar',[0,0,0],{length})
      rig.update([p],[])
      const area=[0,0],extent=new Vector3()
      const a=new Vector3(),b=new Vector3(),c=new Vector3()
      rig.root.traverseVisible(mesh=>{
        if(!(mesh instanceof Mesh))return
        const {index,attributes:{position}}=mesh.geometry
        const read=(v:Vector3,i:number)=>v.fromBufferAttribute(position,index?index.getX(i):i)
        const n=index?.count??position.count
        for(let i=0;i<n;i+=3){
          read(a,i);read(b,i+1);read(c,i+2)
          for(const v of [a,b,c])extent.set(Math.max(extent.x,Math.abs(v.x)),
            Math.max(extent.y,Math.abs(v.y)),Math.max(extent.z,Math.abs(v.z)))
          if(Math.abs(Math.abs(a.z)-p.width*.5)>1e-8||Math.abs(a.z-b.z)>1e-8||Math.abs(a.z-c.z)>1e-8)continue
          area[a.z>0?1:0]+=Math.abs(b.sub(a).cross(c.sub(a)).z)*.5
        }
      })
      for(const [i,n] of [length,p.height,p.width].entries())expect(extent.getComponent(i)).toBeCloseTo(n*.5,7)
      for(const side of area)expect(side).toBeCloseTo((length-2*magnetEdge)*(p.height-2*magnetEdge),8)
    }
  }finally{rig.dispose()}
})

it('settles a steel ball at the moving pole face through every dense sample',async()=>{
  const bar=part('magnet','bar',[0,0,0])
  const ball=part('marble','ball',[.098,0,0],{mass:.024,length:.032,material:'steel'})
  const doc=machine('Catch',[bar,ball],2)
  const {take}=await replay(doc)
  const r=magnetEdge
  let worst=0,rest=0
  for(let i=0;i<=take.fps*take.duration;i++){
    const pose=track(take,bar,i)
    const v=track(take,ball,i).p.sub(pose.p).applyQuaternion(pose.q.invert())
    const delta=v.toArray().map((n,j)=>Math.max(0,Math.abs(n)-[bar.length,bar.height,bar.width][j]/2+r))
    const error=ball.length/2+r-Math.hypot(...delta)
    worst=Math.max(worst,error)
    if(i>take.fps*1.7)rest=Math.max(rest,Math.abs(error))
  }
  expect(worst).toBeLessThan(.00004)
  expect(rest).toBeLessThan(.00008)
  expect(track(take,ball,take.fps*2).p.x).toBeLessThan(.074)
  expect(track(take,bar,take.fps*2).p.x).toBeGreaterThan(.005)
  expect(take.hits.some(h=>h.type==='impact'&&[h.a,h.b].every(k=>k===bar.id||k===ball.id))).toBe(true)
  expect((await simulate(doc)).solverSamples).toEqual(take.samples)
},15000)

it('seats the free pole against a steel bolt without pulling the shaft out of its guide',async()=>{
  const bar=part('magnet','bar',[0,0,0],{tune:{field:66}})
  const bolt=part('bolt','load',[.129,0,0],{material:'steel'})
  const {take}=await replay(machine('Moving stop',[bar,bolt],2))
  const start=track(take,bolt,0).p
  let nearest=1,travel=0,slip=0
  for(let i=0;i<=take.fps*take.duration;i++){
    const pole=track(take,bar,i),shaft=track(take,bolt,i)
    const end=new Vector3(-bolt.length/2,0,0).applyQuaternion(shaft.q).add(shaft.p)
      .sub(pole.p).applyQuaternion(pole.q.invert())
    nearest=Math.min(nearest,end.x-bar.length/2)
    travel=Math.max(travel,start.x-shaft.p.x)
    slip=Math.max(slip,Math.hypot(start.y-shaft.p.y,start.z-shaft.p.z))
  }
  expect(travel).toBeCloseTo(.01848,5)
  expect(slip).toBeLessThan(.000001)
  expect(Math.abs(nearest)).toBeLessThan(.00004)
},15000)

it('shares saturated forces and keeps a light pair together without runaway drift',async()=>{
  const patch={mass:.0053,tune:{field:66}}
  const a=part('magnet','a',[.109,0,0],patch),b=part('magnet','b',[0,0,0],{...patch,material:'steel'})
  const {take}=await replay(machine('Join',[a,b],2))
  let drift=0,minimum=1
  for(let i=0;i<=take.duration*take.fps;i++){
    const u=track(take,a,i).p,v=track(take,b,i).p
    drift=Math.max(drift,Math.hypot(u.x+v.x-.109,u.z+v.z)*.5)
    minimum=Math.min(minimum,u.distanceTo(v))
  }
  expect(drift).toBeLessThan(.0015)
  expect(minimum).toBeGreaterThan(a.length-.00008)
  expect(minimum).toBeLessThan(a.length+.0001)
},15000)

it('fits continuous winding tails between the cheeks with clear spacing between turns and room below',()=>{
  for(const length of [.08,.113,.126,.157,.194,.24]){
    const {origin,end,flange,rim,hub,n,pitch,path,wireR}=bobbin(part('coil','coil',[0,0,0],{length}))
    expect(pitch-2*wireR).toBeGreaterThan(.0002)
    const line=new CatmullRomCurve3(path.map(q=>new Vector3(...q)))
    const count=Math.ceil(48*n)+42
    line.arcLengthDivisions=count*2
    const tube=new TubeGeometry(line,count,wireR,14,false)
    const v=new Vector3()
    let wood=1,gap=1,core=1
    for(let i=0;i<tube.attributes.position.count;i++){
      v.fromBufferAttribute(tube.attributes.position,i)
      wood=Math.min(wood,v.y-.012)
      const r=Math.hypot(v.y-origin[1],v.z-origin[2])
      if(r<rim)gap=Math.min(gap,end-flange-Math.abs(v.x-origin[0]))
      core=Math.min(core,r-hub)
    }
    tube.dispose()
    expect(wood).toBeGreaterThan(.0003)
    expect(gap).toBeGreaterThan(.00005)
    // The enamel beds into the insulating sleeve at the two bends.
    expect(core).toBeGreaterThan(-.000085)
    for(const i of [0,1]){
      const [x,y,z]=path.at(i?-1:0)!
      expect(Math.hypot(x-(i?.026:-.026),z-.034)).toBeLessThan(.006)
      expect(y).toBeGreaterThan(.012)
      expect(y).toBeLessThan(.02)
    }
  }
})

function contactGap(rig:Sculpture,take:Take,reed:Part,time:number){
  rig.sample(take,time)
  const g=rig.root.children.find(child=>child.userData.part===reed.id)!
  let gap=1
  g.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh)||mesh.userData.rigid||mesh.material.name!=='steel')return
    const a=mesh.geometry.attributes.position
    for(let i=0;i<a.count;i++)gap=Math.min(gap,Math.abs(a.getY(i)-sensor[1]))
  })
  return 2*gap
}

it('keeps the blades and the bulb on their own recorded ticks including the final release',async()=>{
  const {design,start,relay,winding,bulb}=holding()
  const {take,preview,scene}=await replay(design)
  expect(scene.objects.find(o=>o.key===relay.id+':base')!.sections!.find(s=>s.finish==='clear')?.flex).toBe(false)
  const beats=timeline(preview)
  expect(beats.map(b=>b.kind)).toEqual(['magnet','reed','coil','lamp'])
  expect(beats.at(-1)!.end).toBe(design.duration)
  expect(cues(take).filter(c=>c.signal==='reed')).toHaveLength(1)
  expect(take.keys).toEqual([start.id+':0'])
  const rig=new Sculpture()
  try{
    rig.update(design.parts,[])
    for(const n of [724,47,45,723,0,722,48,724,46,47]){
      const t=n/take.hz
      expect(powerAt(take,bulb.id,t)>0).toBe(n>=47&&n<723)
      expect(powerAt(take,winding.id,t)>0).toBe(n>=47&&n<723)
      expect(powerAt(take,relay.id,t)>0).toBe(n>=47&&n<724)
      expect(contactGap(rig,take,relay,t)).toBeCloseTo(n>=47&&n<724?0:.00336,7)
    }
  }finally{rig.dispose()}
  for(const d of [.08,.093,.24]){
    const wall=capsule(d)
    expect(wall[0]).toEqual(wall.at(-1))
    expect(Math.max(...wall.map(([r])=>r))).toBeCloseTo(.007,8)
    expect(Math.max(...wall.map(([,x])=>x))).toBeCloseTo(d*.344,8)
    expect(Math.min(...wall.map(([r])=>r))).toBeCloseTo(.0009,8)
  }
},16000)

it('follows the moving starter and the held circuit when the entire bench is turned',async()=>{
  const {design,start,relay,winding,bulb,pack}=holding()
  const frame={...pack,yaw:7*Math.PI/6,pos:[.012,0,-.045] as V3}
  for(const p of design.parts.reverse()){
    p.pos=localPoint(frame,p.pos)
    p.yaw+=frame.yaw
  }
  const take=await simulate(design)
  const {shots,view}=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
  expect(shots.map(s=>s.label)).toEqual([start,relay,winding,bulb].map(p=>p.name))
  const points=[localPoint(relay,sensor),localPoint(winding,[0,.037,-.011]),localPoint(bulb,[0,bulb.height-.029,-.01])]
  expect(take.keys).toEqual([start.id+':0'])
  let margin=1
  for(const [k,shot] of shots.entries()){
    for(let i=Math.ceil(shot.t*take.hz);i<shot.end*take.hz;i++){
      const p=k?points[k-1]:Array.from(take.solverSamples!.subarray(7*i,7*i+3)) as V3
      const {x,y,scale}=project(view(i/take.hz),p,aspect)
      margin=scale>0?Math.min(margin,x,y,1-x,1-y):-1
    }
  }
  expect(margin).toBeGreaterThan(.15)
  const closed=Array.from({length:1081},(_,i)=>i).filter(i=>powerAt(take,relay.id,i/take.hz)>0)
  expect(closed).toEqual(Array.from({length:677},(_,i)=>47+i))
},15000)

it('distinguishes a brief pulse from a miss and an actual holding field',async()=>{
  for(const [strength,miss,end] of [[0,false,58],[96,true,0],[96,false,286]] as const){
    const {design,relay,winding,bulb}=holding(3.2,strength,miss,2)
    const t=await simulate(design)
    const ticks=Array.from({length:481},(_,i)=>i).filter(i=>powerAt(t,relay.id,i/t.hz)>0)
    expect(ticks).toEqual(Array.from({length:Math.max(0,end-47)},(_,i)=>i+47))
    const beats=timeline(t)
    expect(powerAt(t,winding.id,.2)>0).toBe(!miss)
    expect(beats.some(b=>b.kind==='lamp')).toBe(!miss)
    if(!strength)expect(beats.find(b=>b.t<=.2&&b.end>.2)!.points[0].subject).toBe(bulb.id)
  }
},15000)

it('reverses the two field bands with the leads and keeps a zero-strength coil electrically live',async()=>{
  for(const [flip,strength] of [[false,62],[true,62],[false,0]] as const){
    const pack=part('battery','pack',[-.237,0,0])
    const coil=part('coil','coil',[0,0,0],{tune:{strength}})
    const leads=[0,1].map(i=>part('lead','lead'+i,[0,0,.03],{length:.34,
      ends:[terminal(pack,i),terminal(coil,flip?1-i:i)]}))
    const {take}=await replay(machine('Coil',[pack,coil,...leads],1.2))
    expect(Math.sign(powerAt(take,coil.id,.5,1))).toBe(flip?-1:1)
    const buffers:Float32Array[]=[]
    const series=workshopMeshes(take,new Set([coil.id]),[.5,0,.5],(kind,data)=>{
      if(kind==='flex')buffers.push(data as Float32Array)
    }).get('coil:base')!.filter(s=>s.flex)
    for(const frame of [0,1,2]){
      const seen=series.map(({finish},i)=>({finish,row:buffers[i+frame*series.length]})).filter(s=>s.row.some(Boolean))
      const names=seen.map(s=>s.finish)
      expect(names.includes('core')).toBe(frame!==1)
      if(!strength||frame===1){
        expect(names).toContain('ink')
        expect(names).not.toContain('cerulean')
        expect(names).not.toContain('scarlet')
      }else{
        const x=(coat:string)=>seen.find(s=>s.finish===coat)!.row[0]
        expect(x('scarlet')*x('cerulean')).toBeLessThan(0)
        expect(Math.sign(x('scarlet'))).toBe(flip?-1:1)
      }
    }
  }
},18000)
