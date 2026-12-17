import type {Part,Take,V3} from '../model.ts'
import {localPoint} from '../props/rig.ts'
import {workSurfaceHeight} from '../physics/surfaces.ts'
import {focus} from '../props/spotlight.ts'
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

/** A lit stage study can send the same tick to the battery, a pin
 * spot and the first mirror. Keep the receiver of the light in view.
 * In a larger machine let the active mechanism tell the story. */
export function footlights(take:Take):Beat[]|undefined{
  const {machine:{parts,space},duration}=take
  const glints=parts.filter(p=>p.kind==='disco'),spots=parts.filter(p=>p.kind==='spotlight')
  if(!(spots.length||glints.length)||spots.length>1||glints.length>1||duration<.48)return
  if(parts.some(p=>!['disco','spotlight','support','domino','battery','lead','marble','ramp','pad','lamp'].includes(p.kind)))return
  const [head]=spots,[ball]=glints,loads=parts.filter(p=>p.kind==='marble')
  if(loads.length>1||parts.some(p=>p.kind==='ramp')&&!loads.length)return
  const [load]=loads
  const hit=load&&ball&&take.hits.find(h=>h.type==='impact'&&
    (h.a===load.id&&h.b===ball.id||h.a===ball.id&&h.b===load.id))
  if(load&&!hit)return
  const pads=parts.filter(p=>p.kind==='pad'),bulbs=parts.filter(p=>p.kind==='lamp')
  const [pad]=pads,[bulb]=bulbs
  // Follow an actual transfer from the mirrors to a switch. Leave
  // unrelated lighting circuits and simultaneous starts to the editor.
  const strike=pad&&hit&&take.hits.find(h=>h.t>hit.t&&h.type==='impact'&&
    (h.a===load.id&&h.b===pad.id||h.a===pad.id&&h.b===load.id))
  const powered=head&&take.hits.find(h=>h.type==='signal'&&h.a===head.id)
  if((pad||bulb)&&(!hit||!strike||!powered||pads.length>1||bulbs.length>1||
    strike.t-hit.t<.184||powered.t<strike.t||powered.t-strike.t>.11||
    duration-powered.t<1||!powerAt(take,head.id,powered.t+.51)))return
  // Leave the director free to follow a moving run of dominoes.
  if(parts.some(p=>p.kind==='domino'&&take.hits.some(h=>h.a===p.id||h.b===p.id)))return
  const cuts:Beat[]=[]
  let t=0
  const shot=(part:Part,end:number,points:(time:number,f:number)=>Focus[])=>{
    if(end<=t)return
    const n=Math.ceil((end-t)*30)
    cuts.push({t,end,kind:part.kind,label:part.name,reframe:true,thumbnail:t+(end-t)*.52,
      points:Array.from({length:n+1},(_,i)=>points(t+(end-t)*i/n,i/n)).flat()})
    t=end
  }
  const portrait=(lamp:Part,end:number)=>{
    const {d,h,tilt}=focus(lamp)
    // The glass projects well forward of the yoke, especially when
    // looking up into the housing through a narrow viewport.
    const face=localPoint(lamp,[d*.383*Math.cos(tilt),h-d*.383*Math.sin(tilt),0])
    shot(lamp,end,(time,f)=>[{t:time,p:face,subject:lamp.id,radius:d*(.724-.166*f)}])
  }
  if(ball){
    const d=ball.length,centre=localPoint(ball,[0,ball.height+.092*d,0])
    if(hit){
      const key=take.keys.indexOf(load.id+':0')
      if(key<0)return
      const at=(s:number):V3=>{
        const i=(Math.round(s*take.fps)*take.keys.length+key)*7
        return [take.samples[i],take.samples[i+1],take.samples[i+2]]
      }
      if(hit.t>.59&&hit.t<duration-.31)
        shot(load,hit.t-.191,time=>[{t:time,p:at(time),subject:load.id,radius:load.length*1.72}])
      const handoff=strike?strike.t-.099:duration
      shot(ball,handoff,time=>{
        const frame:Focus[]=[{t:time,p:centre,subject:ball.id,radius:d*.473}]
        if(time<hit.t+.135)frame.push({t:time,p:at(time),subject:load.id,radius:load.length*.735,contact:true})
        return frame
      })
      if(strike&&powered){
        const key=localPoint(pad,[0,pad.height,-.011])
        const glow=bulb&&powerAt(take,bulb.id,powered.t+.015)
          ?localPoint(bulb,[0,bulb.height-.029,-.01]):undefined
        shot(pad,powered.t+.46,time=>{
          const frame:Focus[]=[
            {t:time,p:glow?between(key,glow,.42):key,subject:pad.id,radius:pad.length*.3},
            {t:time,p:key,subject:pad.id,radius:pad.length*.387,contact:true},
          ]
          if(glow)frame.push({t:time,p:glow,subject:bulb.id,radius:.035,contact:true})
          if(time<strike.t+.127)frame.push({t:time,p:at(time),subject:load.id,radius:load.length*.66,contact:true})
          return frame
        })
      }else return cuts
    }
    if(strike){
      // Catch the live glass before finishing on its moving reflection.
      const left=duration-t
      portrait(head,left>.86?t+Math.min(.88,left*.47):duration)
    }else if(head&&duration>=1.55){
      const lens=localPoint(head,[0,head.height,0])
      shot(head,Math.min(1.42,duration*.395),time=>[
        {t:time,p:between(lens,centre,.5),radius:0,subject:head.id},
        {t:time,p:lens,radius:head.length*.77,subject:head.id,contact:true},
        {t:time,p:centre,radius:d*.58,subject:ball.id,contact:true}])
    }
    shot(ball,duration,(time,f)=>[{t:time,p:centre,radius:d*(.574-.112*f),subject:ball.id}])
    return cuts
  }
  const {d,h,tilt,reach}=focus(head)
  const pin=localPoint(head,[0,h,0])
  const trace=take.circuit?.find(row=>row.id===head.id)?.rows??[]
  const on=trace.findIndex((v,i)=>i%4===3&&v>0)
  const off=trace.findIndex((v,i)=>i%4===3&&i>on&&v===0)
  // Follow the centre ray to the working surface only if it gets
  // there. A narrow or upward beam is better shown at the lens.
  const length=tilt>0?pin[1]/Math.sin(tilt):Infinity
  if(on>=0&&length>.68*d&&length<reach+.68*d&&duration>=1.5){
    const pool=localPoint(head,[Math.cos(tilt)*length,h-pin[1],0])
    if(workSurfaceHeight(space,pool[0],pool[2])===0){
      const cutoff=off<0?duration:trace[off-3]/take.hz
      if(cutoff>1.173){
        shot(head,Math.min(duration*.457,cutoff-.325,1.42),time=>[
          {t:time,p:between(pin,pool,.484),subject:head.id,radius:0},
          {t:time,p:pin,subject:head.id,contact:true,radius:d*.734},
          {t:time,p:pool,subject:head.id,contact:true,radius:Math.min(h*.28,d)}])
      }
    }
  }
  portrait(head,duration)
  return cuts
}
