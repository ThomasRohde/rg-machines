import { constants, copyFileSync, linkSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cues, synthesize } from '../src/cinema/voices.ts'
import type { Movie } from '../src/documents/movie.ts'
import { audioRate } from '../src/documents/wav.ts'
import { compare } from '../scripts/waveform.ts'
import type { Command } from './arguments.ts'
import type { Job } from './job.ts'
import { capture, ffmpeg, ffprobe, run } from './platform.ts'

// Slice the already timed stereo mix. Never synthesize a replacement track for a clip.
export function clipMix(movie:Movie, first:number, count:number, rate:number):Movie {
  if (!movie.mix) return movie
  const offset=Math.round(first*audioRate/rate)
  const end=Math.min((movie.mix.length-44)/4,Math.round((first+count)*audioRate/rate))
  if (end<=offset) throw Error('No recorded audio for this interval.')
  const mix=new Uint8Array(44+(end-offset)*4)
  mix.set(movie.mix.subarray(0,44))
  mix.set(movie.mix.subarray(44+offset*4,44+end*4),44)
  const view=new DataView(mix.buffer)
  view.setUint32(4,mix.length-8,true)
  view.setUint32(40,mix.length-44,true)
  return {...movie,mix}
}

// A one-frame range may contain less audio than a normal correlation window.
// Keep the reference inside the recorded interval even for 60 fps excerpts.
export function syncWindow(reference:Int16Array, decodedFrames:number, anchor:number) {
  const length=Math.min(2600,reference.length/2,decodedFrames)
  const base=Math.min(reference.length/2-length,Math.max(0,anchor))
  const source=Float32Array.from({length},(_,i)=>reference[(base+i)*2]+reference[(base+i)*2+1])
  return {base,source}
}

// Include the transition into the ringing note. Without the attack boundary
// the sustained tone, many cycles later, can correlate better than the onset.
export function compareStrike(tone:Float32Array,pcm:Int16Array,time:number) {
  const lead=Math.min(Math.round(time*audioRate),Math.round(.003*audioRate))
  const source=new Float32Array(Math.min(2600,lead+tone.length))
  source.set(tone.subarray(0,source.length-lead),lead)
  return compare(source,pcm,time-lead/audioRate)
}

function soundtrack(file:string, movie:Movie, lossless:boolean, clip=false) {
  if (!movie.mix) return
  const original=Buffer.from(movie.mix.subarray(44))
  const raw=capture(ffmpeg,['-v','error','-i',file,'-map','0:a:0','-f','s16le','-'],original.length+65536)
  if (lossless && !original.equals(raw)) throw Error('Master PCM differs from the original mix.')
  if (Math.abs(original.length-raw.length)>4096) throw Error('Unexpected decoded soundtrack duration.')
  const reference=new Int16Array(original.buffer,original.byteOffset,original.length/2)
  const pcm=new Int16Array(raw.buffer,raw.byteOffset,raw.length/2)
  let peak=0,stereo=false,loudest=0
  for (let i=0;i<pcm.length;i+=2) {
    const value=Math.max(Math.abs(pcm[i]),Math.abs(pcm[i+1]))
    if (value>peak) { peak=value; loudest=i/2 }
    if (pcm[i]!==pcm[i+1]) stereo=true
  }
  const strikes=clip?[]:cues(movie.take).filter(c=>c.kind==='bell'||c.kind==='chime')
  const speed=movie.choices.speed
  const time=strikes[0]?.start/speed
  const {base,source}=syncWindow(reference,pcm.length/2,
    Number.isFinite(time)?Math.round(time*audioRate):loudest-480)
  const mixSync=compare(source,pcm,base/audioRate)
  // Very quiet, silent or antiphase windows need no invented sync measurement.
  if (source.some(x=>Math.abs(x)>100) && (mixSync.correlation<.65 || Math.abs(mixSync.offsetMs)>10))
    throw Error('Decoded audio differs from the exported mix. Check '+file)
  let strikeSync
  if (strikes.length && speed===1 && time+.055<=movie.take.duration) {
    strikeSync=compareStrike(synthesize(strikes[0],audioRate),pcm,time)
  }
  return {peakDbFS:peak?+(20*Math.log10(peak/32768)).toFixed(2):null,stereo,
    frames:pcm.length/2,sourceFrames:reference.length/2,exactPCM:original.equals(raw),
    bellSeconds:strikes.filter(c=>c.kind==='bell').map(c=>c.start/speed),
    chimeSeconds:strikes.filter(c=>c.kind==='chime').map(c=>c.start/speed),
    strikeKind:strikes[0]?.kind,mixSync,strikeSync}
}

