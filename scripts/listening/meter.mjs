import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assertWave } from '../../renderer/audio.ts'

export const sha=data=>createHash('sha256').update(data).digest('hex')

export function loudness(path,trim=0) {
  const gain=trim?'volume='+trim+'dB,':''
  // Analyze only. No FFmpeg-normalized audio enters the gallery.
  const result=spawnSync(process.env.RG_FFMPEG||'ffmpeg',[
    '-hide_banner','-nostdin','-nostats','-v','info','-i',path,
    '-map','0:a:0','-filter:a',gain+'ebur128=peak=true:metadata=1,ametadata=mode=print:key=lavfi.r128.I','-f','null','-',
  ],{windowsHide:true,encoding:'utf8',timeout:120_000})
  if(result.error) throw result.error
  if(result.status!==0) throw Error(path+' '+result.stderr)
  const level=[...result.stderr.matchAll(/lavfi\.r128\.I=(-?[\d.]+)/g)].at(-1)
  const peak=result.stderr.match(/Peak:\s+(-inf|-?[\d.]+)\s+dBFS/)
  if(!level||!peak) throw Error('Missing loudness measurements for '+path)
  // ebur128 reports -70 LUFS when no blocks pass the absolute gate.
  return {lufs:+level[1]<=-70?-120:+level[1],truePeak:peak[1]==='-inf'?-120:+peak[1]}
}

export function meter(path,frames,bits) {
  const pcm=readFileSync(path)
  const bytes=bits/8
  assertWave(pcm,frames,bits)
  const peaks=new Float32Array(1500)
  const scale=1/2**(bits-1)
  let l2=0,r2=0,lr=0,peak=0
  for(let i=0,offset=44;i<frames;i++,offset+=bytes*2) {
    const left=pcm.readIntLE(offset,bytes)*scale
    const right=pcm.readIntLE(offset+bytes,bytes)*scale
    l2+=left*left
    r2+=right*right
    lr+=left*right
    const bin=Math.floor(i*peaks.length/frames)
    const p=Math.max(Math.abs(left),Math.abs(right))
    peak=Math.max(peak,p)
    peaks[bin]=Math.max(peaks[bin],p)
  }
  const waveform=Buffer.from(peaks.map(p=>Math.round(Math.sqrt(p)*255))).toString('base64')
  const metrics={bits,frames,sha256:sha(pcm),peak:peak?+(20*Math.log10(peak)).toFixed(2):-120,
    correlation:l2*r2?+(lr/Math.sqrt(l2*r2)).toFixed(4):null,...loudness(path)}
  return {metrics,waveform,pcm}
}

// Each pair hears one constant gain per file. Retain at least 1.5 dB
// of true-peak headroom and avoid lifting very quiet clips by more than 9 dB.
export function match(tracks) {
  const target=Math.min(-23,...tracks.filter(t=>t.lufs>-120).map(t=>t.lufs+Math.min(9,-1.6-t.truePeak)))
  return tracks.map(t=>t.lufs<=-120?0:+(target-t.lufs).toFixed(2))
}
