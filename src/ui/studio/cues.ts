import { occurrenceInSpan } from '../../direction/time.ts'
import type { Timing } from '../../direction/types'
import type { Take } from '../../model'

interface Cue { t:number; label:string; intensity:number; main:boolean }
/** Bound work by the screen resolution. A long train of rolls can include
 * thousands of physical events. Keep per-frame peaks rather than several
 * overdrawn marks on exactly the same pixel. */
export function timelineCues(take:Take,timing:Timing){
  const events=new Map<number,typeof take.hits[number]>()
  const parts=new Map(take.machine.parts.map(p=>[p.id,p.name]))
  for(const h of take.hits){
    const bin=Math.floor(h.t*60)
    const was=events.get(bin)
    if(!was||(was.type==='roll'&&h.type!=='roll')||was.type===h.type&&was.impulse<h.impulse)events.set(bin,h)
  }
  const cue:Cue[]=[]
  // Search source poses only within each continuous traversal. Respect repeats and holds.
  const sorted=[...events.values()].sort((a,b)=>a.t-b.t)
  let index=0,previous=0
  for(const [i,span] of timing.spans.entries()){
    if(span.from<previous)index=0
    while(index<sorted.length&&sorted[index].t<span.from)index++
    while(index<sorted.length&&sorted[index].t<=span.to) {
      const h=sorted[index++]
      const t=occurrenceInSpan(timing,i,h.t)
      if(t===undefined)continue
      cue.push({t,label:(parts.get(h.a)??h.a)+(parts.get(h.b)?' · '+parts.get(h.b):'')+' · '+h.type,
        intensity:h.type==='roll'?3:Math.min(11,5+Math.log1p(Math.max(h.impulse,0)*240)),main:h.type!=='roll'})
    }
    previous=span.to
  }
  return cue
}
