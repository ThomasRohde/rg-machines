import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { waterHz } from '../src/props/water-layout.ts'
import { MAX_FILM } from '../src/documents/archive.ts'
import { takeAt, occurrences } from '../src/direction/time.ts'
import type { Movie } from '../src/documents/movie.ts'
import { readSource, soundtrack, engineVersion, listen } from './audio.ts'
import { describeNative } from './native-options.ts'
import { experimentHelp, frameName, help, parse, sequence, type Command } from './arguments.ts'
import { encode } from './encode.ts'
import { accept, acquire, clearGeometry, estimate, frameBatch, freeSpace, identity, schedule, spaceCheck, valid, writeJson,
  type Job, type Frame } from './job.ts'
import { workerCommand, gpuMemory, hash, run, runtime, type Runtime } from './platform.ts'
import { sceneContract, stageScene } from './scene.ts'
import { monitor } from './telemetry.ts'
import { benchmark } from './benchmark.ts'

const seconds=(start:number)=>(performance.now()-start)/1000

const clock=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60]
  .map(n=>String(n).padStart(2,'0')).join(':')

/** Optional local client. The CLI's ordinary text output is deliberately separate. */
export interface RenderClient {
  digest?:string
  silent?:boolean
  clip?:boolean
  report:(event:Record<string,unknown>)=>void
}

