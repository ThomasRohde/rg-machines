import { beforeAll,expect,it } from 'vitest'
import { Mesh } from 'three/webgpu'
import { makeBody,disposeBody } from '../src/art/parts'
import { retainPalette } from '../src/art/materials'
import { bodies } from '../src/physics/layout'
import { part,machine } from '../src/collection/tools'
import { simulate } from '../src/physics/simulate'
import { jackDeck,jackSeat,jackPlate } from '../src/props/toy-layout'
import { makeFilm,readMovie } from '../src/documents/movie'
import { filmPlan } from '../src/cinema/filmPlan'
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
