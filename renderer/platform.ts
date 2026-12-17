import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, statSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import type { Command } from './arguments.ts'

export const root = resolve(import.meta.dirname,'..')
export const ffmpeg = process.env.RG_FFMPEG || 'ffmpeg'
export const ffprobe = process.env.RG_FFPROBE || 'ffprobe'
const worker = join(root,'renderer','blender','worker.py')
const local = join(root,'.tools','blender-5.2.5-windows-x64','blender.exe')
const materials = resolve(process.env.RG_MATERIALS || join(root,'.tools','rg-materials'))
export const hash = (data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex')

function message(e:unknown) {
  return e instanceof Error ? e.message : String(e)
}

// Node loads the pinned Three.js modules once for this worker process.
// Hash those bytes once as well, even when comparing many render settings.
let runtimeFiles: Map<string,string>|undefined
export function codeHash(backend='blender') {
  runtimeFiles??=new Map((JSON.parse(readFileSync(join(root,'renderer/three-runtime.json'),'utf8')) as string[])
    .map(name=>'node_modules/three/'+name)
    .map(path=>[path,hash(readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n'))]))
  const sources=[
    'renderer/audio.ts',
    ...backend==='rust'?['renderer/native-options.ts']:[],
    ...(backend==='blender'?readdirSync(join(root,'renderer','blender')).filter(s=>s.endsWith('.py')).map(s=>'renderer/blender/'+s):[]),
    ...['arguments','cli','encode','job','platform','scene','mesh'].map(s=>'renderer/'+s+'.ts'),
    '.node-version','renderer/materials.json','scripts/waveform.ts','renderer/shared-sources.json','renderer/three-runtime.json',
    ...runtimeFiles.keys(),
    ...JSON.parse(readFileSync(join(root,'renderer/shared-sources.json'),'utf8')) as string[],
  ]
  return hash(JSON.stringify(sources.sort().map(file=>[file,runtimeFiles!.get(file)??hash(readFileSync(join(root,file),'utf8').replaceAll('\r\n','\n'))])))
}

export function assets() {
  const records = JSON.parse(readFileSync(join(root,'renderer','materials.json'),'utf8')) as
    {file:string,size:number,sha256:string}[]
  for (const {file,size,sha256} of records) {
    const path=join(materials,file)
    if (!existsSync(path) || statSync(path).size!==size || hash(readFileSync(path))!==sha256)
      throw Error('Missing or damaged texture '+file+'. Run scripts/setup-rg-render.ps1 or set RG_MATERIALS.')
  }
  return {materials,hash:hash(JSON.stringify(records)),count:records.length}
}

// Tool commands always receive argument vectors. A movie supplies no executable, path or option.
export function capture(binary:string, args:string[], maxBuffer=4*1024*1024) {
  try {
    return execFileSync(binary,args,{windowsHide:true,maxBuffer,stdio:['ignore','pipe','pipe']})
  } catch (e) {
    const err = e as Error & {stderr?:Buffer,code?:string}
    if (err.code==='ENOENT') throw Error('Cannot find '+binary+'. Check the setup and PATH.')
    throw Error(binary+' failed. '+(err.stderr?.toString().trim().slice(-800) || message(e)))
  }
}

/** Don't release a job lock until the worker has closed, including on Ctrl+C. */
export async function run(binary:string, args:string[], signal:AbortSignal, line:(s:string)=>void=()=>{},
  onSpawn?:(pid:number)=>void) {
  signal.throwIfAborted()
  return new Promise<void>((ok,fail)=>{
    const child=spawn(binary,args,{stdio:['ignore','pipe','pipe'],windowsHide:true})
    if (child.pid && onSpawn) onSpawn(child.pid)
    const tail:string[]=[]
    let failure:unknown
    const stop=()=>{ child.kill() }
    signal.addEventListener('abort',stop,{once:true})
    for (const stream of [child.stdout,child.stderr]) {
      const reader=createInterface({input:stream,crlfDelay:Infinity})
      reader.on('line',s=>{
        tail.push(s.slice(-600))
        if (tail.length>12) tail.shift()
        if (failure || signal.aborted) return
        try { line(s) }
        catch (e) { failure=e; stop() }
      })
    }
    child.on('error',e=>{ failure=e })
    child.on('close',code=>{
      signal.removeEventListener('abort',stop)
      if (signal.aborted) fail(signal.reason)
      else if (failure) fail(failure)
      else if (code!==0) fail(Error(binary+' exited '+code+'\n'+tail.join('\n')))
      else ok()
    })
  })
}

export function verifyImage(path:string,width:number,height:number) {
  const exr=path.endsWith('.exr')
  const [image] = JSON.parse(capture(ffprobe,['-v','error','-count_frames','-show_entries',
    'stream=codec_name,pix_fmt,width,height,nb_read_frames,color_transfer','-of','json',path]).toString()).streams
  if (image?.width!==width || image.height!==height || +image.nb_read_frames!==1 ||
      (exr ? image.codec_name!=='exr' || image.pix_fmt!=='gbrpf16le' || image.color_transfer!=='linear'
        : image.codec_name!=='png' || image.pix_fmt!=='rgb48be'))
    throw Error('Invalid '+(exr?'linear half-float EXR':'16-bit RGB PNG')+' frame '+path)
}

export function blenderArgs(args:string[]) {
  return ['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',worker,'--',...args]
}

export interface Probe {
  device: string
  name: string
  version: string
  build: string
  blender?: string
  driver?: string
  binaryHash?: string
  lookup?: string
  filter?: string
  primaryDifferences?: number
  api?: string
  gpu?: {uuid:string, compute:string, cudaDriver:number, totalMib:number}
}

export const nativeBinary=resolve(process.env.RG_NATIVE || join(root,'renderer','native','target','release','rg-native.exe'))
export const luts=join(root,'.tools','native','color','luts')

export function colorHash() {
  const files=[
    ['AgX_Base_sRGB.cube','e707a36f3e90ee79bc342332febf91334c02ce3974cac700ece00ca9d4507491'],
    ['luminance_compensation_bt2020.cube','e3f5adcd8c08f77a96be141e8d504d58125cc80216a7a641abc970c85840cfd2'],
  ]
  for (const [file,digest] of files) {
    const path=join(luts,file)
    if (!existsSync(path) || hash(readFileSync(path))!==digest)
      throw Error('Missing or damaged AgX lookup table '+file+'. Run scripts/setup-rg-native.ps1.')
  }
  return hash(JSON.stringify(files))
}

function adapterDriver(uuid?:string) {
  try {
    const rows=capture('nvidia-smi',['--query-gpu=uuid,driver_version','--format=csv,noheader']).toString()
    return rows.trim().split(/\r?\n/).map(x=>x.split(', ')).find(([id])=>
      !uuid || id.toLowerCase().replace(/^gpu-/,'').replaceAll('-','')===uuid)?.[1]
  } catch { return undefined }
}

async function probeNative(signal:AbortSignal, filter:string):Promise<Probe> {
  if (!existsSync(nativeBinary)) throw Error('Rust worker missing. Run scripts/setup-rg-native.ps1 or set RG_NATIVE.')
  const lookup=colorHash()
  const binaryHash=hash(readFileSync(nativeBinary))
  const dir=mkdtempSync(join(tmpdir(),'RG Native '))
  try {
    let choice:Probe|undefined
    await run(nativeBinary,['probe',dir,luts,filter],signal,line=>{
      if (line.startsWith('RG {')) choice=JSON.parse(line.slice(3))
    })
    if (!choice || choice.primaryDifferences!==0 || choice.filter!==filter || choice.device!=='OPTIX' || !choice.gpu?.uuid || !/^[0-9a-f]{64}$/.test(choice.build))
      throw Error('No matching Rust OptiX device or shader confirmed.')
    for (const ext of ['exr','png']) verifyImage(join(dir,'probe.'+ext),160,90)
    return {...choice,binaryHash,lookup,driver:adapterDriver(choice.gpu.uuid)}
  } finally {
    for (const name of ['probe.exr','probe.png']) {
      const file=join(dir,name)
      if (existsSync(file)) unlinkSync(file)
    }
    if (!readdirSync(dir).length) rmdirSync(dir)
  }
}

export function workerCommand(info:Probe, source:string) {
  if (info.binaryHash) {
    if (hash(readFileSync(nativeBinary))!==info.binaryHash || colorHash()!==info.lookup)
      throw Error('Rust worker or display tables changed after probe.')
    return {binary:nativeBinary,argv:['render',source,luts]}
  }
  if (!info.blender) throw Error('Missing Blender worker path.')
  return {binary:info.blender,argv:blenderArgs([source])}
}

async function probe(binary:string, device:string, signal:AbortSignal) {
  const dir=mkdtempSync(join(tmpdir(),'RG Render '))
  try {
    let choice:Probe|undefined
    await run(binary,blenderArgs(['probe',device,dir]),signal,line=>{
      if (line.startsWith('RG {')) choice=JSON.parse(line.slice(3))
    })
    if (!choice || choice.device!==device) throw Error('No matching Cycles device confirmed.')
    if (!/^5\.2\./.test(choice.version)) throw Error('RG Render v1 expects Blender 5.2 LTS. Found '+choice.version)
    for (const ext of ['exr','png']) verifyImage(join(dir,'probe.'+ext),64,36)
    return choice
  } finally {
    for (const name of ['probe.exr','probe.png']) {
      const path=join(dir,name)
      if (existsSync(path)) unlinkSync(path)
    }
    if (!readdirSync(dir).length) rmdirSync(dir)
  }
}

export function gpuMemory() {
  try {
    const csv=capture('nvidia-smi',['--query-gpu=memory.used,memory.total','--format=csv,noheader,nounits'])
    const [used,total]=csv.toString().split(/\r?\n/)[0].split(',').map(Number)
    if (Number.isFinite(used) && total>0) return {used,total}
  } catch { /* Optional, e.g. CPU-only hosts. */ }
}

export async function runtime(args:Command, signal:AbortSignal) {
  const pinned=readFileSync(join(root,'.node-version'),'utf8').trim()
  console.log('Node',process.versions.node,'· project pin',pinned)
  const textures=assets()
  console.log('Verified',textures.count,'scanned material maps ·',textures.hash.slice(0,12))
  const versions=[ffmpeg,ffprobe].map(tool=>capture(tool,['-version']).toString().split(/\r?\n/)[0])
  console.log(versions.map(v=>v.split(' ').slice(0,3).join(' ')).join(' · '))
  if (args.action!=='still') {
    const encoders=capture(ffmpeg,['-hide_banner','-encoders']).toString()
    const codecs=args.action==='doctor' || args.master ? ['libx264','aac','prores_ks','pcm_s16le'] : ['libx264','aac']
    for (const codec of codecs) if (!encoders.includes(' '+codec+' ')) throw Error('FFmpeg needs '+codec+'.')
  }
  if (args.backend==='rust') {
    const info=await probeNative(signal,args.settings.diagnostic==='beauty'?(args.settings.denoiser??'oidn'):'off')
    console.log('RG Native',info.version,'·',info.api,'· motion and first-hit probes passed on',info.name,'· filter',info.filter)
    console.log('Shader',info.build.slice(0,12),'· driver',info.driver??info.gpu?.cudaDriver,'·',info.gpu?.totalMib,'MiB')
    return {info,textures,versions}
  }
  const binary=args.blender || process.env.RG_BLENDER || (existsSync(local)?local:'blender')
  const requested=args.device==='AUTO'?['OPTIX','CUDA','CPU']:[args.device]
  for (const device of requested) {
    try {
      const info=await probe(binary,device,signal)
      if (device!=='CPU') info.driver=adapterDriver()
      const fallback=device!==requested[0]?' (fallback)':''
      console.log('Blender',info.version,info.build,'· real Cycles probe passed on',info.name,device+fallback)
      const gpu=gpuMemory()
      if (gpu) console.log('NVIDIA adapter memory',gpu.used,'of',gpu.total,'MiB in use')
      return {info,textures,versions}
    } catch (e) {
      signal.throwIfAborted()
      if ((e as NodeJS.ErrnoException).code==='ENOENT')
        throw Error('Blender missing. Run scripts/setup-rg-render.ps1 or specify --blender.')
      if (device===requested.at(-1)) throw e
      console.warn(device+' probe failed. '+message(e))
    }
  }
  throw Error('No usable renderer.')
}

export type Runtime = Awaited<ReturnType<typeof runtime>>
