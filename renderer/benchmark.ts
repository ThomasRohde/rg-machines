/** Fair, local comparisons. Each entry starts a new worker in an empty job.
 * All encoding, map validation, GPU probes and setup participate in wall time. */
import { cpus, release, totalmem } from 'node:os'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { MAX_FILM } from '../src/documents/archive.ts'
import { readMovie } from '../src/documents/movie.ts'
import { frameName, help, parse, sequence, type Command } from './arguments.ts'
import { backgroundWorkers } from './telemetry.ts'
import { capture, hash, root } from './platform.ts'
import { estimate, spaceCheck, writeJson } from './job.ts'

type Completion={
  id:string, source:string, verified:number, renderWallSeconds:number, deliverySeconds:number,
  stats?:{completed:number,order:number[],bytes:number},
}
const names=['blender','rust','rust-production']
export function rotation(backends:string[],round:number) {
  const offset=round%backends.length
  return [...backends.slice(offset),...backends.slice(0,offset)]
}

export function distribution(data:number[]) {
  if (!data.length) return null
  if (data.some(n=>!Number.isFinite(n))) throw Error('Invalid benchmark sample.')
  const sorted=data.slice().sort((a,b)=>a-b), n=sorted.length
  const mean=data.reduce((a,b)=>a+b,0)/n
  const variance=data.reduce((a,b)=>a+(b-mean)**2,0)/Math.max(1,n-1)
  return {count:n,mean,min:sorted[0],max:sorted[n-1],sd:Math.sqrt(variance),
    median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,p95:sorted[Math.ceil(n*.95)-1]}
}

function optional(binary:string,argv:string[]) {
  try {return capture(binary,argv).toString().trim()} catch {return null}
}

export function platformInfo() {
  const cpu=cpus()
  return {system:process.platform+' '+release(),cpu:cpu[0]?.model,logicalThreads:cpu.length,ramBytes:totalmem(),
    gpu:optional('nvidia-smi',['--query-gpu=index,name,uuid,driver_version,memory.total,compute_cap,power.limit','--format=csv']),
    node:process.version,rust:optional('rustc',['-vV']),git:optional('git',['-C',root,'rev-parse','HEAD']),
    changed:optional('git',['-C',root,'status','--porcelain','--untracked-files=no'])}
}

export function plan(argv:string[]) {
  const str={type:'string'} as const
  const {values:v,positionals}=parseArgs({args:argv,allowPositionals:true,strict:true,options:{
    backends:str,repeat:str,frames:str,threshold:str,device:str,blender:str,samples:str,shutter:str,experiment:str,denoiser:str,'pixel-filter':str,
    width:str,preset:str,exposure:str,fps:str,out:str,'mp4-only':{type:'boolean'},chronological:{type:'boolean'},'expect-sha256':str,
  }})
  if (positionals.length!==1) throw Error('Benchmark needs one movie.')
  const engines=(v.backends??names.join(',')).split(',').map(s=>s.trim())
  if (!engines.length || engines.some(s=>!names.includes(s)) || new Set(engines).size!==engines.length)
    throw Error('Use distinct --backends from '+names.join(', ')+'.')
  if ((v.experiment||v.denoiser||v['pixel-filter']) && engines.every(s=>s==='blender'))
    throw Error('Native options require a native backend.')
  const count=Number(v.repeat??1)
  if (!Number.isInteger(count) || count<1 || count>10) throw Error('Invalid --repeat. Expected 1–10.')
  const out=resolve(v.out??'output/benchmark/run-'+Date.now())
  const expected=v['expect-sha256']?.toLowerCase()
  if (expected && !/^[0-9a-f]{64}$/.test(expected)) throw Error('Expected a SHA-256 digest.')
  const jobs=[]
  for (let r=0;r<count;r++) for (const engine of rotation(engines,r)) {
    const dir=engine+'-'+String(r+1).padStart(2,'0')
    const raw=['render',positionals[0],'--out',join(out,dir),'--profile',
      '--backend',engine==='blender'?'blender':'rust','--device',v.device??'optix']
    if (engine==='blender' && v.blender) raw.push('--blender',v.blender)
    if (engine==='rust-production') raw.push('--mode','production')
    if (engine!=='blender') for (const key of ['experiment','denoiser','pixel-filter'] as const) {
      if (v[key]!==undefined) raw.push('--'+key,v[key])
    }
    if (v.chronological) raw.push('--chronological')
    if (v['mp4-only']) raw.push('--mp4-only')
    for (const key of ['frames','threshold','samples','shutter','width','preset','exposure','fps'] as const) {
      if (v[key]!==undefined) raw.push('--'+key+'='+v[key])
    }
    const args={...parse(raw)!,exclusive:true}
    jobs.push({engine,round:r+1,dir,args})
  }
  // Compare identical frame orders, including any preset that uses neighbours.
  if (jobs.some(job=>job.args.chronological)) for (const job of jobs) job.args.chronological=true
  return {out,jobs,expected}
}

