import { poseAt } from '../cinema/filmPlan.ts'
import { curve, shotFrom } from './compiler.ts'
import { clamp, ensure, filmAt, maxFilmSeconds, sampleSpan, takeAt } from './time.ts'
import type { Direction, Range, Span, Timing } from './types.ts'

export function slices(clock:Timing,start:number,end:number) {
  const ranges:Span[]=[]
  for(const s of clock.spans) {
    const a=Math.max(s.start,start),b=Math.min(s.end,end)
    if(b>a)ranges.push({start:a,end:b,from:sampleSpan(s,a),to:sampleSpan(s,b)})
  }
  return ranges
}

/** Compose a new clock with the old one. The second map keeps the original
 * camera samples and sparse handles addressable inside the selected shot. */
function warp(d:Direction,range:Range,speed:number,ramp:number,hold:number) {
  const {start,end}=range
  const spans:Span[]=[], camera:Span[]=[]
  const total=d.timing.duration
  let cursor=0
  function append(s:Span,length=s.end-s.start) {
    const next=cursor+length
    if(next<=cursor)return
    spans.push({...s,start:cursor,end:next})
    camera.push({start:cursor,end:next,from:s.start,to:s.end})
    cursor=next
  }
  for(const s of slices(d.timing,0,start))append(s)
  if(hold) {
    const t=takeAt(d.timing,start)
    append({start,end:start,from:t,to:t},hold)
  } else {
    const selected=slices(d.timing,start,end)
    const source=selected.reduce((sum,s)=>sum+s.to-s.from,0)
    ensure(source>1e-8,'Choose some moving footage to change its speed.')
    const edge=Math.min(ramp,source/2)
    let offset=0
    for(const s of selected){
      const size=s.to-s.from
      if(!size) { append(s);continue }
      const rate=size/(s.end-s.start)
      const n=edge && (offset<edge||offset+size>source-edge)?Math.max(1,Math.ceil(size*120)):1
      for(let j=0;j<n;j++){
        const pos=offset+size*(j+.5)/n
        const u=edge?curve(Math.min(pos,source-pos)/edge):1
        const a=s.start+(s.end-s.start)*j/n,b=j+1===n?s.end:s.start+(s.end-s.start)*(j+1)/n
        const from=sampleSpan(s,a),to=sampleSpan(s,b)
        append({start:a,end:b,from,to},(to-from)/(rate*(1-u)+speed*u))
      }
      offset+=size
    }
  }
  for(const s of slices(d.timing,end,total))append(s)
  ensure(cursor<=maxFilmSeconds && spans.length<=32768,'Use a shorter or simpler speed curve. Films can be up to four minutes.')
  const map:Timing={duration:cursor,sound:d.timing.sound,spans:camera}
  const convert=(t:number)=>t===total?cursor:filmAt(map,t)
  const setups=d.setups.map(s=>{
    const t=convert(s.t),finish=convert(s.end)
    const changed=s.t<end&&s.end>start || hold>0&&s.t<=start&&(s.end>start||start===total&&s.end===start)
    const base=changed?shotFrom(t,finish,s.label,v=>poseAt(s.base,takeAt(map,v))):{...s.base,t,end:finish}
    const keys=changed?s.keys.map(k=>({...k,at:clamp(convert(k.at+s.t)-t,0,finish-t)})):s.keys
    return {...s,t,end:finish,base,keys}
  })
  return {...d,setups,timing:{duration:cursor,sound:d.timing.sound,spans},findings:[]}
}

export function changeSpeed(d:Direction,range:Range,speed:number,ramp:number) {
  ensure(Number.isFinite(speed)&&speed>=.1&&speed<=2&&Number.isFinite(ramp)&&ramp>=0,'Speed must be 0.1–2× and ramp time must be positive or zero.')
  return warp(d,range,speed,ramp,0)
}
export function freeze(d:Direction,at:number,seconds:number) {
  ensure(Number.isFinite(seconds)&&seconds>=.1&&seconds<=10,'Choose a hold of 0.1–10 seconds.')
  return warp(d,{start:at,end:at},1,0,seconds)
}
