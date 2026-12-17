import { electrical } from '../src/props/power-layout.ts'
import { wet } from '../src/props/water-layout.ts'
import { requireFilmSupport, workshopGeometry } from '../src/documents/filmSupport.ts'
import { workshopMeshes, type FitExposures, type Sink } from './mesh.ts'
import { closeSync,openSync,writeSync } from 'node:fs'
import { join } from 'node:path'
import { dominoFaces, pips, weight, type Turning } from '../src/art/profiles.ts'
import { recordedBodies, rampPath, rampSection } from '../src/physics/layout.ts'
import { roomGallery, workshopSurfaces } from '../src/physics/surfaces.ts'
import type { Machine, Take } from '../src/model.ts'

export function sceneContract(machine:Machine) {
  if(machine.parts.some(p=>p.kind==='spotlight'))return 'rg-scene/6'
  if(machine.parts.some(p=>p.kind==='lamp'))return 'rg-scene/5'
  if(machine.parts.some(p=>p.kind==='waterwheel'||p.kind==='sponge'))return 'rg-scene/4'
  if(machine.parts.some(p=>wet(p)||electrical(p)||['candle','confetti','tambourine','tackle','lift','trolley','trapdoor'].includes(p.kind)))return 'rg-scene/3'
  return workshopGeometry(machine).size?'rg-scene/2':'rg-scene/1'
}

/** Geometry v1. Keep all dimensions in the app's local, Y-up coordinate system.
 * Only the Blender adapter changes basis. Moving keys index the binary pose stream. */
export function compileScene(take: Take, times:number[]=[], write:Sink=()=>{}, fit?:FitExposures) {
  requireFilmSupport(take)
  const {machine, keys, fps, duration} = take
  const indices = new Map(keys.map((k,i)=>[k,i]))
  const include=workshopGeometry(machine)
  const meshes=include.size?workshopMeshes(take,include,times,write,fit):undefined
  const objects = machine.parts.flatMap(p => recordedBodies(p,take).map(body => {
    const profiles: {points:[number,number][], finish:string}[] = []
    const lathe: Turning = {turn(points,finish) {profiles.push({points,finish})}}
    const details: {
      track?: {path: ReturnType<typeof rampPath>, width: number} & ReturnType<typeof rampSection>
      dots?: number[][]
    } = {}
    if (p.kind === 'ramp' && !include.has(p.id)) details.track = {path:rampPath(p), width:p.width, ...rampSection(p)}
    if (p.kind === 'weight') weight(lathe,p)
    if (p.kind === 'domino') {
      const {top, bottom} = dominoFaces(Number(body.key.split(':').at(-1)))
      details.dots = [pips[bottom], pips[top]]
    }
    const sections=meshes?.get(body.key)
    if(include.has(p.id) && !sections)throw Error('Missing workshop root '+body.key)
    const shapes = sections?[]:body.shapes.filter(s => !profiles.length && (!details.track || s.tag === 'pillar'))
    const index = indices.get(body.key)
    if ((index === undefined) !== (body.motion === 'fixed')) throw Error('Invalid body binding ' + body.key)
    return {key:body.key,index,kind:p.kind,material:p.material,pos:body.pos,rot:body.rot,
      shapes,profiles,sections,...details}
  }))
  return {contract:sceneContract(machine),space:machine.space,surfaces:workshopSurfaces(machine.space),
    ...machine.space==='room'?{gallery:roomGallery}:{},objects,fps,duration,keys,...meshes?.lights?{lights:meshes.lights}:{}}
}

export function stageScene(take:Take,work:string,times:number[],options:{fit?:FitExposures,check?:boolean}={}) {
  const files=new Map<string,number>()
  try {
    return compileScene(take,times,(name,data)=>{
      // The native CPU camera check builds the real mesh and validates
      // each topology entry, but does not open the GPU animation streams.
      if(options.check&&name!=='mesh')return
      if(!files.has(name))files.set(name,openSync(join(work,'job.'+name),'wx'))
      const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
      for(let offset=0;offset<bytes.length;){
        const n=writeSync(files.get(name)!,bytes,offset)
        if(!n)throw Error('Incomplete mesh write')
        offset+=n
      }
    },options.fit)
  } finally {for(const fd of files.values())closeSync(fd)}
}