async function renderFrames(job:Job, movie:Movie, env:Runtime, args:Command, pending:number[], signal:AbortSignal, client?:RenderClient) {
  const compileStart=performance.now()
  const {order,warm}=args.chronological?{order:pending.toSorted((a,b)=>a-b),warm:0}:schedule(pending,movie,args.settings.rate)
  const {take,choices,shots,seed,timing}=movie
  const source=join(job.work,'job.json')
  const neighbours=args.backend==='rust'&&args.settings.at===undefined
  const time=(index:number)=>args.settings.at??index*choices.speed/args.settings.rate
  let completed=0,capacity=Infinity
  function stage(){
    const remaining=order.slice(completed,completed+capacity)
    const plan=(limit:number)=>frameBatch(remaining,choices.speed,args.settings.rate,shots,neighbours,limit)
    let batch=plan(capacity)
    // Deformation, water, circuit lights and other staged meshes live in take
    // time. Evaluate independently for every exposure, including neighbours.
    const times=()=> (batch.exposures??batch.frames).map(i=>timing?takeAt(timing,time(i)):time(i))
    const scene=stageScene(take,job.work,times(),{fit:limit=>{
      capacity=limit
      batch=plan(limit)
      return times()
    }})
    writeFileSync(source,JSON.stringify({...scene,...choices,...args.settings,shots,seed,timing,
      materials:env.textures.materials,device:env.info.device,...batch}))
    return completed+batch.frames.length
  }
  let end=stage()
  writeFileSync(join(job.work,'job.f32'),take.samples)
  const sceneSeconds=seconds(compileStart)
  const {binary,argv}=workerCommand(env.info,source)
  const exclusive=args.exclusive?new AbortController():undefined
  const stop=exclusive?(error:Error)=>exclusive.abort(error):undefined
  const workerSignal=exclusive?AbortSignal.any([signal,exclusive.signal]):signal
  const sampler=args.profile||exclusive?monitor(job.out,env.info.device,env.info.gpu?.uuid,stop):undefined
  const start=Date.now(), log=join(job.out,'render.log')
  let readyEvent:Record<string,unknown>|undefined
  let firstVerifiedSeconds=0, readySeconds=0, verificationSeconds=0
  let telemetry:Awaited<ReturnType<ReturnType<typeof monitor>['stop']>>|undefined
  const batchEnds:number[]=[]
  let batchReady=false,restageSeconds=0
  let bytes=0,total=0,cold=0,peakMiB=0
  const measured=()=>{
    const gpu=gpuMemory()
    if (gpu) peakMiB=Math.max(peakMiB,gpu.used)
  }
  const memory=!sampler && env.info.device!=='CPU' ? setInterval(measured,4000):undefined
  if (warm) console.log('Benchmarking '+warm+' representative production frames first.')
  const writeLine=(line:string)=>{
    const prefix=new Date().toISOString()+(client?' RGDESKTOP '+job.id+' ':' ')
    if (!line.startsWith('RG {')) {
      appendFileSync(log,prefix+line+'\n')
      return
    }
    const event=JSON.parse(line.slice(3))
    if (event.event==='ready') {
      if (batchReady || event.name!==env.info.name || event.device!==env.info.device ||
          (args.backend==='rust' && (event.build!==env.info.build || event.gpu?.uuid!==env.info.gpu?.uuid)))
        throw Error('Device or worker changed after probe.')
      // A stale native binary can otherwise ignore an unfamiliar setting.
      if(timing && event.timingVersion!==2)
        throw Error('This worker cannot render a directed time map. Rebuild RG Render with RG Film v2 support.')
      if(args.settings.fStop!==undefined&&(!Number.isFinite(event.fStop)||
        Math.abs(event.fStop-args.settings.fStop)>1e-5))
        throw Error('Worker did not apply the requested lens aperture. Use a matching build.')
      batchReady=true
      if(!readyEvent){
        readyEvent=event
        readySeconds=(Date.now()-start)/1000
        client?.report({event:'stage',stage:'rendering'})
      }
      console.log(end===order.length&&!batchEnds.length?'Scene built once':'Scene batch '+(batchEnds.length+1),
        '·',event.objects,'objects ·',event.name,event.device)
      appendFileSync(log,prefix+line+'\n')
      return
    }
    const frame=event as Frame
    const expected=args.settings.at??frame.index*movie.choices.speed/args.settings.rate
    if (!batchReady || completed>=end || frame.event!=='frame' || order[completed]!==frame.index ||
        frame.time!==expected || frame.cut!==shots.findLast(s=>expected>=s.t)?.t ||
        !Number.isFinite(frame.seconds) || frame.seconds<0) throw Error('Unexpected worker response.')
    const verifyStart=performance.now()
    const size=accept(job,frame,args.settings)
    verificationSeconds+=seconds(verifyStart)
    if (!completed) firstVerifiedSeconds=(Date.now()-start)/1000
    total+=frame.seconds
    if (!completed) cold=total
    completed++
    bytes+=size
    const elapsed=(Date.now()-start)/1000
    const mean=completed>1?(total-cold)/(completed-1):total
    const eta=(mean+Math.min(1,Math.max(0,(elapsed-total)/completed)))*(order.length-completed)
    const progress='['+completed+'/'+order.length+'] '+frameName(frame.index)+' · '+frame.time.toFixed(5)+
      ' s · '+frame.seconds.toFixed(2)+' s/frame · '+(size/1048576).toFixed(1)+' MiB · ETA '+clock(eta)
    client?.report({event:'frame',index:frame.index,seconds:frame.seconds,completed,eta})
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
    for(;;){
      await run(binary,argv,workerSignal,writeLine,sampler?.worker)
      workerSignal.throwIfAborted()
      if(completed!==end)throw Error('Worker stopped before all requested frames were verified.')
      batchEnds.push(completed)
      if(completed===order.length)break
      const next=performance.now()
      clearGeometry(job)
      end=stage()
      restageSeconds+=seconds(next)
      batchReady=false
    }
  } finally {
    if (memory) clearInterval(memory)
    if (sampler) telemetry=await sampler.stop()
  }
  workerSignal.throwIfAborted()
  return {completed,bytes,batchEnds,restageSeconds,renderSeconds:total,elapsedSeconds:(Date.now()-start)/1000,
    peakAdapterMiB:telemetry?.adapterMiB?.peak??(peakMiB||null),telemetry,
    order,sceneSeconds,readySeconds,readyEvent,firstVerifiedSeconds,verificationSeconds}
}

export function recordingInfo({machine,keys,hits,water,circuit,hz}:Movie['take']) {
  const events={impact:0,signal:0,chime:0,bell:0,roll:0}
  for(const hit of hits)events[hit.type]++
  return {parts:machine.parts.length,tracks:keys.length,...events,
    ...water?{water:{nodes:water.levels.length,hz:waterHz}}:{},
    ...circuit?{circuit:{nodes:circuit.length,hz}}:{}}
}

function describe(movie:Movie) {
  const {choices,take,shots,warnings}=movie
  console.log(take.machine.name,'·',take.machine.space,'·',take.duration,'take seconds ·',
    movie.timing ? movie.timing.duration.toFixed(5)+' film seconds · '+movie.timing.sound+' sound' : choices.speed+'×')
  const info=recordingInfo(take)
  const count=(n:number,singular:string,plural=singular+'s')=>n+' '+(n===1?singular:plural)
  console.log([count(info.parts,'part'),count(info.tracks,'moving body','moving bodies'),
    count(info.signal,'mechanism signal'),count(info.impact,'impact'),count(info.roll,'roll'),
    count(info.bell,'bell strike'),count(info.chime,'chime strike')].join(' · '))
  console.log([take.hz+' Hz solver',movie.previewHz+' Hz preview',info.tracks?take.fps+' Hz motion':'',
    info.water?info.water.hz+' Hz water':'',info.circuit?'circuit events on '+info.circuit.hz+' Hz ticks':'',
  ].filter(Boolean).join(' · '))
  console.log(choices.camera,'·',count(shots.length,'shot'),'·',choices.scenery?'with scenery':'no scenery',
    '·',movie.mix?'48 kHz stereo PCM':'muted')
  for (const warning of warnings) console.warn('Warning:',warning)
}

