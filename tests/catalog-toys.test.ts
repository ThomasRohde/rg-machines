import { beforeAll,expect,it } from 'vitest'
import { Mesh,Triangle,Vector3 } from 'three/webgpu'
import { makeBody,disposeBody } from '../src/art/parts'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { part,machine } from '../src/collection/tools'
import { midnight } from '../src/collection/toy'
import { takeFile } from '../src/documents/format'
import { cableCurve } from '../src/art/cable-curve'
import { simulate } from '../src/physics/simulate'
import { engineSeat,gauge,jackDeck,jackSeat,jackPlate,railJoin,trainR } from '../src/props/toy-layout'
import { makeFilm,readMovie } from '../src/documents/movie'
import { filmPlan } from '../src/cinema/filmPlan'
import { recordingInfo } from '../renderer/cli'
import { compileScene } from '../renderer/scene'
import { unzip,zip,utf8 } from '../src/documents/archive'
import { cues } from '../src/cinema/voices'

// Keep the procedural wood and workshop reflection maps across variants.
beforeAll(()=>retainPalette())

it('keeps the bow, collar and jacket above the fork deck through the entire joint sweep',()=>{
  for(const length of [.058,.116,.29]){
    const p=part('jackbox','j',[0,0,0],{length,tune:{bow:58}})
    const passenger=makeBody(p,bodies(p).find(b=>b.key==='j:3')!)
    try {
      let lowest=Infinity,highest=-Infinity,side=0
      passenger.traverse(mesh=>{
        if(!(mesh instanceof Mesh))return
        const v=mesh.geometry.getAttribute('position')
        for(let i=0;i<v.count;i++){
          const x=v.getX(i),y=v.getY(i)
          highest=Math.max(highest,jackSeat(p)+y)
          if(y>length*.041)side=Math.max(side,Math.abs(v.getZ(i)))
          for(let degrees=-9;degrees<=62;degrees++){
            const tilt=degrees*Math.PI/180
            lowest=Math.min(lowest,jackSeat(p)+x*Math.sin(tilt)+y*Math.cos(tilt))
          }
        }
      })
      expect(lowest).toBeGreaterThan(jackDeck(p)+length*.01)
      expect(highest).toBeLessThan(length*.92)
      expect(side).toBeLessThan(length*.158)
      expect((jackDeck(p)-jackPlate(p))-.108*length).toBeGreaterThan(7*2*.009*length)
    } finally {disposeBody(passenger)}
  }
})

it('keeps folding tiles clear of the base and crossbar at both height limits',()=>{
  for(const height of [.1935,.327,.387,.9675]){
    const p=part('ladder','l',[0,0,0],{height,tune:{lean:0}})
    const [frame,...tiles]=bodies(p)
    const floor=frame.shapes[0].size[1],ceiling=height-frame.shapes.at(-1)!.size[1]/2
    for(const tile of tiles) {
      const group=makeBody(p,tile)
      try {
        let reach=0
        group.traverse(mesh=>{
          if(!(mesh instanceof Mesh))return
          const v=mesh.geometry.getAttribute('position')
          for(let i=0;i<v.count;i++)reach=Math.max(reach,Math.hypot(v.getX(i),v.getY(i)))
        })
        expect(tile.pos[1]-reach).toBeGreaterThan(floor)
        expect(tile.pos[1]+reach).toBeLessThan(ceiling)
      } finally {disposeBody(group)}
    }
  }
})

it('mills four continuous running edges on the signed arc at a constant gauge',()=>{
  for(const [length,curve] of [[.1185,0],[.36,-90],[.36,90],[.5925,31]]){
    const road=part('railway','road',[0,0,0],{length,tune:{curve}})
    const group=makeBody(road,bodies(road)[0])
    try{
      const k=curve*Math.PI/(180*length)
      const edges=new Map<number,Set<number>>()
      let error=0,normal=0
      group.traverse(mesh=>{
        if(!(mesh instanceof Mesh))return
        const v=mesh.geometry.getAttribute('position'),n=mesh.geometry.getAttribute('normal')
        for(let i=0;i<v.count;i++){
          if(Math.abs(v.getY(i)-road.height)>1e-7)continue
          const x=v.getX(i),z=v.getZ(i)
          const a=k?Math.atan2(k*x,1+k*z):0
          const lane=k?(Math.hypot(k*x,1+k*z)-1)/k:z
          error=Math.max(error,Math.abs(Math.abs(Math.abs(lane)-gauge/2)-.00379))
          normal=Math.max(normal,Math.abs(1-Math.hypot(n.getX(i),n.getY(i),n.getZ(i))))
          const edge=Math.round(lane*1e5)
          if(!edges.has(edge))edges.set(edge,new Set())
          edges.get(edge)!.add(Math.round((k?a/k:x)*1e5))
        }
      })
      expect(error).toBeLessThan(1e-6)
      expect(normal).toBeLessThan(1e-6)
      expect([...edges.values()].map(s=>s.size)).toEqual(Array(4).fill(Math.max(1,Math.abs(curve))+1))
    }finally{disposeBody(group)}
  }
})

