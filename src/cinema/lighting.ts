import type {Part,Take,V3} from '../model.ts'
import {localPoint} from '../props/rig.ts'
import {sensor} from '../props/power-layout.ts'
import {powerAt} from '../props/power-recording.ts'
import {between} from '../props/skin.ts'
import type {Beat,Focus} from './timeline.ts'

/** In a simple lighting circuit several signals arrive on the same tick.
 * A pack can then go flat without a second signal. Read the recorded
 * edges instead of following the stationary load to the end of the shot. */
export function lighting(take:Take):Beat[]|undefined{
  const {circuit,duration}=take
  if(!circuit||duration<1.4)return
  const parts=take.machine.parts
  if(parts.some(p=>!['battery','pad','lamp','lead','support','weight','marble','reed','magnet','coil'].includes(p.kind)))return
  const lamps=parts.filter(p=>p.kind==='lamp'),packs=parts.filter(p=>p.kind==='battery')
  const reeds=parts.filter(p=>p.kind==='reed'),coils=parts.filter(p=>p.kind==='coil')
  const bars=parts.filter(p=>p.kind==='magnet')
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
  if(reeds.length){
    const [reed]=reeds,[coil]=coils
    if(pad||reeds.length>1||coils.length>1||bars.length>1||
      !powerAt(take,reed.id,start)||start>duration-.45)return
    // A passing magnet can close the contacts for less than a frame.
    // Lead with the actual light pulse in that case. A held circuit
    // leaves time to see the closure and the powered winding first.
    if(off-start<.51){
      aim(lamp,Math.max(.78,off+.35),centre,.037,centre,.024)
      aim(reed,duration,sensor,.012,sensor,Math.max(.034,.362*reed.length))
      return result
    }
    const bar=bars[0],key=bar&&take.keys.indexOf(bar.id+':0')
    if(bar&&key>=0&&off-start>1.38){
      // Keep the starter and receiver together until the bar passes.
      // Following the bar alone leaves an active relay out of frame.
      const end=start+.319,centre=localPoint(reed,sensor)
      const points:Focus[]=[],count=Math.ceil(30*end)
      for(let i=0;i<=count;i++){
        const time=i/count*end,k=(Math.round(time*take.fps)*take.keys.length+key)*7
        const point=Array.from(take.samples.subarray(k,k+3)) as V3
        points.push({p:between(point,centre,.59),subject:bar.id,t:time,radius:.042},
          {p:centre,subject:reed.id,radius:reed.length*.36,t:time,contact:true},
          {p:point,subject:bar.id,radius:bar.length*.51,t:time,contact:true})
      }
      aim(bar,end,sensor,0,sensor,0,points)
    }
    aim(reed,Math.min(Math.max(t+.665,start+.69),off-.34),sensor,
      t?.012:Math.max(.029,.325*reed.length),sensor,t?.0074:.011)
    if(coil&&powerAt(take,coil.id,t)&&off-t>1.17){
      aim(coil,t+(off-t)*.534,[-coil.length*.34,.037,-.011],Math.max(.029,coil.length*.256),
        [0,.032,0],Math.max(.053,coil.length*.521))
    }
    aim(lamp,duration,centre,.028,[0,lamp.height-.044,-.01],.055)
    return result
  }
  if(bars.length||coils.length)return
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
