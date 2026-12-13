import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MAX_FILM } from '../src/documents/archive.ts'
import { readMovie, type Movie } from '../src/documents/movie.ts'
import { frameName, help, parse, sequence, type Command } from './arguments.ts'
import { encode } from './encode.ts'
import { accept, acquire, estimate, freeSpace, identity, schedule, spaceCheck, valid, writeJson,
  type Job, type Frame } from './job.ts'
import { blenderArgs, gpuMemory, hash, run, runtime, type Runtime } from './platform.ts'
import { compileScene } from './scene.ts'

const clock=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60]
  .map(n=>String(n).padStart(2,'0')).join(':')

async function renderFrames(job:Job, movie:Movie, env:Runtime, args:Command, pending:number[], signal:AbortSignal) {
  const {order,warm}=schedule(pending,movie,args.settings.rate)
  const {take,choices,shots,seed}=movie
  const scene=compileScene(take)
  const source=join(job.work,'job.json')
  writeFileSync(source,JSON.stringify({...scene,...choices,...args.settings,shots,seed,
    materials:env.textures.materials,device:env.info.device,frames:order}))
  writeFileSync(join(job.work,'job.f32'),take.samples)
  const start=Date.now(), log=join(job.out,'render.log')
  let completed=0,bytes=0,total=0,cold=0,peakMiB=0
  const measured=()=>{
    const gpu=gpuMemory()
    if (gpu) peakMiB=Math.max(peakMiB,gpu.used)
  }
  const memory=env.info.device!=='CPU' ? setInterval(measured,4000):undefined
  if (warm) console.log('Benchmarking '+warm+' representative production frames first.')
  const writeLine=(line:string)=>{
    const prefix=new Date().toISOString()+' '
    if (!line.startsWith('RG ')) {
      appendFileSync(log,prefix+line+'\n')
      return
    }
    const event=JSON.parse(line.slice(3))
    if (event.event==='ready') {
      if (event.name!==env.info.name || event.device!==env.info.device) throw Error('Device changed after probe.')
      console.log('Scene built once ·',event.objects,'objects ·',event.name,event.device)
      appendFileSync(log,prefix+line+'\n')
      return
    }
    const frame=event as Frame
    if (frame.event!=='frame' || order[completed]!==frame.index) throw Error('Unexpected worker response.')
    const size=accept(job,frame,args.settings)
    total+=frame.seconds
    if (!completed) cold=total
    completed++
    bytes+=size
    const elapsed=(Date.now()-start)/1000
    const mean=completed>1?(total-cold)/(completed-1):total
    const eta=(mean+Math.min(1,Math.max(0,(elapsed-total)/completed)))*(order.length-completed)
    const progress='['+completed+'/'+order.length+'] '+frameName(frame.index)+' · '+frame.time.toFixed(5)+
      ' s · '+frame.seconds.toFixed(2)+' s/frame · '+(size/1048576).toFixed(1)+' MiB · ETA '+clock(eta)
    console.log(progress)
    appendFileSync(log,prefix+progress+'\n')
    if (completed===warm) {
      const result={frames:order.slice(0,warm),coldSeconds:cold,warmMeanSeconds:mean,
        meanBytes:Math.round(bytes/completed),peakAdapterMiB:peakMiB||null,estimatedSeconds:Math.ceil(eta)}
      writeJson(join(job.out,'benchmark.json'),result)
      console.log('Warm benchmark',mean.toFixed(2),'s/frame · estimated time remaining',clock(eta),
        peakMiB?'· sampled adapter use up to '+peakMiB+' MiB':'')
      if (memory) clearInterval(memory)
    }
    if (freeSpace(job.out)<256*1024**2) throw Error('Running low on disk. Free space and use --resume.')
  }
  try {
    await run(env.info.blender,blenderArgs([source]),signal,writeLine)
  } finally { if (memory) clearInterval(memory) }
  if (completed!==order.length) throw Error('Worker stopped before all requested frames were verified.')
  return {completed,bytes,renderSeconds:total,elapsedSeconds:(Date.now()-start)/1000,
    peakAdapterMiB:peakMiB||null}
}

