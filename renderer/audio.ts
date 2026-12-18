/** One local path for standalone audition, export and movie deliveries.
 * The file reader owns validation. The Rust worker receives only data. */
import { constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import type { Movie } from '../src/documents/movie.ts'
import { readMovie } from '../src/documents/movie.ts'
import { openFile } from '../src/documents/format.ts'
import { filmPlan, viewAt, type Choices } from '../src/cinema/filmPlan.ts'
import { barFrequency } from '../src/physics/chime.ts'
import { mechanisms } from '../src/catalog/mechanisms.ts'
import { bodies } from '../src/physics/layout.ts'
import { outlet, port, wet } from '../src/props/water-layout.ts'
import { localPoint } from '../src/props/rig.ts'
import type { Bytes } from '../src/documents/archive.ts'
import { hash, root, run } from './platform.ts'

export const engineVersion='studio-1.0.1'
export interface AcousticSettings {
  environment:'auto'|'table'|'room'
  room:number
  ambience:number
}
export type Track='original'|'studio'|'silent'
export const acousticDefaults:AcousticSettings={environment:'auto',room:65,ambience:12}
type Report=(data:Record<string,unknown>)=>void
type Level={lufs:number,peak:number}
interface Receipt extends Level {
  key:string
  track:Exclude<Track,'silent'>
  cached:boolean
  path:string|null
  sha256?:string
}
export function audioRoot(){
  return resolve(process.env.RG_STUDIO_CACHE||join(process.env.LOCALAPPDATA||join(homedir(),'.cache'),'RG Render','Studio Audio','v1'))
}
export const studioWorker=join(root,'renderer','studio','target','release','rg-studio'+(process.platform==='win32'?'.exe':''))

/** For an audio request a checked raw take can be heard even when a visual
 * adapter is unavailable. Never relax the .rgfilm reader or render guard. */
export async function readSource(input:Bytes,allowAudioOnly:boolean):Promise<{movie:Movie,audioOnly:boolean}>{
  try{return {movie:await readMovie(input),audioOnly:false}}
  catch(e){
    if(!allowAudioOnly || Buffer.from(input.subarray(0,4)).toString()!=='RGT1') throw e
    const take=await openFile(new Blob([input]))
    if (!('samples' in take)) throw e
    const choices:Choices={camera:'Director',speed:1,scenery:true,muted:true}
    const {shots}=filmPlan(take,choices)
    return {audioOnly:true,movie:{take,choices,shots,previewHz:take.fps,seed:41,
      warnings:['Audio only. '+(e instanceof Error?e.message:'This recording has no visual adapter.')]}}
  }
}

// The preview Director and recorded camera edit stay authoritative. Camera
// sampling follows the resolved edit. The worker keeps the source poses and
// excitation times in take seconds, remapping them before spatialisation.
export function scoreFor(movie:Movie,settings:AcousticSettings){
  const {take,choices,shots,seed}=movie
  const {machine,keys,hits,hz,fps,duration}=take
  const registry=new Map(machine.parts.map(p=>[p.id,p]))
  const parts=machine.parts.map(p=>{
    const mech=mechanisms[p.kind]
    const drain=wet(p)?outlet(machine.parts,p):undefined
    const pitch=p.kind==='chime'?barFrequency(p):p.kind==='bell'?1141*Math.max(.48,Math.min(1.65,(.126/p.length)**.84)):undefined
    const ends=p.ends?.map(e=>e&&({...e,fixed:e.body==='base'?localPoint(registry.get(e.part)!,e.local):undefined}))
    const beds=['ramp','book','support'].includes(p.kind)?bodies(p).filter(b=>b.motion==='fixed').flatMap(b=>b.shapes)
      .filter(s=>['pages','bed','support'].includes(s.tag??''))
      .map(s=>({local:s.pos,half:s.size.map(v=>v*.5),rotation:s.rot??[0,0,0,1]})):undefined
    const {name:_name,group:_group,...data}=p
    return {...data,ends,beds,rolls:!!mech.rolls,motion:mech.motion,pitch,
      outlet:drain?{to:drain.to?.id,fall:drain.fall,pos:localPoint(p,port(p))}:undefined}
  })
  const edit=movie.timing?.duration??duration
  const camera=Array.from({length:Math.ceil(edit*30)+1},(_,i)=>viewAt(shots,Math.min(edit,i/30)))
  return {parts,space:machine.space,keys,hits,hz,fps,duration,seed,speed:choices.speed,timing:movie.timing,
    water:take.water?.levels??[],circuit:take.circuit??[],camera,
    environment:settings.environment==='auto'?machine.space:settings.environment,
    room:settings.room/100,ambience:settings.ambience/100}
}

export function assertWave(wav:Bytes,samples:number,depth:16|24){
  const b=Buffer.from(wav.buffer,wav.byteOffset,wav.byteLength)
  const stride=depth/4
  if(b.length!==44+samples*stride||b.toString('ascii',0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||
    b.toString('ascii',8,16)!=='WAVEfmt '||b.readUInt32LE(16)!==16||b.readUInt16LE(20)!==1||
    b.readUInt16LE(22)!==2||b.readUInt32LE(24)!==48000||b.readUInt32LE(28)!==48000*stride||
    b.readUInt16LE(32)!==stride||b.readUInt16LE(34)!==depth||b.toString('ascii',36,40)!=='data'||
    b.readUInt32LE(40)!==b.length-44) throw Error('Expected complete 48 kHz stereo PCM'+depth+' for this recording.')
}

// Match the Studio meter for preview gain only. Original PCM stays untouched.
function originalLevel(wav:Bytes):Level{
  const pcm=Buffer.from(wav.buffer,wav.byteOffset+44,wav.byteLength-44)
  const state=new Float64Array(8)
  const blocks:number[]=[]
  let peak=0,sum=0,n=0
  for(let offset=0;offset<pcm.length;offset+=4){
    for(let i=0;i<2;i++){
      const x=pcm.readInt16LE(offset+i*2)/32768
      peak=Math.max(peak,Math.abs(x))
      const y=x*1.53512485958697+state[i]
      state[i]=state[i+2]-2.69169618940638*x+1.69065929318241*y
      state[i+2]=1.19839281085285*x-.73248077421585*y
      const z=y+state[i+4]
      state[i+4]=state[i+6]-2*y+1.99004745483398*z
      state[i+6]=y-.99007225036621*z
      sum+=z*z
    }
    if(++n===4800){blocks.push(sum/n);sum=n=0}
  }
  if(n && blocks.length<4)blocks.push(sum/n)
  const energies:number[]=[]
  const width=Math.min(4,blocks.length)
  for(let i=0;i<=blocks.length-width;i++)energies.push(blocks.slice(i,i+width).reduce((a,b)=>a+b,0)/width)
  const mean=(limit:number)=>{
    const selected=energies.filter(x=>x>limit)
    return selected.reduce((a,b)=>a+b,0)/Math.max(1,selected.length)
  }
  const floor=10**((-70+.691)*.1)
  const power=mean(Math.max(floor,.1*mean(floor)))
  return {lufs:power?-.691+10*Math.log10(power):-120,peak}
}

export function cacheEntry(movie:Movie,track:Receipt['track'],settings:AcousticSettings){
  const samples=Math.ceil(48000*(movie.timing?.duration??movie.take.duration)/movie.choices.speed)
  let score=''
  let key:string
  if(track==='original'){
    if(!movie.mix) throw Error('Original is unavailable. Choose Studio to synthesize this recording, or Silent.')
    key=hash('original-1:'+hash(movie.mix))
  }else{
    if(!existsSync(studioWorker))throw Error('Studio Audio worker is missing. Restore the package or build renderer/studio in release mode.')
    score=JSON.stringify(scoreFor(movie,settings))
    const poses=movie.take.samples
    key=hash(JSON.stringify([engineVersion,hash(readFileSync(studioWorker)),hash(score),
      movie.choices.camera,hash(JSON.stringify(movie.shots.map(({t,end,fov,frames})=>[t,end,fov,frames]))),
      hash(new Uint8Array(poses.buffer,poses.byteOffset,poses.byteLength))]))
  }
  const folder=audioRoot()
  const path=join(folder,key+'.wav'), sidecar=join(folder,key+'.json')
  return {folder,path,sidecar,key,score,samples,track}
}
type Entry=ReturnType<typeof cacheEntry>
function validLevel(info:Level){
  return Number.isFinite(info.lufs)&&info.lufs>=-120&&info.lufs<20&&Number.isFinite(info.peak)&&info.peak>=0&&info.peak<=1.01
}
export function cached(entry:Entry){
  const {track,path,key,sidecar,samples}=entry
  try{
    const meta=lstatSync(sidecar),file=lstatSync(path)
    if(!meta.isFile()||meta.size>4096||!file.isFile()||file.size!==44+samples*(track==='studio'?6:4))return
    const info=JSON.parse(readFileSync(sidecar,'utf8'))
    if(info.key!==key||info.track!==track||!validLevel(info))return
    const wav=readFileSync(path)
    if(hash(wav)!==info.sha256)return
    assertWave(wav,samples,track==='studio'?24:16)
    return {wav,level:{lufs:+info.lufs,peak:+info.peak},sha256:info.sha256 as string}
  } catch{return}
}

function clean(dir:string){
  // The folder was privately created for this invocation. Never follow
  // names or paths from media or cache metadata.
  for(const name of ['score.json','poses.f32','track.wav','receipt.json']){
    try{unlinkSync(join(dir,name))}catch{/* Already moved or interrupted. */}
  }
  try{rmdirSync(dir)}catch{/* Unknown files are left untouched. */}
}
function recover(folder:string){
  for(const d of readdirSync(folder,{withFileTypes:true})){
    if(!d.isDirectory()||!/^pending-[A-Za-z0-9]{6}$/.test(d.name))continue
    try{
      const path=join(folder,d.name)
      if(Date.now()-lstatSync(path).mtimeMs>24*3600000)clean(path)
    }catch{/* Another client may already have completed it. */}
  }
}
async function generate(movie:Movie,entry:Entry,signal:AbortSignal,report?:Report){
  const {folder,key,score,track,samples,path,sidecar}=entry
  mkdirSync(folder,{recursive:true})
  recover(folder)
  const work=mkdtempSync(join(folder,'pending-'))
  const temp=join(work,'track.wav')
  try{
    let level:Level|undefined
    if(track==='studio'){
      writeFileSync(join(work,'score.json'),score,{flag:'wx'})
      writeFileSync(join(work,'poses.f32'),movie.take.samples,{flag:'wx'})
      let timed=!movie.timing
      await run(studioWorker,[work],signal,line=>{
        if(line==='TIMING 2') timed=true
        const [type,x,y,,count]=line.split(' ')
        if(type==='PROGRESS'&&+x>=0&&+x<=1) report?.({event:'synthesis',progress:+x})
        if(type==='MASTER' && +count===samples)level={lufs:+x,peak:+y}
      })
      if(!timed)throw Error('This film needs a Studio Audio worker with RG Film v2 support. Rebuild the worker.')
    }else{
      level=originalLevel(movie.mix!)
      writeFileSync(temp,movie.mix!,{flag:'wx'})
    }
    signal.throwIfAborted()
    if(!level||!validLevel(level))throw Error('Studio Audio returned an invalid measurement or duration.')
    const wav=readFileSync(temp)
    assertWave(wav,samples,track==='studio'?24:16)
    const sha256=hash(wav)
    const metadata=join(work,'receipt.json')
    writeFileSync(metadata,JSON.stringify({track,key,sha256,...level}),{flag:'wx'})
    // A reader needs BOTH the WAV and its matching checksum. A torn or
    // cancelled publication is a cache miss, never an alternate soundtrack.
    renameSync(temp,path)
    renameSync(metadata,sidecar)
    return {level,wav,sha256}
  }finally{clean(work)}
}

export async function soundtrack(movie:Movie,track:Receipt['track'],settings:AcousticSettings,
  signal:AbortSignal,options:{report?:Report,status?:boolean,regenerate?:boolean,out?:string}={}){
  signal.throwIfAborted()
  const {out,report,status,regenerate}=options
  if(out && existsSync(out))throw Error('Choose a new WAV filename. This file already exists.')
  const entry=cacheEntry(movie,track,settings)
  const {key,path}=entry
  const existing=regenerate?undefined:cached(entry)
  const result=existing??(status?undefined:await generate(movie,entry,signal,report))
  signal.throwIfAborted()
  const receipt:Receipt={track,key,path:result?path:null,cached:!!result,
    lufs:result?.level.lufs??-120,peak:result?.level.peak??0,sha256:result?.sha256}
  if(out&&result){
    const dir=mkdtempSync(join(dirname(out),'.rg-wav-'))
    const ready=join(dir,'track.wav')
    try{
      // Keep exported files independent of the cache and never replace a
      // file even if another application created it while we generated.
      writeFileSync(ready,result.wav,{flag:'wx'})
      signal.throwIfAborted()
      try{linkSync(ready,out)}
      catch(e){
        if(!['ENOTSUP','ENOSYS','EPERM','EINVAL','EXDEV'].includes((e as NodeJS.ErrnoException).code??''))throw e
        copyFileSync(ready,out,constants.COPYFILE_EXCL)
      }
    }finally{clean(dir)}
  }
  report?.({event:'soundtrack',...receipt})
  console.log(track,existing?'· cached':result?'· ready':'· not generated',out??receipt.path??'',
    result?receipt.lufs.toFixed(1)+' LUFS · '+entry.samples+' sample frames':'')
  return {receipt,wav:result?.wav}
}

type Ready=Awaited<ReturnType<typeof soundtrack>>

/** One shared sample cursor, with attenuation only. This branch is confined
 * to listening. A seek or selection change gets a 10 ms linear crossfade. */
export function monitorMix(first:Ready,second:Ready|undefined,start:number) {
  function source({receipt,wav}:Ready){
    if(!wav)throw Error('Generate the soundtrack before listening.')
    const bytes=receipt.track==='original'?2:3
    const frames=(wav.length-44)/(2*bytes)
    const pcm=Buffer.from(wav.buffer,wav.byteOffset+44,wav.byteLength-44)
    const sample=bytes===2?(i:number)=>pcm.readInt16LE(2*i)
      :(i:number)=>Math.min(32767,(pcm.readIntLE(3*i,3)+128)>>8)
    return {frames,sample,...receipt,gain:1}
  }
  const sources=[source(first),...(second?[source(second)]:[])]
  const {frames}=sources[0]
  if(!Number.isSafeInteger(start)||start<0||start>=frames)throw Error('Preview starts outside the soundtrack.')
  if(sources.some(s=>s.frames!==frames))throw Error('The tracks have different durations.')
  const target=Math.min(...sources.map(s=>s.lufs))
  const matched=!!second && target>-100 && sources.every(s=>s.peak>0)
  if(matched){
    for(const s of sources)s.gain=10**((target-s.lufs)/20)
    const safe=Math.min(1,.98/Math.max(...sources.map(s=>s.gain*s.peak)))
    for(const s of sources)s.gain*=safe
  }
  let cursor=start
  const gains=sources.map((s,i)=>i===0&&start===0?s.gain:0)
  return {matched,frames,block(n:number,track:Receipt['track']){
    if(!Number.isInteger(n)||n<1||n>480||cursor+n>frames)throw Error('Invalid monitor interval.')
    if(!sources.some(s=>s.track===track))throw Error('Preview track unavailable.')
    const out=Buffer.alloc(n*4)
    const next=sources.map(s=>s.track===track?s.gain:0)
    for(let i=0;i<n;i++,cursor++) for(let c=0;c<2;c++){
      let v=0
      for(let j=0;j<sources.length;j++){
        const gain=gains[j]+(next[j]-gains[j])*(i+1)/480
        if(gain>0)v+=sources[j].sample(2*cursor+c)*gain
      }
      out.writeInt16LE(Math.round(v),4*i+c*2)
    }
    gains.splice(0,gains.length,...next)
    return out
  }}
}

export async function listen(first:Ready,second:Ready|undefined,at:number,signal:AbortSignal){
  if(process.platform!=='win32'||!existsSync(studioWorker))throw Error('Live listening requires the Windows Studio worker. Use --out for an offline WAV.')
  const start=Math.round(at*48000)
  const mix=monitorMix(first,second,start)
  let track=first.receipt.track
  const show=()=>console.log('Listening ·',track==='original'?'A · Original':'B · Studio')
  const input=process.stdin
  const raw=input.isTTY&&input.isRaw,paused=input.isPaused()
  if(second) console.log('A Original · B Studio · Space switches · Q stops ·',mix.matched?'matched levels':'unmatched (one track is silent)')
  else console.log('Q stops playback.')
  show()
  signal.throwIfAborted()
  const player=spawn(studioWorker,['--monitor',String(mix.frames-start)],{windowsHide:true,stdio:'pipe'})
  let error:Error|undefined,stopping=false,frames=start,detail=''
  const stop=()=>{stopping=true;player.kill()}
  const keys=(data:Buffer)=>{
    for(const k of data.toString('utf8').toLowerCase()){
      if(k==='q'||k==='\x03'||k==='\x1b'){stop();return}
      if(!second||!['a','b',' '].includes(k))continue
      track=k==='a'||(k===' '&&track==='studio')?'original':'studio'
      show()
    }
  }
  try{
    await new Promise<void>((ok,fail)=>{
      player.on('error',e=>{error=e})
      player.stderr.on('data',data=>{detail=(detail+data.toString()).slice(-512)})
      player.stdin.on('error',e=>{if(!stopping)error=e})
      player.on('close',code=>{
        if(signal.aborted)fail(signal.reason)
        else if(stopping)ok()
        else if(error||code!==0||frames!==mix.frames)fail(error??Error(detail.trim()||'Playback device stopped.'))
        else ok()
      })
      const lines=createInterface({input:player.stdout,crlfDelay:Infinity})
      lines.on('line',line=>{
        if(stopping||error)return
        try{
          const n=Number(/^NEXT (\d+)$/.exec(line)?.[1])
          player.stdin.write(mix.block(n,track))
          frames+=n
          if(frames===mix.frames)player.stdin.end()
        }catch(e){error=e as Error;player.kill()}
      })
      signal.addEventListener('abort',stop,{once:true})
      if(input.isTTY){
        input.setRawMode(true)
        input.on('data',keys)
        input.resume()
      }
    })
  }finally{
    signal.removeEventListener('abort',stop)
    if(input.isTTY){
      input.off('data',keys)
      input.setRawMode(!!raw)
      if(paused||!input.listenerCount('data'))input.pause()
    }
    if(player.exitCode===null&&!player.killed)player.kill()
  }
}
