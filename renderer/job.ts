import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmdirSync, statfsSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { filmAt } from '../src/direction/time.ts'
import type { Movie } from '../src/documents/movie.ts'
import { frameName, type Command } from './arguments.ts'
import { codeHash, hash, verifyImage, type Runtime } from './platform.ts'

type Cuts={t:number,end:number}[]
/** Bound the exposures, including the neighbours used by the OptiX
 * filter. Preserve output order for the benchmark and for resume. */
export function frameBatch(order:number[],speed:number,rate:number,shots:Cuts,neighbours:boolean,capacity=Infinity) {
  if(!order.length||!(capacity>=1))throw Error('No room for an output frame.')
  if(!neighbours)return {frames:order.slice(0,capacity),exposures:undefined}
  const keys=new Set<number>()
  const time=(i:number)=>i*speed/rate
  let count=0
  for(const i of order){
    const shot=shots.findLast(s=>time(i)>=s.t)!
    const next=[i]
    if(i>0&&time(i-1)>=shot.t)next.push(i-1)
    if(time(i+1)<shot.end)next.push(i+1)
    if(keys.size+next.filter(k=>!keys.has(k)).length>capacity)break
    for(const k of next)keys.add(k)
    count++
  }
  if(!count)throw Error('No room for an output frame and its shutter neighbours.')
  return {frames:order.slice(0,count),exposures:[...keys].sort((a,b)=>a-b)}
}

const GiB=1024**3
export function freeSpace(dir:string) {
  const stat=statfsSync(dir)
  return stat.bavail*stat.bsize
}

export function estimate(args:Command, pending:number, count:number, complete:boolean) {
  const {width,height,rate}=args.settings
  const frames=pending*width*height*13 // EXR + 16-bit display PNG
  const output=complete && args.action!=='still' ?
    Math.ceil(width*height*count*(args.master?1.18:.21)*Math.max(1,24/rate)):0
  return frames + output
}

export function spaceCheck(out:string, bytes:number) {
  const free=freeSpace(out)
  console.log((free/GiB).toFixed(1)+' GiB free · estimated additional space '+(bytes/GiB).toFixed(2)+' GiB')
  if (free<bytes+256*1024**2) throw Error('Insufficient disk space. Choose another --out volume or a smaller --frames range.')
}

export function identity(input:string, args:Command, env:Runtime, contract='rg-scene/1') {
  const {device,name,version,build,binaryHash,lookup,gpu,driver,api}=env.info
  const backend=args.backend
  if (backend==='rust' && (!binaryHash || !lookup || !gpu?.uuid || device!=='OPTIX'))
    throw Error('Missing native build or device identity.')
  const spec={format:1,contract,input,backend,renderer:codeHash(backend),assets:env.textures.hash,
    ...(backend==='rust'?{native:{version,shader:build,binaryHash,lookup,device,name,filter:env.info.filter,
      uuid:gpu?.uuid,cudaDriver:gpu?.cudaDriver,compute:gpu?.compute,driver,api}}
      :{blender:{version,build,device,name,driver}}),settings:args.settings}
  return {id:hash(JSON.stringify(spec)),spec}
}

export function writeJson(path:string, data:unknown) {
  const temp=path+'.'+randomUUID()+'.tmp'
  writeFileSync(temp,JSON.stringify(data,null,2)+'\n',{flag:'wx'})
  renameSync(temp,path)
}

function record(path:string) {
  const stat=lstatSync(path)
  if (!stat.isFile() || stat.size>512*1024) throw Error('Invalid job record '+path)
  return JSON.parse(readFileSync(path,'utf8'))
}

function directory(path:string) {
  mkdirSync(path,{recursive:true})
  const stat=lstatSync(path)
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('Expected a dedicated directory at '+path)
}

/** A matching identity is necessary even if no frame has completed yet. The
 * lock lives for the whole run, including video encoding and verification. */