it('keeps tyre clearance and both recorded axles on the express through a reverse bend',async()=>{
  const road=part('railway','road',[0,0,0],{length:.36,material:'walnut',tune:{curve:-90}})
  const next=railJoin({...road,id:'next',tune:{curve:90}},road)
  const engine=engineSeat(part('locomotive','e',[0,0,0],{material:'ivory',tune:{speed:244,drive:30,wind:2.5}}),road)
  const [chassis,rear,front]=bodies(engine)
  const beam=chassis.shapes.find(s=>s.tag==='beam')!
  const axle=rear.shapes.find(s=>s.tag==='axle')!
  expect(beam.size[2]/2+.0008).toBeLessThan(gauge-axle.size[1]/2)
  expect(front.pos[1]-engine.pos[1]).toBeCloseTo(trainR)
  const source=await simulate(machine('Ivory express',[road,next,engine],2))
  const plan=filmPlan(source,{speed:1,camera:'Director',scenery:true,muted:true})
  const {take}=await readMovie(new Uint8Array(await (await makeFilm(source,plan)).arrayBuffer()))
  expect(take.keys).toEqual(['e:0','e:1','e:2'])
  expect(take.hits.some(h=>h.a==='e' && h.type==='signal')).toBe(true)
  expect(take.samples).toEqual(source.solverSamples)
  expect(compileScene(take).objects.map(o=>o.key)).toEqual([
    ...bodies(road).map(b=>b.key),...bodies(next).map(b=>b.key),...take.keys,
  ])
})

it('round trips the first three toys, their hinges, finish groups and mechanism cues',async()=>{
  const doc=machine('On stage',[
    part('jackbox','jack',[-.27,0,0],{material:'ivory',tune:{bow:58}}),
    part('penguin','bird',[0,0,0],{material:'red',tune:{lean:-32}}),
    part('ladder','cascade',[.25,0,0],{material:'walnut',tune:{lean:57}}),
  ],2)
  const preview=await simulate(doc)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:true})
  const bytes=new Uint8Array(await (await makeFilm(preview,plan)).arrayBuffer())
  const {take,shots}=await readMovie(bytes)
  expect(take.machine).toEqual(doc)
  expect(take.fps).toBe(240)
  expect(take.samples).toEqual(preview.solverSamples)
  expect(take.hits).toEqual(preview.hits)
  expect(cues(take).some(c=>c.signal==='ladder')).toBe(true)
  expect(shots).toEqual(plan.shots)
  const scene=compileScene(take)
  expect(scene.contract).toBe('rg-scene/2')
  expect(scene.objects.filter(o=>o.index!==undefined).map(o=>o.key)).toEqual(take.keys)
  expect(take.keys).toHaveLength(11)
  for(const obj of scene.objects){
    expect(obj.shapes).toEqual([])
    expect(obj.sections?.length).toBeGreaterThan(1)
    expect(obj.sections?.every(s=>s.triangles>0 && s.vertices>0)).toBe(true)
  }
  const files=unzip(bytes)
  const version=JSON.parse(new TextDecoder().decode(files.get('manifest.json')))
  expect(version.geometry).toBe(2)
  files.set('manifest.json',utf8.encode(JSON.stringify({...version,geometry:1})))
  await expect(readMovie(new Uint8Array(await zip(files).arrayBuffer()))).rejects.toThrow('Geometry version')
})

it('preserves paid length on taut, slack, vertical and grounded cords',()=>{
  const shape=cableCurve()
  const a=new Vector3(0,.042,0)
  for(const [x,y,z,paid] of [[-.075,.062,0,.082],[-.014,.061,-.002,.082],
    [0,.061,0,.082],[0,.042,0,.09],[.001,.31,0,.291],[.4,.05,0,.01],[.15,.016,.03,12]]){
    const b=new Vector3(x,y,z),d=a.distanceTo(b)
    const path=shape(a,b,Math.max(0,paid-d),1,.0015)
    expect(path[0].distanceTo(a)).toBeLessThan(1e-8)
    expect(path.at(-1)!.distanceTo(b)).toBeLessThan(1e-8)
    expect(Math.min(...path.map(q=>q.y))).toBeGreaterThanOrEqual(.0015-1e-8)
    const length=path.slice(1).reduce((s,q,i)=>s+q.distanceTo(path[i]),0)
    expect(length).toBeCloseTo(Math.max(d,paid),4)
  }
})

