import type { Kind, Part, Take, V3 } from '../model.ts'
import { worldPoint } from '../physics/layout.ts'
import type { Beat } from './timeline.ts'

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