export async function execute(args:Command,signal:AbortSignal,client?:RenderClient) {
  const started=performance.now()
  if (args.action==='doctor') {
    const {info}=await runtime(args,signal)
    client?.report({event:'device',name:info.name,driver:info.driver,uuid:info.gpu?.uuid,memory:info.gpu?.totalMib})
    console.log('Output volume', (freeSpace(process.cwd())/1024**3).toFixed(1),'GiB free')
    return
  }
  const stat=statSync(args.file)
  if (!stat.isFile() || stat.size<4 || stat.size>MAX_FILM) throw Error('Choose a recording or film of at most 160 MiB.')
  const input=readFileSync(args.file)
  const {movie,audioOnly}=await readSource(input,args.action==='audio'||(args.action==='inspect'&&(!!client||!!args.audioOnly)))
  const digest=hash(input)
  if (client?.digest && client.digest!==digest) throw Error('This film changed on disk. Reopen it and start a new job.')
  if(args.action==='audio'){
    const track=args.track==='studio'?'studio':'original'
    if(args.compare&&!movie.mix)throw Error('Comparison requires an embedded Original. Use --soundtrack studio --listen instead.')
    if((args.listen||args.compare)&&args.listenAt>=(movie.timing?.duration??movie.take.duration)/movie.choices.speed)
      throw Error('Preview starts outside the soundtrack.')
    const report=client?.report??(e=>{
      if(e.event==='synthesis'&&process.stdout.isTTY)console.log('Studio Audio · '+Math.round(Number(e.progress)*100)+'%')
    })
    const options={report,status:args.status,regenerate:args.regenerate}
    const first=await soundtrack(movie,track,args.acoustics,signal,{...options,out:args.audioOut})
    if(args.listen||args.compare){
      const other=args.compare?await soundtrack(movie,track==='studio'?'original':'studio',args.acoustics,signal,options):undefined
      await listen(first,other,args.listenAt,signal)
    }
    return
  }
  describe(movie)
  if (args.action==='inspect') {
    const {take,choices,shots,warnings}=movie
    if (audioOnly) client?.report({event:'audioonly'})
    client?.report({event:'film',film:{digest,name:take.machine.name,duration:movie.timing?.duration??take.duration,speed:choices.speed,
      timing:movie.timing?{take:take.duration,sound:movie.timing.sound}:undefined,
      motion:take.fps,recording:recordingInfo(take),scenery:choices.scenery,audio:!!movie.mix,camera:choices.camera,space:take.machine.space,
      shots:shots.map(s=>({label:s.label,start:s.t,end:s.end})),warnings}})
    for (const shot of shots) {
      const angles=shot.frames.map(key=>Math.round((key.fov??shot.fov)*100)/100)
      const low=Math.min(...angles),high=Math.max(...angles)
      const lens=low===high?low+'°':low.toFixed(2)+'–'+high.toFixed(2)+'°'
      console.log(shot.t.toFixed(5),'to',shot.end.toFixed(5),shot.label,'·',lens,'·',angles.length,angles.length===1?'key':'keys')
    }
    const strikes=movie.take.hits.filter(h=>h.type==='bell').map(h=>h.t.toFixed(6))
    console.log('Bell strikes in take seconds',strikes.join(', ') || 'none')
    if(movie.timing) {
      const timing=movie.timing
      const times=take.hits.filter(h=>h.type==='bell').flatMap(h=>occurrences(timing,h.t))
      console.log('Bell strikes in film seconds',times.sort((a,b)=>a-b).map(t=>t.toFixed(6)).join(', ')||'none')
    }
    console.log('SHA-256',digest)
    return
  }
  const {count,frames}=sequence(args,movie)
  const clipRequest=client?.clip||args.clip
  if (clipRequest && (args.action!=='render' || frames[frames.length-1]-frames[0]+1!==frames.length))
    throw Error('Choose a single continuous film range.')
  const {width,height,rate}=args.settings
  console.log(width+'×'+height,rate+' fps ·',count,'total ·',frames.length,'requested ·',args.out)
  if (args.backend==='rust') {
    const {mode,experiment,samples}=args.settings
    console.log(describeNative(mode!,experiment!,samples))
  }
  const strip=client && args.action==='preview' && args.range!==undefined
  const track=client?.silent||args.action==='still'||strip?'silent':args.track??(movie.mix?'original':'silent')
  if(track==='original'&&!movie.mix)throw Error('Original is unavailable. Select Studio or Silent.')
  const studio=track==='studio'?await soundtrack(movie,'studio',args.acoustics,signal,{report:client?.report}):undefined
  if(track==='studio' && !studio?.wav)throw Error('Studio soundtrack generation did not finish.')
  const delivery={...movie,mix:track==='silent'?undefined:studio?studio.wav:movie.mix}
  const audio={track,...studio?{engine:engineVersion,settings:args.acoustics,key:studio.receipt.key,sha256:studio.receipt.sha256}:{}}
  const validationSeconds=seconds(started)
  const probing=performance.now()
  const env=await runtime(args,signal)
  client?.report({event:'device',name:env.info.name,driver:env.info.driver,uuid:env.info.gpu?.uuid,memory:env.info.gpu?.totalMib})
  const probeSeconds=seconds(probing)
  const info=identity(digest,args,env,sceneContract(movie.take.machine))
  const job=acquire(args.out,args.resume,info)
  try {
    const start=Date.now()
    const ready=new Set<number>()
    for (let i=0;i<count;i++) if (valid(job,i)) ready.add(i)
    const pending=frames.filter(index=>!ready.has(index))
    const complete=ready.size+pending.length===count
    console.log(ready.size,'frames verified from cache ·',pending.length,'to render')
    client?.report({event:'prepared',id:job.id,ready:frames.length-pending.length,total:frames.length})
    const clip=clipRequest && frames.length!==count
    spaceCheck(job.out,estimate(args,pending.length,clip?frames.length:count,complete||!!clip))
    const setupSeconds=seconds(started)
    const stats=pending.length ? await renderFrames(job,movie,env,args,pending,signal,client):undefined
    signal.throwIfAborted()
    const renderWallSeconds=seconds(started)
    const encoding=performance.now()
    // A very short desktop filmstrip can cover every frame. It has no movie deliverable.
    const filmstrip=strip
    const films=(complete || clip) && args.action!=='still' && !filmstrip
      ? await encode(job,delivery,args,clip?frames.length:count,signal,{
          first:clip?frames[0]:0,clip:!!clip,silent:client?.silent,exclusive:!!client,
          stage:(stage,file)=>client?.report({event:'stage',stage,file}),
        }) : []
    const encodingSeconds=seconds(encoding)
    const result={id:job.id,audio,...clip?{clip:{first:frames[0],count:frames.length}}:{},backend:args.backend,source:digest,settings:args.settings,device:env.info.name,tools:env.versions,
      validationSeconds,probeSeconds,setupSeconds,renderWallSeconds,encodingSeconds,deliverySeconds:seconds(started),
      firstFrameSeconds:stats?setupSeconds+stats.sceneSeconds+stats.firstVerifiedSeconds:null,
      total:count,verified:ready.size+pending.length,complete,stats,films,elapsedSeconds:(Date.now()-start)/1000}
    writeJson(join(job.out,'summary.json'),result)
    if (filmstrip) console.log('Verified filmstrip',frames.length,'frames')
    else if (clip) console.log('Verified clip',frames[0],frames.at(-1))
    else if (!complete) console.log('Partial render.',count-result.verified,'frames remaining. Resume without --frames to finish.')
    else if (args.action==='still') console.log('Still:',join(job.out,'frames','000000.png'))
    else console.log('Verified',count,'frames ·',films.map(f=>join(job.out,f.file)).join(' · '))
    return result
  } finally { job.close() }
}

async function main(signal:AbortSignal) {
  const argv=process.argv.slice(2)
  if (argv.length===2 && argv[0]==='help' && argv[1]==='experiments') return console.log(experimentHelp())
  if (argv[0]==='benchmark') return benchmark(argv.slice(1),signal,execute)
  const args=parse(argv)
  if (!args) return console.log(help)
  await execute(args,signal)
}

if (import.meta.main) {
  const controller=new AbortController()
  const cancel=()=>controller.abort(Error('Cancelled. Use --resume with the same input and settings.'))
  process.on('SIGINT',cancel)
  process.on('SIGTERM',cancel)
  main(controller.signal).catch(e=>{
    console.error('RG Render:',e instanceof Error ? e.message : String(e))
    process.exitCode=controller.signal.aborted?130:1
  })
}
