import type { SoundMode, Span, Timing } from './types.ts'

export interface Ramp { from:number; to:number; speed:number; ramp:number }
export const maxFilmSeconds = 240
export const clamp = (x:number,min:number,max:number)=>Math.max(min,Math.min(max,x))
export function ensure(value:unknown, message:string):asserts value {
  if (!value) throw new Error(message)
}

export function checkTiming(timing:Timing, duration:number, cuts?:Set<number>) {
  ensure(timing && Number.isFinite(timing.duration) && timing.duration>0 && timing.duration<=maxFilmSeconds &&
    ['Natural','Physical'].includes(timing.sound) && Array.isArray(timing.spans) && timing.spans.length>0 &&
    timing.spans.length<=32768, 'A film needs a valid clock and sound mode, up to four minutes.')
  let boundary=0, source=0
  for(const s of timing.spans) {
    ensure(s && [s.start,s.end,s.from,s.to].every(Number.isFinite) && s.start===boundary && s.end>s.start &&
      s.from>=0 && s.to>=s.from && s.to<=duration && s.to-s.from<=4*(s.end-s.start)+1e-8,
      'Film timing is out of bounds or has a gap.')
    ensure(Math.abs(s.from-source)<1e-8 || (boundary>0 && (!cuts || cuts.has(s.start))),
      'Each replay must begin at a cut.')
    boundary=s.end
    source=s.to
  }
  ensure(timing.duration===boundary && Math.abs(source-duration)<1e-8, 'The edit must reach the end of the take.')
}

export function spanAt(timing:Timing, film:number) {
  const spans=timing.spans
  let lo=0,hi=spans.length
  while(lo+1<hi) {
    const m=(lo+hi)>>>1
    if(spans[m].start<=film) lo=m
    else hi=m
  }
  return spans[lo]
}
export function sampleSpan(s:Span,film:number) {
  return film<=s.start?s.from:film>=s.end?s.to:s.from+(s.to-s.from)*((film-s.start)/(s.end-s.start))
}
export function takeAt(timing:Timing,film:number) { return sampleSpan(spanAt(timing,film),film) }
export function speedAt(timing:Timing,film:number) {
  const s=spanAt(timing,film)
  return (s.to-s.from)/(s.end-s.start)
}

/** A physical cue sounds once per traversal, including a deliberate replay.
 * A freeze owns its entry cue. It does not retrigger as motion resumes. */
export function occurrences(timing:Timing,take:number):number[] {
  const out:number[]=[]
  let last:Span|undefined
  for(let i=0;i<timing.spans.length;i++) {
    const s=timing.spans[i],next=timing.spans[i+1]
    // At a jump the incoming picture owns this exact instant. An earlier
    // hold at the endpoint already triggered the cue on arrival.
    if(next && take===s.to && s.from!==s.to && Math.abs(next.from-s.to)>=1e-8){last=s;continue}
    if(take>=s.from && take<=s.to && !(last && take===s.from && last.to===take)) {
      out.push(take===s.from?s.start:take===s.to?s.end:s.start+(s.end-s.start)*((take-s.from)/(s.to-s.from)))
    }
    last=s
  }
  return out
}
export function filmAt(timing:Timing,take:number) {
  return occurrences(timing,take)[0]??(take<=0?0:timing.duration)
}

/** Integrate seconds of film per second of recording. Break exactly at every
 * ramp boundary. The compiler emits only affine spans for the renderers. */
export function makeTiming(duration:number,ramps:Ramp[]=[],sound:SoundMode='Natural'):Timing {
  const spans:Span[]=[]
  const stops=new Set([0,duration])
  const windows=ramps.map(({from,to,speed,ramp})=>{
    ensure([from,to,speed,ramp].every(Number.isFinite) && to>from && speed>=.1 && speed<=2 && ramp>=0,'Invalid speed ramp.')
    from=clamp(from,0,duration)
    to=clamp(to,from,duration)
    ramp=Math.min(ramp,(to-from)/2)
    for(const t of [from,from+ramp,to-ramp,to]) stops.add(t)
    return {from,to,speed,ramp}
  })
  const boundaries=[...stops].sort((a,b)=>a-b)
  let clock=0
  for(let i=1;i<boundaries.length;i++) {
    const a=boundaries[i-1],b=boundaries[i]
    if(b-a<1e-12 && i!==boundaries.length-1)continue
    const active=windows.filter(w=>w.from<b && w.to>a)
    const curved=active.some(w=>a<w.from+w.ramp || b>w.to-w.ramp)
    const count=curved?Math.max(8,Math.ceil((b-a)*120)):1
    for(let j=1;j<=count;j++) {
      const from=spans.at(-1)?.to??0, to=j===count?b:a+(b-a)*j/count
      const t=(from+to)/2
      let speed=Infinity
      for(const w of active){
        const x=w.ramp?clamp(Math.min(t-w.from,w.to-t)/w.ramp,0,1):1
        speed=Math.min(speed,1+(w.speed-1)*x*x*(3-2*x))
      }
      const end=clock+(to-from)/(active.length?speed:1)
      if(end>clock){spans.push({start:clock,end,from,to});clock=end}
    }
  }
  const timing={duration:clock,spans,sound}
  checkTiming(timing,duration)
  return timing
}
