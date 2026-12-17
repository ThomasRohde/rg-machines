import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo
} from 'mediabunny'
import { frameCount } from './cinema/filmPlan'
import { renderAudio } from './cinema/sound'
import { download } from './documents/format'
import type { Take, View } from './model'

interface Movie {
  canvas: HTMLCanvasElement
  take: Take
  speed: number
  muted: boolean
  view: (t:number) => View
  draw: (t:number) => Promise<void>
  signal: AbortSignal
  progress: (label:string) => void
}

const profile = {width:1920,height:1080,frameRate:60}
const videoQuality = new Quality('high')
const audioQuality = new Quality('high')

export async function codecs(sound:boolean) {
  for (const [video,audio] of [['avc','aac'],['vp9','opus'],['vp8','opus']] as const) {
    if (!await canEncodeVideo(video,{...profile,quality:videoQuality})) continue
    if (sound && !await canEncodeAudio(audio,{sampleRate:48000,numberOfChannels:2,quality:audioQuality})) continue
    return {video,audio}
  }
  throw new Error('This browser cannot encode a Full HD film. Try Record video in Watch or save the take file.')
}

/** Submit each sampled frame exactly once, including on machines slower than real time. */
export async function encodeFilm({canvas,take,speed,muted,view,draw,signal,progress}:Movie) {
  const format=await codecs(!muted)
  const mp4=format.video==='avc'
  const output = new Output({format:mp4?new Mp4OutputFormat():new WebMOutputFormat(),target:new BufferTarget()})
  const video = new CanvasSource(canvas,{codec:format.video,quality:videoQuality,keyFrameInterval:1})
  output.addVideoTrack(video,{frameRate:profile.frameRate})
  const audio = muted ? undefined : new AudioBufferSource({codec:format.audio,quality:audioQuality})
  if(audio) output.addAudioTrack(audio)
  output.setMetadataTags({title:take.machine.name})
  const n=frameCount(take.duration,profile.frameRate,speed)
  let last=-1
  try {
    signal.throwIfAborted()
    await output.start()
    if (audio) {
      progress('Mixing stereo sound…')
      const buffer=await renderAudio(take,view,speed)
      signal.throwIfAborted()
      await audio.add(buffer)
      audio.close()
    }
    for (let i=0;i<n;i++) {
      signal.throwIfAborted()
      const timestamp=i/profile.frameRate
      const percent=Math.floor(i/n*100)
      if (last!==percent) {
        progress('Rendering film · '+percent+'%')
        last=percent
      }
      await draw(i*speed/profile.frameRate)
      // Capture immediately after the draw while the drawing buffer is valid.
      await video.add(timestamp,1/profile.frameRate)
      if (i%10===9) await new Promise(resolve=>setTimeout(resolve,0))
    }
    video.close()
    progress('Finishing film…')
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(()=>{})
    throw e
  }
  signal.throwIfAborted()
  const buffer=output.target.buffer
  if (!buffer?.byteLength) throw new Error('No video was encoded.')
  download(new Blob([buffer],{type:mp4?'video/mp4':'video/webm'}),take.machine.name+(mp4?'.mp4':'.webm'))
}