function describe(movie:Movie) {
  const {choices,take,shots,warnings}=movie
  console.log(take.machine.name,'·',take.machine.space,'·',take.duration,'take seconds ·',choices.speed+'×')
  console.log(take.keys.length,'moving bodies ·',take.hits.length,'contacts ·',take.hz,'Hz solver ·',
    movie.previewHz,'Hz preview ·',take.fps,'Hz motion')
  console.log(choices.camera,'·',shots.length,'shots ·',choices.scenery?'with scenery':'no scenery',
    '·',movie.mix?'48 kHz stereo PCM':'muted')
  for (const warning of warnings) console.warn('Warning:',warning)
}

async function main(signal:AbortSignal) {
  const args=parse(process.argv.slice(2))
  if (!args) return console.log(help)
  if (args.action==='doctor') {
    await runtime(args,signal)
    console.log('Output volume', (freeSpace(process.cwd())/1024**3).toFixed(1),'GiB free')
    return
  }
  const stat=statSync(args.file)
  if (!stat.isFile() || stat.size<4 || stat.size>MAX_FILM) throw Error('Choose a recording or film of at most 160 MiB.')
  const input=readFileSync(args.file)
  const movie=await readMovie(input)
  const digest=hash(input)
  describe(movie)
  if (args.action==='inspect') {
    for (const shot of movie.shots)
      console.log(shot.t.toFixed(5),'to',shot.end.toFixed(5),shot.label,'·',shot.fov+'° ·',shot.frames.length,'keys')
    const strikes=movie.take.hits.filter(h=>h.type==='bell').map(h=>h.t.toFixed(6))
    console.log('Bell strikes in take seconds',strikes.join(', ') || 'none')
    console.log('SHA-256',digest)
    return
  }
  const {count,frames}=sequence(args,movie)
  const {width,height,rate}=args.settings
  console.log(width+'×'+height,rate+' fps ·',count,'total ·',frames.length,'requested ·',args.out)
  const env=await runtime(args,signal)
  const info=identity(digest,args,env)
  const job=acquire(args.out,args.resume,info)
  try {
    const start=Date.now()
    const ready=new Set<number>()
    for (let i=0;i<count;i++) if (valid(job,i)) ready.add(i)
    const pending=frames.filter(index=>!ready.has(index))
    const complete=ready.size+pending.length===count
    console.log(ready.size,'frames verified from cache ·',pending.length,'to render')
    spaceCheck(job.out,estimate(args,pending.length,count,complete))
    const stats=pending.length ? await renderFrames(job,movie,env,args,pending,signal):undefined
    signal.throwIfAborted()
    const films=complete && args.action!=='still' ? await encode(job,movie,args,count,signal) : []
    const result={id:job.id,source:digest,settings:args.settings,device:env.info.name,tools:env.versions,
      total:count,verified:ready.size+pending.length,complete,stats,films,elapsedSeconds:(Date.now()-start)/1000}
    writeJson(join(job.out,'summary.json'),result)
    if (!complete) console.log('Partial render.',count-result.verified,'frames remaining. Resume without --frames to finish.')
    else if (args.action==='still') console.log('Still:',join(job.out,'frames','000000.png'))
    else console.log('Verified',count,'frames ·',films.map(f=>join(job.out,f.file)).join(' · '))
  } finally { job.close() }
}

const controller=new AbortController()
const cancel=()=>controller.abort(Error('Cancelled. Use --resume with the same input and settings.'))
process.on('SIGINT',cancel)
process.on('SIGTERM',cancel)
main(controller.signal).catch(e=>{
  console.error('RG Render:',e instanceof Error ? e.message : String(e))
  process.exitCode=controller.signal.aborted?130:1
})