it('mounts the eccentric rear axle and keeps the front axle concentric',()=>{
  for(const offset of [0,3.3,5.5]){
    const duck=part('duck','duck',[0,0,0],{tune:{offset}})
    const [frame,rear,front]=bodies(duck)
    const beam=frame.shapes.find(s=>s.tag==='beam')!
    for(const axle of [front,rear]){
      const tyre=axle.shapes.find(s=>s.tag==='tyre')!
      expect(axle.pos[1]+tyre.pos[1]).toBeCloseTo(tyre.size[1]/2,7)
      expect(tyre.pos[1]).toBeCloseTo(axle===front?0:offset*.001,7)
      expect(beam.size[2]/2+.001).toBeLessThan(gauge/2-.004)
    }
  }
})

it('leaves the recorded pull eyes clear of the painted lid and buffer stock',()=>{
  const doc=midnight()
  const triangle=new Triangle(),nearest=new Vector3()
  for(const p of doc.parts.filter(p=>p.kind==='cord')){
    const end=p.ends![0]!
    const parent=doc.parts.find(m=>m.id===end.part)!
    const body=bodies(parent).find(b=>b.key===parent.id+':'+end.body)!
    const group=makeBody(parent,body)
    try{
      const mesh=group.children.find(m=>m instanceof Mesh && m.material.name==='bunting') as Mesh
      const geometry=mesh.geometry,positions=geometry.getAttribute('position')
      const at=(i:number)=>geometry.index?.getX(i)??i
      for(const drop of p.id==='lead'?[0,.003,.006,.009]:[0]){
        const eye=new Vector3(...end.local)
        eye.y-=drop
        let min=Infinity
        for(let i=0;i<(geometry.index?.count??positions.count);i+=3){
          triangle.a.fromBufferAttribute(positions,at(i))
          triangle.b.fromBufferAttribute(positions,at(i+1))
          triangle.c.fromBufferAttribute(positions,at(i+2))
          min=Math.min(min,triangle.closestPointToPoint(eye,nearest).distanceTo(eye))
        }
        expect(min).toBeGreaterThan(p.width)
      }
    }finally{disposeBody(group)}
  }
})

it('replays Midnight at either pose rate with seekable cords, coil and all mechanism events',async()=>{
  const preview=await simulate(midnight())
  const legacy=await readMovie(new Uint8Array(await (await takeFile(preview)).arrayBuffer()))
  expect(legacy.take.fps).toBe(60)
  expect(legacy.take.samples).toEqual(preview.samples)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:true})
  const dense=await readMovie(new Uint8Array(await (await makeFilm(preview,plan)).arrayBuffer()))
  expect(dense.take.fps).toBe(240)
  expect(dense.shots).toEqual(plan.shots)
  for(const {take} of [legacy,dense]){
    expect(take.machine.parts).toHaveLength(11)
    expect(take.keys).toHaveLength(17)
    expect(take.duration).toBe(4.6)
    expect(take.hits).toEqual(preview.hits)
    expect(recordingInfo(take)).toEqual({parts:11,tracks:17,signal:18,impact:take.hits.length-18,
      roll:0,bell:0,chime:0})
    const bytes:Float32Array[]=[]
    const scene=compileScene(take,[2.57,0,2.57],(kind,data)=>{
      if(kind==='flex')bytes.push(data as Float32Array)
    })
    expect(scene.objects.filter(o=>o.index!==undefined).map(o=>o.key)).toEqual(take.keys)
    const animated=scene.objects.filter(o=>o.sections?.some(s=>s.flex))
    expect(animated.map(o=>o.key)).toEqual(['lead:base','jack:base','pull:base'])
    const count=animated.reduce((n,o)=>n+o.sections!.filter(s=>s.flex).length,0)
    expect(bytes).toHaveLength(count*3)
    expect(bytes.slice(0,count).every((v,i)=>v.every((x,j)=>x===bytes[2*count+i][j]))).toBe(true)
    expect(bytes[0].some((x,i)=>x!==bytes[count][i])).toBe(true)
  }
},20000)