export function acquire(out:string, resume:boolean, info:ReturnType<typeof identity>) {
  directory(out)
  const manifest=join(out,'job.json'), lock=join(out,'.rg-render.lock')
  if (existsSync(manifest)) {
    if (!resume) throw Error('Job exists. Use --resume or choose a new --out directory.')
    const saved=record(manifest)
    if (saved.id!==info.id || hash(JSON.stringify(saved.spec))!==info.id)
      throw Error('Job mismatch. Input, renderer, assets, device or settings differ. Use a new --out directory.')
  } else if (readdirSync(out).length) {
    throw Error('Refusing to overwrite an unrelated directory. Choose an empty --out.')
  }
  if (resume && existsSync(lock)) {
    const {pid}=record(lock)
    if (!Number.isSafeInteger(pid) || pid<=0) throw Error('Invalid render lock at '+lock)
    try { process.kill(pid,0) }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code!=='ESRCH') throw e
      unlinkSync(lock)
    }
  }
  if (existsSync(lock)) throw Error('This job is running. Wait for the other renderer to close.')
  writeFileSync(lock,JSON.stringify({pid:process.pid}),{flag:'wx'})
  try {
    if (!existsSync(manifest)) writeJson(manifest,info)
    for (const dir of ['linear','frames','receipts']) directory(join(out,dir))
    const work=mkdtempSync(join(out,'.stage-'))
    return {out,work,id:info.id, close() {
      try {
        // Only this invocation's private staging files are disposable.
        for (const file of readdirSync(work)) {
          if (/^(?:job\.(?:json|f32|mesh|flex|lights|grain)|mix\.wav|\d{6}\.(?:exr|png)|film\.mp4|master\.mov)$/.test(file))
            unlinkSync(join(work,file))
        }
        if (!readdirSync(work).length) rmdirSync(work)
      } finally { unlinkSync(lock) }
    }}
  } catch (e) {
    unlinkSync(lock)
    throw e
  }
}

export type Job=ReturnType<typeof acquire>
/** Discard only the streams staged in this job's private scratch
 * directory. Verified images and receipts persist across batches. */
export function clearGeometry(job:Pick<Job,'work'>) {
  for(const name of ['mesh','flex','lights','grain']){
    const file=join(job.work,'job.'+name)
    if(existsSync(file))unlinkSync(file)
  }
}

export interface Frame {
  event:'frame'
  index:number
  time:number
  cut:number
  seconds:number
  projection:Record<string,number[]>
  latencySeconds?:number
  gpu?:Record<string,unknown>
  io?:Record<string,number>
}

function paths(out:string,index:number) {
  const name=frameName(index)
  return {exr:join(out,'linear',name+'.exr'), png:join(out,'frames',name+'.png'),
    receipt:join(out,'receipts',name+'.json')}
}

function fingerprint(path:string) {
  const stat=lstatSync(path)
  if (!stat.isFile() || stat.size>256*1024**2) throw Error('Invalid frame file '+path)
  return {bytes:stat.size,sha256:hash(readFileSync(path))}
}

export function valid(job:Job, index:number) {
  const path=paths(job.out,index)
  if (!existsSync(path.receipt)) return false
  try {
    const data=record(path.receipt)
    if (data.id!==job.id || data.index!==index) return false
    for (const key of ['exr','png'] as const) {
      const expected=data[key]
      if (statSync(path[key]).size!==expected.bytes || fingerprint(path[key]).sha256!==expected.sha256) return false
    }
    return true
  } catch { return false }
}

export function accept(job:Job, frame:Frame, settings:Command['settings']) {
  const dest=paths(job.out,frame.index)
  const name=frameName(frame.index)
  const files={exr:join(job.work,name+'.exr'),png:join(job.work,name+'.png')}
  for (const file of Object.values(files)) verifyImage(file,settings.width,settings.height)
  const exr=fingerprint(files.exr), png=fingerprint(files.png)
  for (const key of ['exr','png'] as const) renameSync(files[key],dest[key])
  // A crash between renames leaves no matching receipt. A resume repairs the pair.
  writeJson(dest.receipt,{...frame,id:job.id,exr,png})
  return exr.bytes+png.bytes
}

/** Render paid-for production frames as the benchmark. Spread them across
 * the edit, omit first-frame startup from the warm average, then fill gaps. */
export function schedule(frames:number[], movie:Movie, rate:number) {
  if (frames.length<12) return {order:frames,warm:0}
  const indices=new Set([frames[0]])
  const nearest=(time:number)=>{
    const target=Math.round(time*rate/movie.choices.speed)
    indices.add(frames.reduce((a,b)=>Math.abs(a-target)<=Math.abs(b-target)?a:b))
  }
  const duration=movie.timing?.duration??movie.take.duration
  const strike=movie.take.hits.find(h=>h.type==='bell'||h.type==='chime')
  nearest(duration*.13)
  nearest(duration*.54)
  nearest(strike ? (movie.timing ? filmAt(movie.timing,strike.t) : strike.t) : duration*.91)
  if (indices.size<3) {
    indices.add(frames[Math.floor(frames.length/2)])
    indices.add(frames.at(-1)!)
  }
  return {order:[...indices,...frames.filter(i=>!indices.has(i))],warm:indices.size}
}
