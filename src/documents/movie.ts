import { checkTiming } from '../direction/time.ts'
import type { Timing } from '../direction/types.ts'
import { requireFilmSupport, filmGeometry } from './filmSupport.ts'
import { filmPlan, speeds, type Choices, type FilmPlan, type FilmShot } from '../cinema/filmPlan.ts'
import type { Take, V3 } from '../model.ts'
import { requireFilm as check, sha256, unzip, utf8, zip, type Bytes, type Member } from './archive.ts'
import { filmPoses, openFile, takeFile } from './format.ts'
import { checkMix } from './wav.ts'

const version = {
  format:'RGFilm', version:1, geometry:1, look:'morning-workshop/1',
  axes:'Y-up', distanceUnit:'metres', timeUnit:'take-seconds', fovUnit:'vertical-degrees',
  aspect:'16:9', keySpacing:'uniform-inclusive',
} as const

const second = {...version,version:2,timeUnit:'film-seconds'} as const

export interface Movie {
  timing?:Timing
  take: Take
  shots: FilmShot[]
  choices: Choices
  seed: number
  previewHz: number
  mix?: Bytes
  warnings: string[]
}

function fields(value:unknown, names:string[]): asserts value is Record<string,unknown> {
  check(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===names.length && names.every(k=>Object.hasOwn(value,k)),
    'Unexpected or missing fields in movie data.')
}

function read(bytes:Bytes):unknown {
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) }
  catch { throw new Error('Invalid RG Film JSON.') }
}

function finite(value:unknown):value is number {
  return typeof value==='number' && Number.isFinite(value)
}

function point(p:unknown):p is V3 {
  return Array.isArray(p) && p.length===3 && p.every(n=>finite(n) && Math.abs(n)<100000)
}

function shotList(value:unknown, duration:number, camera:Choices['camera'],animated=false): FilmShot[] {
  check(Array.isArray(value) && value.length>=1 && value.length<=256,'Invalid shot count.')
  check(camera==='Director' || value.length===1,'Expected a fixed camera.')
  let boundary = 0, count = 0
  const list = value.map((s:unknown):FilmShot=>{
    fields(s,['t','end','fov','frames','label'])
    const {t,end,fov,frames,label}=s
    check(typeof label==='string' && label.length<=80 && !/[\x00-\x1f]/.test(label),'Invalid shot label.')
    check(t===boundary && finite(end) && end>t && end<=duration,'Missing or overlapping shot time.')
    check(finite(fov) && fov>=2 && fov<=120,'Invalid vertical field of view.')
    check(Array.isArray(frames) && frames.length && (count+=frames.length)<=16384,'Invalid camera key count.')
    check(camera==='Director' || frames.length===1,'Expected a stationary camera.')
    boundary=end
    let previous: number[]|undefined
    const keys = frames.map((frame:unknown)=>{
      fields(frame,animated?['eye','target','focus','fov']:['eye','target','focus'])
      const {eye,target,focus}=frame
      check(point(eye) && point(target) && finite(focus) && focus>=.0001 && focus<=200000,
        'Invalid camera or focus distance.')
      const axis=eye.map((v,i)=>v-target[i])
      const a=previous ?? axis
      const delta=axis.map((v,i)=>v-a[i])
      const fraction=Math.min(1,Math.max(0,-a.reduce((n,x,i)=>n+x*delta[i],0)/(Math.hypot(...delta)**2 || 1)))
      check(Math.hypot(...a.map((v,i)=>v+fraction*delta[i]))>=.0001,'Degenerate viewing direction.')
      previous=axis
      if(animated) {
        check(finite(frame.fov) && frame.fov>=2 && frame.fov<=120, 'Invalid animated lens.')
        return {eye,target,focus,fov:frame.fov}
      }
      return {eye,target,focus}
    })
    return {t,end,fov,label,frames:keys}
  })
  check(boundary===duration,'Shots do not cover the recording.')
  return list
}

function notices(take:Take) {
  return take.keys.length && take.fps<take.hz ? ['Only '+take.fps+' Hz motion is available from this recording. Fast contacts may interpolate poorly.'] : []
}

