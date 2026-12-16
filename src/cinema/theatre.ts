import type { Kind, Part, Take, V3 } from '../model.ts'
import { worldPoint } from '../physics/layout.ts'
import { cableway } from '../props/curtain-layout.ts'
import { add,between,diff } from '../props/skin.ts'
import type { Beat, Focus } from './timeline.ts'

// For long zip lines, use the actual incoming contact, departure, arrival
// and destination signals as chapter cues. An interrupted handoff keeps the
// last working station on screen. No clock in the camera drives a part.
export function cableRide(take:Take):Beat[]|undefined {
  const {parts}=take.machine
  if(!parts.some(p=>p.kind==='trolley'))return
  const byId=new Map(parts.map(p=>[p.id,p]))
  const event=(kind:Kind,after=0)=>take.hits.find(h=>h.t>=after&&h.type==='signal'&&byId.get(h.a)?.kind===kind)
  const depart=event('trolley')
  if(!depart)return
  const car=byId.get(depart.a)!
  const landing=event('pad',depart.t)
  if(!landing || landing.t-depart.t<.47 || car.length<.51)return
  const release=event('trapdoor')
  const ball=take.hits.filter(h=>h.t<depart.t&&h.type==='impact'&&[h.a,h.b].includes(car.id))
    .flatMap(h=>[byId.get(h.a),byId.get(h.b)]).find(p=>p?.kind==='marble')
  const cuts:Beat[]=[]
  const at=(p:Part,t:number):V3=>{
    const i=take.keys.indexOf(p.id+':0')
    if(i<0)return worldPoint(p,[0,p.height*.5,0])
    const offset=(Math.round(t*take.fps)*take.keys.length+i)*7
    return [take.samples[offset],take.samples[offset+1],take.samples[offset+2]]
  }
  const between=(a:V3,b:V3,k=.5):V3=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k]
  const shot=(p:Part,label:string,t:number,position:V3|((t:number)=>V3),radius:number,span=0,kind=p.kind)=>{
    if(t<0 || t>=take.duration-.108 || (cuts.length && cuts.at(-1)!.t>t-.314))return
    const cut:Beat={kind,label,t,end:take.duration,thumbnail:t,points:[],span}
    const track=(end:number)=>{
      cut.end=end
      cut.thumbnail=t+.556*(end-t)
      const n=typeof position==='function'?Math.ceil((end-t)*take.fps):1
      cut.points=Array.from({length:n+1},(_,i)=>{
        const sec=t+(end-t)*i/n
        return {subject:p.id,p:typeof position==='function'?position(sec):position,radius,t:sec}
      })
    }
    finish?.(t)
    finish=track
    cuts.push(cut)
  }
  let finish:((end:number)=>void)|undefined
  if(ball && release && release.t>.64 && release.t<depart.t){
    const door=byId.get(release.a)!
    shot(ball,ball.name,0,t=>at(ball,t),ball.length*1.611,0,'book')
    const opening=worldPoint(door,[0,door.height,0])
    const floor=at(car,depart.t)
    const gap=Math.abs(opening[1]-floor[1])
    shot(door,door.name,release.t-.19,between(opening,floor,.461),Math.max(gap*.488,door.length*.766))
  }else if(depart.t>.54){
    shot(car,'Departure',0,at(car,0),car.width*1.48)
  }
  shot(car,car.name,cuts.length?depart.t+.057:0,t=>{
    const [x,y,z]=at(car,t)
    return [x,y+car.width*.407,z]
  },car.width*.855)
  const score=event('musicbox',landing.t-.2)
  const gear=event('spur',landing.t-.2)??event('motor',landing.t-.2)
  if(score && score.t<landing.t+.58){
    const box=byId.get(score.a)!
    const hub=worldPoint(box,[0,box.height*.61,0])
    shot(box,box.name,landing.t-.104,between(hub,at(car,landing.t),.273),box.length*.59)
  }else{
    const pad=byId.get(landing.a)!
    shot(pad,pad.name,landing.t-.124,landing.pos,car.width*.748)
  }
  if(gear){
    const drive=byId.get(gear.a)!
    const position=worldPoint(drive,[0,drive.height*.824,0])
    shot(drive,drive.name,Math.max(gear.t,landing.t+.698),position,Math.max(drive.height*.709,drive.length*1.28))
  }
  const pour=event('wateringcan',landing.t)
  if(pour){
    const can=byId.get(pour.a)!
    const lift=event('pulley',landing.t)
    const tip=worldPoint(can,[can.length*.314,can.height,0])
    const pivot=lift?byId.get(lift.a):undefined
    const above=pivot?worldPoint(pivot,[0,pivot.height,0]):worldPoint(can,[0,can.height,0])
    const focus=between(tip,above,.239)
    shot(can,can.name,pour.t-.27,focus,Math.max(.938*can.length,Math.abs(above[1]-tip[1])*.843))
    const buoy=event('cork',pour.t)
    if(buoy){
      const cork=byId.get(buoy.a)!
      const tank=byId.get(buoy.b)
      if(tank?.kind==='tank'){
        const space=worldPoint(tank,[.145*tank.length,tank.height*.59,0])
        shot(cork,cork.name,Math.max(pour.t+1.084,buoy.t-.258),space,tank.height*.582)
      }
    }
  }
  const pull=event('curtains',landing.t),flap=event('sign',landing.t)
  if(pull){
    const set=byId.get(pull.a)!
    const open=worldPoint(set,[0,set.height*.519,0])
    const sign=flap && byId.get(flap.a)
    const stage=sign?between(open,worldPoint(sign,[0,sign.height*.631,0]),.116):open
    shot(set,set.name,pull.t-.278,stage,set.height*.376,set.length*.966)
  }
  const tow=event('duck',landing.t),slide=event('ice',landing.t)
  if(tow){
    const duck=byId.get(tow.a)!
    const approach=flap?flap.t+.798:tow.t+.119
    const time=slide?Math.min(slide.t-.499,approach):approach
    shot(duck,duck.name,time,t=>{
      const [x,y,z]=at(duck,t)
      return [x+duck.length*.914,y+duck.height*.437,z]
    },duck.length*.698,duck.length*3.48)
  }
  const puff=event('bellows',landing.t)
  if(puff){
    const pump=byId.get(puff.a)!,out=event('candle',puff.t-.018)
    const end=out?.pos??puff.pos
    const top=worldPoint(pump,[0,pump.height*.677,0])
    const w=Math.hypot(end[0]-top[0],end[2]-top[2])
    shot(pump,pump.name,puff.t-.332,between(top,end,.403),Math.max(pump.height*.527,w*.235),w+pump.length*.986)
    if(out && take.duration>out.t+.768){
      const wax=byId.get(out.a)!
      shot(wax,wax.name,out.t+.215,end,wax.height*.752)
    }
  }
  // At least the arrival has to be in the frame. Use the ordinary
  // director for a short clip that ends before it gets there.
  finish?.(take.duration)
  if(cuts.length<2 || cuts[0].t!==0)return
  return cuts
}