export function verifyUncontended() {
  if (process.platform!=='win32') return
  const live=capture('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; "+backgroundWorkers()]).toString().trim()
  if (live) throw Error('A separate renderer is active (PID '+live+'). Wait for it before timing.')
}

export async function benchmark(argv:string[],signal:AbortSignal,
  execute:(args:Command,signal:AbortSignal)=>Promise<Completion|void>,
  beforeRun?:(signal:AbortSignal)=>Promise<Record<string,unknown>>) {
  if (argv.includes('--help') || argv.includes('-h')) return console.log(help)
  const {out,jobs,expected}=plan(argv)
  const file=jobs[0].args.file
  const stat=statSync(file)
  if (!stat.isFile() || stat.size<4 || stat.size>MAX_FILM) throw Error('Movie must be at most 160 MiB.')
  const bytes=readFileSync(file), digest=hash(bytes)
  if (expected && expected!==digest) throw Error('Benchmark input SHA-256 mismatch.')
  const movie=await readMovie(bytes)
  const {count,frames}=sequence(jobs[0].args,movie)
  const disk=jobs.reduce((sum,j)=>sum+estimate(j.args,frames.length,count,frames.length===count),0)
  if (existsSync(out) && (!lstatSync(out).isDirectory() || readdirSync(out).length))
    throw Error('Benchmark requires a fresh, empty --out. Cached frames are excluded.')
  verifyUncontended()
  mkdirSync(out,{recursive:true})
  spaceCheck(out,disk)
  const manifest={schema:'rg-benchmark/1',created:new Date().toISOString(),source:digest,argv,
    hardware:platformInfo(),plan:jobs.map(({engine,round,dir,args})=>({engine,round,dir,settings:args.settings})),
    frames,estimatedBytes:disk}
  const runs=[]
  const result=join(out,'results.json')
  writeJson(result,{...manifest,complete:false,runs:[]})
  for (const {engine,round,dir,args} of jobs) {
    signal.throwIfAborted()
    const preflight=await beforeRun?.(signal)
    signal.throwIfAborted()
    verifyUncontended()
    console.log('\nRound',round,engine,'·',dir)
    if (statSync(file).size!==bytes.length || hash(readFileSync(file))!==digest) throw Error('Movie changed between runs.')
    const started=performance.now(), startUtc=new Date().toISOString()
    const completion=await execute(args,signal)
    const deliverySeconds=(performance.now()-started)/1000
    if (!completion || completion.source!==digest || completion.stats?.completed!==frames.length ||
        completion.verified!==frames.length) throw Error('Incomplete or cached benchmark run.')
    const read=(name:string)=>JSON.parse(readFileSync(join(args.out,name),'utf8'))
    const {spec,id}=read('job.json')
    if (id!==completion.id || hash(JSON.stringify(spec))!==id) throw Error('Job identity mismatch.')
    const times=completion.stats.order.map(index=>{
      const frame=read('receipts/'+frameName(index)+'.json')
      if (frame.id!==id || frame.index!==index) throw Error('Unexpected receipt.')
      return {index,seconds:frame.seconds,latencySeconds:frame.latencySeconds,io:frame.io,
        gpu:frame.gpu,motionSeconds:frame.motionSeconds,bytes:frame.png.bytes+frame.exr.bytes}
    })
    const durations=times.map(s=>s.seconds)
    const entry={engine,round,dir,startUtc,spec,summary:completion,deliverySeconds,times,preflight,
      frameTimes:distribution(durations),warm:distribution(durations.slice(1)),
      speedup:null as number|null}
    runs.push(entry)
    // Baseline may arrive last when the order rotates.
    const baseline=runs.find(r=>r.round===round && r.engine==='blender')
    if (baseline) for (const run of runs.filter(r=>r.round===round)) {
      run.speedup=baseline.deliverySeconds/run.deliverySeconds
    }
    writeJson(result,{...manifest,runs,complete:runs.length===jobs.length})
    console.log(engine,'·',deliverySeconds.toFixed(2),'s delivered ·',entry.frameTimes?.mean.toFixed(3),'s/frame')
  }
  console.log('Benchmark results',result)
}
