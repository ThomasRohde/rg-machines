import { filmPoses, openFile, takeFile } from '../documents/format.ts'
import { MiB, sha256, utf8 } from '../documents/archive.ts'
import { MAX_TAKE } from '../documents/recording.ts'
import type { Take } from '../model.ts'
import { compile } from './compiler.ts'
import { ensure } from './time.ts'
import type { Direction } from './types.ts'

export interface Project { active:string; directions:Direction[] }
const magic='RGD1'
const maxMetadata=48*MiB

function validate(project:Project,take:Take) {
  ensure(project && Array.isArray(project.directions)&&project.directions.length>0&&project.directions.length<=32,
    'Choose between 1 and 32 directions.')
  const ids=new Set<string>()
  for(const d of project.directions){
    compile(d,take)
    ensure(!ids.has(d.id),'Duplicate direction identifier.')
    ids.add(d.id)
  }
  ensure(ids.has(project.active),'The active direction is missing.')
}

/** The recording is embedded exactly once. Preserve the sparse planning
 * cadence even when saving the higher-rate solver track. */
export async function projectFile(take:Take,project:Project) {
  validate(project,take)
  const recording=await takeFile(filmPoses(take))
  const checksum=await sha256(new Uint8Array(await recording.arrayBuffer()))
  const meta=utf8.encode(JSON.stringify({version:1,previewHz:take.fps,checksum,project}))
  ensure(meta.length<=maxMetadata,'Directions exceed 48 MiB. Save fewer versions together.')
  const length=new ArrayBuffer(4)
  new DataView(length).setUint32(0,meta.length,true)
  return new Blob([magic,length,meta,recording],{type:'application/octet-stream'})
}

export async function readProject(file:Blob):Promise<{take:Take;project:Project}> {
  ensure(file.size>8 && file.size<=8+maxMetadata+MAX_TAKE && await file.slice(0,4).text()===magic,
    'Choose an RG Director Studio .rgdirection file.')
  const size=new DataView(await file.slice(4,8).arrayBuffer()).getUint32(0,true)
  ensure(size<=maxMetadata && file.size>8+size,'Invalid direction header.')
  const {version,previewHz,checksum,project}=JSON.parse(await file.slice(8,8+size).text())
  const data=file.slice(8+size)
  ensure(version===1 && await sha256(new Uint8Array(await data.arrayBuffer()))===checksum,'This direction does not match the recording.')
  const dense=await openFile(data)
  ensure('samples' in dense,'The recording is missing.')
  let take=dense
  if(dense.fps!==previewHz){
    ensure(previewHz===60 && dense.fps===240 && dense.hz===240,'Unsupported recording rate.')
    const stride=dense.keys.length*7
    const samples=new Float32Array((Math.round(dense.duration*previewHz)+1)*stride)
    for(let i=0;i<samples.length;i+=stride)samples.set(dense.samples.subarray(i*4,i*4+stride),i)
    take={...dense,fps:previewHz,samples,solverSamples:dense.samples}
  }
  validate(project,take)
  return {take,project}
}