export function verifyFilm(file:string, movie:Movie, settings:Command['settings'], count:number, master:boolean, clip=false) {
  const result=JSON.parse(capture(ffprobe,['-v','error','-count_frames','-show_streams','-of','json',file]).toString())
  const video=result.streams.find((s:{codec_type:string})=>s.codec_type==='video')
  const audio=result.streams.find((s:{codec_type:string})=>s.codec_type==='audio')
  const {width,height,rate}=settings
  if (!video || video.width!==width || video.height!==height || +video.nb_read_frames!==count ||
      video.codec_name!==(master?'prores':'h264') || video.pix_fmt!==(master?'yuv422p10le':'yuv420p') ||
      video.color_space!=='bt709' || video.color_transfer!=='bt709' ||
      (master && video.profile!=='HQ')) throw Error('Unexpected video stream in '+file)
  const [num,den]=video.avg_frame_rate.split('/').map(Number)
  if (num/den!==rate || !(Math.abs(Number(video.duration)-count/rate)<.0001))
    throw Error('Incorrect frame rate or duration in '+file)
  if (!!audio!==!!movie.mix || (audio && (audio.codec_name!==(master?'pcm_s16le':'aac') ||
      audio.channels!==2 || Number(audio.sample_rate)!==audioRate ||
      Math.abs(+audio.duration-((movie.mix!.length-44)/4/audioRate))>.025)))
    throw Error('Unexpected audio stream in '+file)
  return {codec:video.codec_name,profile:video.profile,pixelFormat:video.pix_fmt,frames:+video.nb_read_frames,
    width,height,fps:rate,seconds:+video.duration,bytes:statSync(file).size,
    audio:audio?{codec:audio.codec_name,rate:+audio.sample_rate,channels:audio.channels,
      seconds:+audio.duration,...soundtrack(file,movie,master,clip)}:null}
}

interface Delivery {
  first:number
  clip:boolean
  silent?:boolean
  exclusive?:boolean
  stage?:(stage:'encoding'|'verifying', file:string)=>void
}

export async function encode(job:Job, source:Movie, args:Command, count:number, signal:AbortSignal,
  delivery:Delivery={first:0,clip:false}) {
  const movie=delivery.silent?{...source,mix:undefined}:delivery.clip?
    clipMix(source,delivery.first,count,args.settings.rate):source
  const {rate}=args.settings
  const wav=join(job.work,'mix.wav')
  if (movie.mix) writeFileSync(wav,movie.mix)
  const results=[]
  for (const master of args.master?[false,true]:[false]) {
    const name=master?'master.mov':'film.mp4'
    const temp=join(job.work,name)
    delivery.stage?.('encoding',name)
    console.log('Encoding and decoding',name,'for verification…')
    const audio=movie.mix ? ['-i',wav,'-map','0:v:0','-map','1:a:0','-c:a',master?'pcm_s16le':'aac',
      ...master?[]:['-b:a','256k']] : ['-map','0:v:0','-an']
    const video=master ? ['-c:v','prores_ks','-profile:v','3','-pix_fmt','yuv422p10le']
      : ['-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p']
    // The worker has already applied the display transform. Only RGB to limited
    // range Y'CbCr conversion and chroma subsampling happen here.
    await run(ffmpeg,['-nostdin','-v','error','-xerror','-f','image2','-framerate',String(rate),
      '-start_number',String(delivery.first),'-i',join(job.out.replaceAll('%','%%'),'frames','%06d.png'),...audio,
      '-t',String(count/rate),'-vf','scale=out_color_matrix=bt709:in_range=pc:out_range=tv:flags=lanczos+accurate_rnd',
      ...video,'-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-video_track_timescale',String(rate*1000),'-movflags','+faststart+write_colr',temp],signal)
    delivery.stage?.('verifying',name)
    const result=verifyFilm(temp,movie,args.settings,count,master,delivery.clip)
    signal.throwIfAborted()
    if (!delivery.exclusive) renameSync(temp,join(job.out,name))
    results.push({file:name,...result})
    console.log(name, result.frames+' frames',result.seconds+' s',result.audio?.codec??'silent',
      result.audio?.mixSync ? '· mix delay '+result.audio.mixSync.offsetMs+' ms':'')
  }
  if (delivery.exclusive) {
    // The desktop owns a new folder. Finish verifying *both* requested movies
    // before leaving staging, so cancelling a master keeps the job resumable.
    signal.throwIfAborted()
    for (const {file} of results) {
      const from=join(job.work,file), to=join(job.out,file)
      try { linkSync(from,to) }
      catch { copyFileSync(from,to,constants.COPYFILE_EXCL) }
    }
  }
  return results
}