export async function makeFilm(preview:Take, plan:FilmPlan, mix?:Bytes) {
  const {shots, camera, speed, scenery, muted}=plan
  requireFilmSupport(preview)
  const take=filmPoses(preview)
  check(speeds.some(s=>s===speed),'Unsupported playback speed.')
  check(muted===(mix===undefined),'Audio does not match the mute setting.')
  const timing=plan.timing
  if(timing) {
    check(speed===1 && camera==='Director','A directed movie uses film seconds.')
    checkTiming(timing,take.duration,new Set(shots.map(s=>s.t)))
  }
  if (mix) checkMix(mix,timing?.duration??take.duration,speed)
  const files = new Map<Member,Bytes>()
  files.set('take.rgtake',new Uint8Array(await (await takeFile(take)).arrayBuffer()))
  const cameras=timing?shots.map(s=>({...s,frames:s.frames.map(f=>({...f,fov:f.fov??s.fov}))})):shots
  const resolved=shotList(cameras,timing?.duration??take.duration,camera,!!timing)
  files.set('shots.json',utf8.encode(JSON.stringify(timing?{timing,shots:resolved}:resolved)))
  if (mix) files.set('mix.wav',mix)
  const hashes: Record<string,string>={}
  for (const [name,data] of files) hashes[name]=await sha256(data)
  const manifest = {
    ...(timing?second:version),geometry:filmGeometry(take.machine),seed:41,camera,speed,scenery,muted,previewHz:preview.fps,poseHz:take.fps,
    solverHz:take.hz,duration:take.duration,sha256:hashes,
  }
  return zip(new Map<Member,Bytes>([['manifest.json',utf8.encode(JSON.stringify(manifest,null,2))],...files]))
}

/** Read the movie as data only. No member name ever becomes a filesystem path. */
export async function readMovie(input:Bytes):Promise<Movie> {
  if (new TextDecoder().decode(input.subarray(0,4))==='RGT1') {
    const take=await openFile(new Blob([input]),true)
    check('samples' in take,'Expected a take.')
    const choices:Choices={camera:'Director',speed:1,scenery:true,muted:true}
    return {take,choices,shots:filmPlan(take,choices).shots,seed:41,previewHz:take.fps,
      warnings:['Legacy take has no edit or mix. Reconstructed Director at 1× with scenery and no audio.',...notices(take)]}
  }
  const files=unzip(input)
  function member(name:Member) {
    const bytes=files.get(name)
    check(bytes,'Missing '+name+'.')
    return bytes
  }
  const meta=read(member('manifest.json'))
  fields(meta,[...Object.keys(version),'seed','camera','speed','scenery','muted','previewHz','poseHz','solverHz','duration','sha256'])
  for (const [k,v] of Object.entries(meta.version===2?second:version)) check(meta[k]===v || (k==='geometry' && meta[k]===2),'Unsupported '+k+'.')
  const {seed,camera,speed,scenery,muted,previewHz,poseHz,solverHz,duration,sha256:hashes}=meta
  check(camera==='Director' || camera==='Wide' || camera==='Free','Unknown camera.')
  check(finite(seed) && Number.isInteger(seed) && seed>=0 && seed<=0xffffffff,'Invalid seed.')
  check(finite(speed) && speeds.some(s=>s===speed),'Unsupported playback speed.')
  check(typeof muted==='boolean' && typeof scenery==='boolean' && muted===!files.has('mix.wav'),
    'Invalid scenery or mismatched soundtrack.')
  fields(hashes,muted ? ['take.rgtake','shots.json'] : ['take.rgtake','shots.json','mix.wav'])
  for (const [name,data] of files) {
    if (name!=='manifest.json') check(hashes[name]===await sha256(data),'SHA-256 mismatch for '+name+'.')
  }
  const take=await openFile(new Blob([member('take.rgtake')]),true)
  check('samples' in take,'Expected a take.')
  check(meta.geometry===filmGeometry(take.machine),'Geometry version does not match the take.')
  check(duration===take.duration && poseHz===take.fps && solverHz===take.hz &&
    (previewHz===poseHz || (previewHz===60 && poseHz===240 && solverHz===240)),
    'Timing does not match the take.')
  let data=read(member('shots.json')), timing:Timing|undefined
  if(meta.version===2) {
    check(speed===1 && camera==='Director','Invalid film clock.')
    fields(data,['timing','shots'])
    fields(data.timing,['duration','spans','sound'])
    timing=data.timing as unknown as Timing
    checkTiming(timing,duration)
    for(const span of timing.spans) fields(span,['start','end','from','to'])
    data=data.shots
  }
  const shots=shotList(data,timing?.duration??duration,camera,!!timing)
  if(timing) checkTiming(timing,duration,new Set(shots.map(s=>s.t)))
  const mix=files.get('mix.wav')
  if (mix) checkMix(mix,timing?.duration??duration,speed)
  return {take,shots,timing,choices:{camera,speed,scenery,muted},seed,previewHz,mix,warnings:notices(take)}
}
