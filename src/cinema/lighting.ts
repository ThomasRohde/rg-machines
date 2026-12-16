import type {Part,Take,V3} from '../model.ts'
import {localPoint} from '../props/rig.ts'
import {between} from '../props/skin.ts'
import type {Beat,Focus} from './timeline.ts'

/** In a simple lighting circuit several signals arrive on the same tick.
 * A pack can then go flat without a second signal. Read the recorded
 * edges instead of following the stationary load to the end of the shot. */
export function lighting(take:Take):Beat[]|undefined{
  const {circuit,duration}=take
  if(!circuit||duration<1.4)return
  const parts=take.machine.parts
  if(parts.some(p=>!['battery','pad','lamp','lead','support','weight','marble'].includes(p.kind)))return
  const lamps=parts.filter(p=>p.kind==='lamp'),packs=parts.filter(p=>p.kind==='battery')
  const pads=parts.filter(p=>p.kind==='pad')
  const loads=parts.filter(p=>p.kind==='weight'||p.kind==='marble')
  if(lamps.length!==1||packs.length!==1||pads.length>1||loads.length>1||loads.length&&!pads.length)return
  const [lamp]=lamps,[battery]=packs,[pad]=pads,[load]=loads
  const trace=circuit.find(c=>c.id===lamp.id)!.rows
  const on=trace.findIndex((n,i)=>i%4===3&&n>0)
  if(on<0)return
  const start=trace[on-3]/take.hz
  const lost=trace.findIndex((n,i)=>i%4===3&&i>on&&n===0)
  const off=lost>0?trace[lost-3]/take.hz:duration
  const result:Beat[]=[]
  let t=0
  function aim(part:Part,end:number,from:V3,r:number,to=from,close=r,points:Focus[]=[]){
    if(end+.5>duration)end=duration
    if(end<=t)return
    if(!points.length){
      const count=Math.ceil((end-t)*20)
      for(let i=0;i<=count;i++){
        const f=i/count
        points.push({p:localPoint(part,between(from,to,f)),subject:part.id,t:t+f*(end-t),radius:r+f*(close-r)})
      }
    }
    result.push({t,end,kind:part.kind,label:part.name,reframe:true,points,thumbnail:t+.47*(end-t)})
    t=end
  }
  const centre:V3=[0,lamp.height-.029,-.01]
  if(pad&&load){
    const key=take.keys.findIndex(k=>k===load.id+':0'||k===load.id)
    const hit=take.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(pad.id)&&[h.a,h.b].includes(load.id))
    if(key<0||!hit||hit.t>start+.07||start>duration-.45)return
    const end=Math.min(duration,Math.max(.824,start+.441))
    const fall=hit.t-.074
    if(fall>.185){
      const count=Math.ceil(fall*30)
      const points:Focus[]=[]
      for(let i=0;i<=count;i++){
        const time=i/count*fall
        const k=(Math.round(time*take.fps)*take.keys.length+key)*7
        const p=Array.from(take.samples.subarray(k,k+3)) as V3
        points.push({p,t:time,radius:Math.max(.039,load.length),subject:load.id})
      }
      aim(load,fall,centre,0,centre,0,points)
    }
    const position:V3=[0,pad.height,-.011]
    if(off-start<.51){
      // Catch the pulse on the glass even when it lasts just a few ticks.
      aim(lamp,end,centre,.038,centre,.029)
      aim(pad,duration,position,.052,[0,.029,-.011],.037)
      return result
    }
    aim(pad,end,position,Math.max(.052,pad.length*.336),[0,.028,-.011],.034)
  }else if(pad)return
  if(off-t>1.92&&lost>0){
    aim(lamp,t+.38*(off-t),[0,lamp.height-.046,-.01],.053,centre,.034)
    aim(battery,off-.451,[0,.018,.036],Math.max(.044,battery.length*.343),
      [0,.013,.047],Math.max(.026,battery.length*.223))
  }
  aim(lamp,duration,centre,.024,[0,lamp.height-.044,-.01],.054)
  return result
}