/** A short cargo study may never operate a switch. Follow the actual
 * carriage, including a stalled or reversing one. Fit falling loads
 * without letting each rebound steer the camera. */
export function carriage(take:Take):Beat[]|undefined{
  const {duration,machine:{parts},keys,fps,samples}=take
  const cars=parts.filter(p=>p.kind==='lift'||p.kind==='trolley')
  if(!cars.length||cars.length>2||parts.some(p=>
    !['lift','trolley','marble','pingpong','weight','roller','coin','support','cord','pulley'].includes(p.kind)))return
  const line=parts.find(p=>p.kind==='pulley'&&cars.every(c=>p.ends?.some(e=>e?.part===c.id)))
  const car=cars.find(p=>p.kind==='trolley')??cars[0],lift=cars.find(p=>p.kind==='lift')
  if(cars.length>1&&(!line||!lift||lift===car))return
  const loads=parts.filter(p=>!cars.includes(p)&&keys.includes(p.id+':0'))
  const at=(p:Part,t:number):V3=>{
    const i=keys.indexOf(p.id+':0')
    const j=(Math.round(t*fps)*keys.length+i)*7
    return [samples[j],samples[j+1],samples[j+2]]
  }
  const carPoint=(p:Part,t:number):Focus=>{
    const tray=p.kind==='lift',pos=at(p,t)
    pos[1]+=tray?.03:p.width*.525
    return {t,p:pos,subject:p.id,radius:tray?Math.max(.051,p.length*.364,p.width*.397):p.width*.557}
  }
  const rig=car.kind==='trolley'?cableway(car):undefined
  const cuts:Beat[]=[]
  let t=0
  const follow=(p:Part,end:number,both=false)=>{
    const points:Focus[]=[],n=Math.max(1,Math.ceil((end-t)*fps))
    for(let i=0;i<=n;i++){
      const s=t+(end-t)*i/n
      const centre=carPoint(p,s)
      let high=centre.p[1]
      if(both&&lift){
        const tray=carPoint(lift,s)
        points.push({...centre,p:between(centre.p,tray.p,.49)},{...centre,contact:true},{...tray,contact:true})
      }else points.push({...centre,p:centre.p.slice() as V3})
      const main=points.at(-1)!
      // Fit both faces for rear views too. The inset floor points
      // include a margin so the lip stays clear of the transport bar.
      for(const c of both?cars:[p]){
        const origin=at(c,s)
        const fit=(v:V3,r:number)=>points.push({p:add(origin,diff(worldPoint(c,v),c.pos)),
          radius:r,subject:c.id,t:s,contact:true})
        const w=c.width,tray=c.kind==='lift'
        if(!tray&&rig)fit([-.276*w,rig.shoulder(-1),rig.z],rig.r+.0017)
        const inset=tray?.154*Math.min(w,c.length):.194*w
        for(const x of [-1,1])for(const z of [-1,1])
          fit([x*(tray?.5*c.length:.615*w),inset-(tray?.009:.0045),z*.5*w],inset+.003)
      }
      for(const q of loads){
        const v=at(q,s)
        const size=.55*Math.max(q.length,q.kind==='weight'?q.height:0)
        if((both?cars:[p]).some(c=>{
          const [x,y,z]=at(c,s)
          const r=c.kind==='lift'?Math.hypot(c.width,c.length)*.5:c.width*.86
          return Math.hypot(v[0]-x,v[2]-z)<r+size&&v[1]+size>y-.023
        })){
          points.push({p:v,radius:size,subject:q.id,t:s,contact:true})
          high=Math.max(high,v[1]+size)
        }
      }
      // Share a long drop between the incoming load and the receiver.
      if(!both&&high>centre.p[1]+centre.radius){
        main.p[1]+=(high-centre.p[1]-centre.radius)*.42
        points.push({...centre,contact:true})
      }
    }
    cuts.push({t,end,kind:p.kind,label:both?'Arrival':p.name,points,reframe:true,thumbnail:t+(end-t)*.56})
    t=end
  }
  if(cars.length===2&&line&&lift){
    const onset=(p:Part)=>take.hits.find(h=>h.type==='signal'&&h.a===p.id)?.t
    const leave=onset(car),rise=onset(lift)
    if(leave===undefined||rise===undefined||rise<leave)return
    const start=Math.max(rise,leave+.391)
    const stop=Array.from({length:Math.floor(duration*fps)+1},(_,i)=>i/fps)
      .find(s=>s>rise&&at(car,s)[1]<=car.pos[1]+car.height+.001)
    if(!stop||stop<start+.96||duration-stop<.26)return
    follow(car,start)
    const end=start+.347*(stop-start)
    const centre=worldPoint(line,[0,line.height,0])
    cuts.push({t,end,kind:'pulley',label:line.name,thumbnail:(t+end)*.5,reframe:true,
      points:[{p:centre,subject:line.id,radius:line.width*.54,t}]})
    t=end
    follow(lift,stop-.203)
    follow(car,duration,true)
  }else follow(car,duration)
  return cuts
}
