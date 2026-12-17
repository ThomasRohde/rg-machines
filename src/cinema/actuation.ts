import type {Kind,Part,Take,V3} from '../model.ts'
import {localPoint} from '../props/rig.ts'
import {sensor,traveller} from '../props/power-layout.ts'
import {between,diff} from '../props/skin.ts'
import type {Beat,Focus} from './timeline.ts'

const distance=(a:V3,b:V3)=>Math.hypot(...diff(a,b))

/** Electrical edges can arrive together or last less than a video frame.
 * Start on the physical cause, then show what the current actually drove.
 * Only take over the edit for identifiable groups of connected loads. */
export function actuation(take:Take):Beat[]|undefined{
  const {circuit,duration}=take
  if(!circuit||duration<.48)return
  const parts=take.machine.parts
  if(parts.some(p=>!['battery','lead','support','weight','marble','roller','pad','buzzer',
    'motor','solenoid','cord','reed','magnet','lamp','coil'].includes(p.kind)))return
  const of=(k:Kind)=>parts.filter(p=>p.kind===k)
  const [arm]=of('solenoid'),[wheel]=of('motor'),[buzz]=of('buzzer')
  const count=of('solenoid').length+of('motor').length+of('buzzer').length
  if(!count)return
  const edge=(p:Part,offset=0)=>{
    const rows=circuit.find(c=>c.id===p.id)!.rows
    const start=rows.findIndex((v,i)=>i%4===3&&v>offset)
    const lost=rows.findIndex((v,i)=>i>start&&i%4===3&&v<=offset)
    return {on:start<0?duration:rows[start-3]/take.hz,off:start<0||lost<0?duration:rows[lost-3]/take.hz}
  }
  function position(p:Part,t:number):V3{
    const j=take.keys.indexOf(p.id+':0')
    if(j<0)return p.pos
    const offset=7*(Math.round(t*take.fps)*take.keys.length+j)
    return [take.samples[offset],take.samples[offset+1],take.samples[offset+2]]
  }
  const cuts:Beat[]=[]
  let t=0
  function aim(p:Part,end:number,from:V3,r:number,to=from,close=r,fit?:(at:number)=>Focus[],label=p.name){
    if(end<=t)return
    const points:Focus[]=[],n=Math.ceil((end-t)*30)
    for(let i=0;i<=n;i++){
      const u=i/n,at=t+u*(end-t)
      points.push({p:between(from,to,u),subject:p.id,t:at,radius:r+(close-r)*u})
      for(const point of fit?.(at)??[])points.push({...point,contact:true})
    }
    cuts.push({t,end,kind:p.kind,label,reframe:true,points,thumbnail:t+.47*(end-t)})
    t=end
  }
  const dial=wheel&&localPoint(wheel,[0,wheel.height,.054])
  const mouth=buzz&&localPoint(buzz,[0,.047,-.011])
  const sound=(end:number)=>aim(buzz,end,localPoint(buzz,[0,.031,.003]),.034,mouth,.0163)
  const crank=(end:number)=>aim(wheel,end,dial,wheel.length*.403,dial,wheel.length*.458)
  const stroke=(end:number)=>{
    const point=localPoint(arm,[arm.length*.34+traveller(arm)*.46,.036,-.012])
    aim(arm,end,point,Math.max(.029,.207*arm.length),localPoint(arm,[.025,.036,-.012]),
      Math.max(.041,.363*arm.length))
  }
  if(count===1&&parts.every(p=>['battery','lead','motor','solenoid','buzzer','support'].includes(p.kind))){
    const load=arm??wheel??buzz
    if(edge(load).on>duration-.23)return
    if(arm)stroke(duration)
    else if(wheel)crank(duration)
    else sound(duration)
    return cuts
  }
  const [pad]=of('pad')
  const rider=parts.find(p=>p.kind==='roller'||p.kind==='marble')
  if(count===3&&arm&&wheel&&buzz&&pad&&rider){
    const hit=take.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(rider.id)&&[h.a,h.b].includes(pad.id))
    const {on,off}=edge(buzz)
    if(!hit||hit.t<.3||Math.abs(on-hit.t)>.12||Math.abs(edge(wheel).on-on)>.06||
      off-on<.98||duration-on<1.53||!take.hits.some(h=>h.type==='impact'&&
        [h.a,h.b].includes(rider.id)&&[h.a,h.b].includes(arm.id)&&h.t<hit.t))return
    const roll=(at:number)=>[{subject:rider.id,t:at,p:position(rider,at),radius:rider.length*.524}]
    const landing=localPoint(pad,[0,pad.height,-.011])
    const nose=localPoint(arm,[.35*arm.length,.036,-.012])
    aim(arm,hit.t*.695,nose,.046,between(nose,position(rider,hit.t),.48),.039,roll)
    aim(pad,on+.249,between(landing,position(rider,t),.589),.039,landing,.044,roll)
    sound(on+.249+(off-on-.249)*.48)
    crank(Math.min(duration,off+.212))
    if(duration-t>.32){
      const centre=between(mouth,dial,.54)
      aim(wheel,duration,centre,.078,between(centre,landing,.28),Math.max(.116,distance(dial,landing)*.391),
        undefined,'The circuit')
    }else if(t<duration)cuts.at(-1)!.end=duration
    return cuts
  }

  // A hoist can trip a second reed for just a fraction of a turn.
  // Keep the crank, the rising bar and the receiving capsule in view.
  if(!wheel||!buzz||count!==2||take.machine.space==='room')return
  const pull=of('cord').find(p=>p.ends?.some(e=>e?.part===wheel.id))
  const id=pull?.ends?.find(e=>e&&e.part!==wheel.id)?.part
  const load=parts.find(p=>p.id===id)
  const [lamp]=of('lamp'),{on,off}=edge(buzz)
  const reeds=of('reed')
  const start=reeds.find(r=>edge(r).on<on-.474)
  const ear=reeds.find(r=>Math.abs(edge(r).on-on)<.03)
  if(!start||!ear||!lamp||!load||take.keys.indexOf(load.id+':0')<0||
    on>duration-.632||edge(wheel).on>=on||edge(lamp).on>=on)return
  const light=localPoint(lamp,[0,lamp.height-.029,-.01])
  const seat=localPoint(start,sensor)
  const closure=edge(start).on
  const bar=of('magnet').find(p=>p!==load&&distance(position(p,closure),seat)<.26)
  const change=closure+.147
  if(bar){
    const mid=between(position(bar,0),seat,.56)
    aim(bar,change,mid,.092,seat,.064,at=>[
      {subject:bar.id,t:at,p:position(bar,at),radius:bar.length*.46},
      {subject:start.id,t:at,p:seat,radius:start.length*.31},
    ],'Magnetic switch')
  }else aim(start,change,seat,.056)
  const front=localPoint(wheel,[0,wheel.height*.594,.069])
  const crown=localPoint(wheel,[0,wheel.height+wheel.length*.49,.052])
  const moving=(at:number)=>[{subject:load.id,t:at,p:position(load,at),radius:load.length*.39}]
  const hoist=(at:number)=>[...moving(at),{subject:wheel.id,t:at,p:crown,radius:wheel.length*.053}]
  aim(wheel,on-.114,front,wheel.height*.403,front,wheel.height*.381,hoist)
  const reveal=between(mouth,localPoint(ear,sensor),.45)
  const returnTo=Math.min(duration-.26,on+.517,Math.max(on+.316,off+.109))
  aim(buzz,returnTo,reveal,.068,between(mouth,reveal,.85),.062,at=>[
    ...moving(at),{subject:buzz.id,t:at,p:mouth,radius:.036},
    {subject:ear.id,t:at,p:localPoint(ear,sensor),radius:.027},
  ])
  const fade=edge(lamp,50).off
  const wide=between(front,light,.41)
  const frame=Math.max(wheel.height*.492,distance(wide,light)*.53)
  const finish=fade>t+.421&&fade<duration-.28?fade-.156:duration
  aim(wheel,finish,front,wheel.height*.326,wide,frame,hoist,'The load')
  if(t<duration){
    aim(lamp,duration-t>1.17?t+.69:duration,light,.033,light,.021)
    if(t<duration)aim(wheel,duration,wide,frame,wide,frame*1.19,at=>[
      ...hoist(at),{subject:start.id,t:at,p:seat,radius:start.length*.53},
      {subject:buzz.id,t:at,p:mouth,radius:.045},
    ],'The circuit')
  }
  return cuts
}
