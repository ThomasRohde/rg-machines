import { describe,expect,it } from 'vitest'
import { desktopRequest } from '../renderer/desktop.ts'
import { clipMix,movieTimescale,stereo16,syncWindow } from '../renderer/encode.ts'
import { checkMix,pcm16 } from '../src/documents/wav.ts'
import type { Movie } from '../src/documents/movie.ts'

describe('Desktop bridge',()=>{
  it('requires an inspected input for GPU work and keeps the ordinary backend default',()=>{
    const argv=['render','a film.rgfilm']
    expect(()=>desktopRequest({version:1,argv})).toThrow('Inspect')
    const digest='ab'.repeat(32)
    expect(desktopRequest({version:1,argv,digest}).backend).toBe('blender')
    const args=desktopRequest({version:1,argv:[...argv,'--backend','rust','--mode','production','--mp4-only'],digest})
    expect(args.backend).toBe('rust')
    expect(args.settings.mode).toBe('production')
    expect(args.master).toBe(false)
    expect(()=>desktopRequest({version:1,argv:['benchmark']})).toThrow()
  })

  it('can represent both frame edges and audio samples in MP4 and MOV edit lists',()=>{
    for(let fps=1;fps<=120;fps++){
      const hz=movieTimescale(fps)
      expect(hz%fps).toBe(0)
      expect(hz%48000).toBe(0)
    }
    expect(56*movieTimescale(12)/12).toBe(224000)
  })

  it('reads stereo PCM at either byte alignment inside a film archive',()=>{
    for(const offset of [44,45]){
      const packed=Buffer.alloc(64,0xff)
      packed.set([0,128,255,127,255,255,19,0],offset)
      const pcm=stereo16(packed.subarray(offset,offset+8))
      expect([...pcm]).toEqual([-32768,32767,-1,19])
      if(offset===44)expect(pcm.buffer).toBe(packed.buffer)
      expect(()=>stereo16(packed.subarray(offset,offset+6))).toThrow('Incomplete')
    }
  })

  it('verifies even a single frame of audio without reading before the clip',()=>{
    for (const frames of [800, 2000, 2600, 4800]) {
      const samples=Int16Array.from({length:2*frames},(_,i)=>i)
      const {base,source}=syncWindow(samples,frames,frames-1)
      expect(base).toBe(Math.max(0,frames-2600))
      expect(source.length).toBe(Math.min(2600,frames))
      expect(source[0]).toBe(base*4+1)
      expect(source.at(-1)).toBe(frames*4-3)
    }
  })

  it('uses the exact stereo PCM interval without retiming or modifying the source',()=>{
    const wave=Float32Array.from({length:48000},(_,i)=>Math.sin(i*.03))
    const mix=pcm16({length:48000,numberOfChannels:2,sampleRate:48000,getChannelData:()=>wave})
    const movie={mix} as Movie
    const clip=clipMix(movie,7,3,24)
    checkMix(clip.mix!,3/24,1)
    checkMix(mix,1,1)
    expect(clip.mix!.subarray(44)).toEqual(mix.subarray(44+14000*4,44+20000*4))
    expect(()=>clipMix(movie,24,1,24)).toThrow('No recorded audio')
    const silent={} as Movie
    expect(clipMix(silent,0,3,24)).toBe(silent)
  })
})
