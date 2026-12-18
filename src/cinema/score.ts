import { clamp, sampleSpan, spanAt, takeAt } from '../direction/time.ts'
import type { Timing } from '../direction/types.ts'
import { sourceAt, synthesize, type Cue } from './voices.ts'

export interface ScoredCue extends Cue { original?:Cue; timing?:Timing; trim?:boolean }

export function cuePosition(cue:ScoredCue,t:number) {
  return cue.original && cue.timing ? sourceAt(cue.original,takeAt(cue.timing,t)) : sourceAt(cue,t)
}

function sustained(cue:Cue) {
  return cue.kind==='roll'||!!(cue.ride||cue.flow||cue.bearing)
}

/** Index each monotone traversal separately. Only replay creates new
 * excitation events. Holds stretch a traversal without creating hits. */
export function directedScore(cues:Cue[],timing?:Timing):ScoredCue[] {
  if(!timing)return cues
  const result:ScoredCue[]=[]
  const spans=timing.spans
  for(let i=0;i<spans.length;){
    const first=i++
    while(i<spans.length && Math.abs(spans[i-1].to-spans[i].from)<1e-8)i++
    const last=i-1,start=spans[first],end=spans[last]
    const film=(t:number)=>{
      let l=first,h=last
      while(l<h){
        const m=(l+h)>>>1
        if(spans[m].to<t)l=m+1
        else h=m
      }
      const s=spans[l]
      return t<=s.from?s.start:t>=s.to?s.end:s.start+(s.end-s.start)*(t-s.from)/(s.to-s.from)
    }
    for(const cue of cues){
      const bed=sustained(cue)
      if(cue.start>end.to || cue.start===end.to&&end.from!==end.to || cue.start<start.from&&(!bed||cue.start+cue.duration<=start.from))continue
      const at=film(cue.start)
      const warped=timing.sound==='Physical'||bed
      const finish=warped?film(cue.start+cue.duration):at+cue.duration
      const duration=Math.min(finish,end.end)-at
      if(duration<=0)continue
      result.push({...cue,start:at,duration,original:cue,timing,trim:finish>=end.end-1e-8})
    }
  }
  return result
}

export function sampleVoice(cue:ScoredCue,rate:number) {
  const {original,timing}=cue
  if(!original||!timing)return synthesize(cue,rate)
  const pcm=synthesize(original,rate)
  const physical=timing.sound==='Physical'
  if(!physical&&!sustained(original)&&!cue.trim)return pcm
  const out=new Float32Array(Math.ceil(cue.duration*rate))
  const grain=Math.round(rate*.03)
  const sample=(at:number)=>{
    const j=Math.floor(at),u=at-j
    return (pcm[j]??0)*(1-u)+(pcm[j+1]??0)*u
  }
  let span=spanAt(timing,cue.start)
  const origin=(i:number)=>(takeAt(timing,cue.start+i/rate)-original.start)*rate
  let a=origin(0),b=a
  for(let i=0;i<out.length;i++){
    const t=cue.start+i/rate
    if(t>=span.end)span=spanAt(timing,t)
    if(physical)out[i]=sample((sampleSpan(span,t)-original.start)*rate)
    else if(!sustained(original))out[i]=pcm[i]??0
    else {
      // Crossfade overlapping grains at their original sample rate. Each
      // window is centred on the recorded movement, even mid-ramp.
      const k=i%grain
      if(!k) {
        a=b
        b=origin(i+grain)
      }
      const x=.5-.5*Math.cos(Math.PI*k/grain)
      out[i]=sample(a+k)*(1-x)+sample(b+k-grain)*x
    }
    if(span.from===span.to&&(physical||sustained(original))){
      out[i]*=clamp(1-Math.min(t-span.start,span.end-t)/.004,0,1)
    }
    if(cue.trim||sustained(original))out[i]*=Math.min(1,(out.length-1-i)/(.005*rate))
  }
  return out
}
