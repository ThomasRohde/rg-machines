import { expect } from 'vitest'
import type { Machine,Take } from '../src/model'
import { machineFrom,takeFile } from '../src/documents/format'
import { makeFilm,readMovie } from '../src/documents/movie'
import { playbackCues } from '../src/cinema/sound'
import { cues } from '../src/cinema/voices'
import { filmPlan } from '../src/cinema/filmPlan'
import { simulate } from '../src/physics/simulate'
import { compileScene } from '../renderer/scene'

const bytes=(v:Float32Array)=>Buffer.from(v.buffer,v.byteOffset,v.byteLength)

/** Run real workshop physics and both interchange paths. A worker can request
 * an arbitrary subset in any order, including a repeated time after a seek. */
export async function replay(design:Machine,inspect?:(take:Take)=>void){
  const preview=await simulate(machineFrom(design))
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:true})
  const film=await readMovie(new Uint8Array(await (await makeFilm(preview,plan)).arrayBuffer()))
  const legacy=await readMovie(new Uint8Array(await (await takeFile(preview)).arrayBuffer()))
  expect(legacy.take.fps).toBe(60)
  expect(bytes(legacy.take.samples).equals(bytes(preview.samples))).toBe(true)
  expect(film.shots).toEqual(plan.shots)
  expect(playbackCues(preview)).toEqual(cues(film.take))
  expect(playbackCues(legacy.take)).toEqual(cues(legacy.take))
  expect(film.take.fps).toBe(preview.solverSamples?preview.hz:preview.fps)
  expect(bytes(film.take.samples).equals(bytes(preview.solverSamples??preview.samples))).toBe(true)
  for(const {take} of [legacy,film]){
    expect(take.keys).toEqual(preview.keys)
    expect(take.duration).toBe(preview.duration)
    expect(take.hits).toEqual(preview.hits)
    expect(take.water).toEqual(preview.water)
    expect(take.circuit).toEqual(preview.circuit)
    inspect?.(take)
  }
  const {take}=film
  const flex:Float32Array[]=[],lights:Float32Array[]=[]
  const times=[take.duration*.673,0,take.duration,take.duration*.673]
  const scene=compileScene(take,times,(type,data)=>{
    if(type==='flex')flex.push(data as Float32Array)
    if(type==='lights')lights.push(data as Float32Array)
  })
  expect(scene.objects.filter(o=>o.index!==undefined).map(o=>o.key)).toEqual(take.keys)
  expect(lights.length).toBe(scene.lights?times.length:0)
  if(lights.length){
    expect(lights.every(a=>a.length===12*scene.lights!)).toBe(true)
    expect(bytes(lights[0]).equals(bytes(lights.at(-1)!))).toBe(true)
  }
  const moving=scene.objects.flatMap(o=>o.sections??[]).filter(s=>s.flex)
  expect(flex.length).toBe(moving.length*times.length)
  for(let i=0;i<moving.length;i++){
    expect(bytes(flex[i]).equals(bytes(flex[flex.length-moving.length+i]))).toBe(true)
  }
  return {scene,preview,take,flex,moving}
}
