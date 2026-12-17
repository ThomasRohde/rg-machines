import type { Hit, Kind, Part, Take, V3 } from '../model.ts'
import { worldPoint } from '../physics/layout.ts'
import { cableway,crossing,deckAngle } from '../props/curtain-layout.ts'
import { mountedEye } from '../props/cables.ts'
import { blockShank,returnHeight } from '../props/wire-layout.ts'
import { add,between,diff,pointAt } from '../props/skin.ts'
import type { Beat, Focus } from './timeline.ts'

// A load can put out a candle within a single frame of landing.
// Hold the contact and the flame together until the puff, then
// follow the smoke. A hand-operated puff has no load to frame.
function pressAndWick(take:Take,cut:Beat,pump:Part,puff:Hit,wax:Part,out:Hit){
  if(cut.kind!=='candle'||Math.abs(out.t-puff.t)>=.125)return
  const strike=take.hits.findLast(h=>h.t<=puff.t&&h.t>=puff.t-.22&&
    h.type==='impact'&&(h.a===pump.id||h.b===pump.id))
  if(!strike)return
  const mid=between(strike.pos,out.pos,.515)
  mid[1]+=wax.height*.246
  const span=Math.hypot(out.pos[0]-strike.pos[0],out.pos[2]-strike.pos[2])
  // The smoke rises by up to 175 mm before it fades.
  const height=(wax.height+.183)*.5
  const rise:V3=[out.pos[0],out.pos[1]+height-wax.height+.014,out.pos[2]]
  const close=wax.height*.752,finishRadius=Math.max(close,height*.753)
  cut.reframe=true
  cut.thumbnail=out.t-.075
  cut.points=[]
  const n=Math.ceil((cut.end-cut.t)*30)
  for(let i=0;i<=n;i++){
    const t=cut.t+(cut.end-cut.t)*i/n
    const f=Math.max(0,Math.min(1,(t-out.t-.055)/.855)),k=f*f*(3-2*f)
    const radius=finishRadius+(1-k)*Math.max(0,span*.279-finishRadius)
    cut.points.push({t,p:between(mid,rise,k),subject:wax.id,radius})
    if(t<=out.t+.1)cut.points.push({t,p:strike.pos,subject:pump.id,contact:true,radius:pump.height*.258},
      {t,p:out.pos,subject:wax.id,contact:true,radius:close*.67})
  }
}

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
    // The smoke starts at the extinguishing event. Let the audience
    // see a lit wick before it changes, and keep the incoming load in
    // the outgoing shot. A failed puff still ends at the bellows.
    const flame=out && take.duration>out.t+.54
    shot(pump,pump.name,puff.t-(flame?.62:.332),between(top,end,.403),Math.max(pump.height*.527,w*.235),w+pump.length*.986)
    if(flame){
      const wax=byId.get(out.a)!
      shot(wax,wax.name,out.t-.247,end,wax.height*.752)
      finish?.(take.duration)
      finish=undefined
      pressAndWick(take,cuts.at(-1)!,pump,puff,wax,out)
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

/** Start on the part taking up the slack, cut to the rising leaf
 * during its travel and finish wide enough to trace the whole line.
 * The travelling block can be on either the weight or the deck. */
function hoisted(take:Take,leaf:Part,rig:Part):Beat[]|undefined {
  const {keys,samples,duration,fps,machine:{parts}}=take
  const ends=rig.ends
  const pull=take.hits.find(h=>h.a===rig.id&&h.type==='signal')?.t
  if(!ends||pull===undefined||duration-pull<.69||!ends.some(e=>e?.part===leaf.id&&e.body==='0'))return
  const weight=parts.find(p=>p.kind==='weight'&&ends.some(e=>e?.part===p.id&&e.body==='0'))
  if(rig.kind==='tackle'&&!weight||parts.some(p=>p!==leaf&&p!==rig&&p!==weight&&p.kind!=='support'))return
  const offset=(p:Part)=>keys.indexOf(p.id+':0')
  if(offset(leaf)<0||weight&&offset(weight)<0)return
  const at=(p:Part,t:number,v:V3=[0,0,0])=>{
    const j=7*(Math.round(t*fps)*keys.length+offset(p))
    return pointAt([samples[j],samples[j+1],samples[j+2]],
      [samples[j+3],samples[j+4],samples[j+5],samples[j+6]],v)
  }
  const moving=ends[1]?.part===leaf.id?leaf:weight
  const block=(s:number)=>{
    if(!moving||!ends[1])return
    const eye=at(moving,s,mountedEye(moving,ends[1]))
    return add(eye,[0,returnHeight(rig)+blockShank(rig,moving),0])
  }
  const head=worldPoint(rig,[0,rig.height,0])
  const tip:V3=[leaf.length,0,0]
  const start=at(leaf,pull,tip)
  const travel=(s:number)=>Math.hypot(...diff(at(leaf,s,tip),start))
  let peak=0
  for(let i=Math.ceil(pull*fps);i<=duration*fps;i++)peak=Math.max(peak,travel(i/fps))
  if(peak<.01)return
  let change=pull
  while(change<duration&&travel(change)<peak*.39)change+=1/fps
  change=Math.max(.218,change)
  if(duration-change<.36)return
  const cuts:Beat[]=[]
  function shot(p:Part,end:number,wide=false){
    const t=cuts.at(-1)?.end??0
    const points:Focus[]=[],n=Math.ceil((end-t)*Math.min(fps,60))
    for(let i=0;i<=n;i++){
      const s=t+(end-t)*i/n
      const fit=(q:Part,v:V3,radius:number,contact=true)=>
        points.push({p:v,radius,subject:q.id,t:s,contact})
      const pulley=block(s)
      if(!wide&&p===rig){
        if(!weight)fit(rig,head,rig.width*.72,false)
        else{
          const load=at(weight,s)
          const centre=pulley&&moving===weight?between(load,pulley,.52):load
          fit(rig,centre,rig.width*.51,false)
          fit(weight,load,.56*Math.hypot(weight.length,weight.height))
          if(pulley&&moving===weight)fit(rig,pulley,.56*rig.width)
        }
        continue
      }
      const centre=at(leaf,s,[.5*leaf.length,0,0])
      const together=moving===leaf&&weight&&pulley
      const aim=wide?between(leaf.pos,head,.516):
        together?between(between(centre,pulley,.28),at(weight,s),.266):centre
      fit(wide?rig:leaf,aim,leaf.length*.142,false)
      for(const x of [0,leaf.length])for(const side of [-1,1])
        fit(leaf,at(leaf,s,[x,0,side*leaf.width*.5]),.021)
      if(pulley&&(wide||moving===leaf))fit(rig,pulley,rig.width*.56)
      if(weight&&(wide||together))fit(weight,at(weight,s),.56*Math.hypot(weight.length,weight.height))
      if(wide){
        fit(rig,head,rig.width*.61)
        fit(rig,rig.pos,.022)
        fit(leaf,leaf.pos,.022)
      }
    }
    cuts.push({t,end,kind:wide?'wide':p.kind,label:wide?'Rigging':p.name,points,reframe:true,thumbnail:t+.55*(end-t)})
  }
  shot(rig,change)
  const finish=duration-change>1.3?change+(duration-change)*.54:duration
  shot(leaf,finish)
  if(finish<duration)shot(leaf,duration,true)
  return cuts
}

/** Keep the hinge and the swept tip in frame, even when the hinge
 * itself is still. Once the load crosses, follow its recorded path
 * through the opening and any rebound to a second instrument. */
export function drawspan(take:Take):Beat[]|undefined{
  const {machine:{parts},keys,fps,samples,duration}=take
  const leaves=parts.filter(crossing)
  const hoist=parts.find(p=>p.kind==='drum'||p.kind==='tackle')
  if(leaves.length===1&&hoist)return hoisted(take,leaves[0],hoist)
  if(!leaves.length||leaves.length>2||parts.some(p=>
    !crossing(p)&&!['marble','pingpong','weight','roller','bell','ramp','support','cord','pulley'].includes(p.kind)))return
  const span=leaves.find(p=>p.kind==='drawbridge'),door=leaves.find(p=>p.kind==='trapdoor')
  const cargo=parts.filter(p=>!crossing(p)&&keys.includes(p.id+':0')&&p.kind!=='pulley')
  if(cargo.length>1||leaves.length>1&&(!span||!door||!cargo.length))return
  if(leaves.some(p=>!keys.includes(p.id+':0')))return
  const payload=cargo[0]
  const at=(p:Part,t:number,dx=0,dz=0):V3=>{
    const j=7*(Math.round(t*fps)*keys.length+keys.indexOf(p.id+':0'))
    const v:V3=[samples[j],samples[j+1],samples[j+2]]
    if(!dx&&!dz)return v
    const a=deckAngle(samples[j+3],samples[j+4],samples[j+5],samples[j+6],p.yaw)
    return add(v,diff(worldPoint(p,[dx*Math.cos(a),dx*Math.sin(a),dz]),p.pos))
  }
  const cue=(p?:Part)=>take.hits.find(h=>h.type==='signal'&&h.a===p?.id)?.t
  const lower=cue(span),open=cue(door)
  if(span&&door&&(lower===undefined||open===undefined||lower>=open))return
  const rig=parts.find(p=>p.kind==='pulley')
  const bells=take.hits.filter(h=>h.type==='bell'&&[h.a,h.b].includes(payload?.id))
  const cuts:Beat[]=[]
  let t=0
  function shoot(p:Part,end:number,follow=false,receiver?:Part){
    if(end-t<.24&&end!==duration)return
    const points:Focus[]=[],n=Math.max(1,Math.ceil((end-t)*Math.min(fps,60)))
    for(let i=0;i<=n;i++){
      const s=t+(end-t)*i/n
      const fit=(part:Part,v:V3,radius:number,contact=true)=>
        points.push({p:v,radius,subject:part.id,t:s,contact})
      const load=payload&&at(payload,s)
      const r=payload?.kind==='weight'?.53*Math.hypot(payload.height,payload.length):payload?.length*.55
      if(follow){
        fit(payload,load,Math.max(.049,r*1.83),false)
        if(receiver&&s>=(bells[1]?.t??0)-.176)fit(receiver,worldPoint(receiver,[0,receiver.length*.37,0]),receiver.length*.512)
        continue
      }
      const center=at(p,s,p.length*.5)
      // In a short fall, hold the outlet and first instrument in one
      // composition. Do not pan down late or chase the rebound.
      const aim=receiver?between(worldPoint(p,[0,p.height,0]),worldPoint(receiver,[0,receiver.length*.37,0]),.462):
        load?between(center,load,.456):center
      fit(p,aim,Math.max(.039,p.length*.142),false)
      for(const d of [0,p.length])for(const side of [-1,1])
        fit(p,at(p,s,d,side*p.width*.5),.023)
      if(load)fit(payload,load,r)
      if(rig)fit(rig,worldPoint(rig,[0,rig.height,0]),rig.width*.56)
      if(receiver)fit(receiver,worldPoint(receiver,[0,receiver.length*.37,0]),receiver.length*.512)
    }
    const companions:Focus[]=[]
    if(!follow&&payload){
      for(const point of points)if(point.subject===payload.id)companions.push({...point,contact:false})
    }
    for(const h of bells)if(h.t>=t&&h.t<end){
      const bell=parts.find(b=>b.kind==='bell'&&[h.a,h.b].includes(b.id))
      if(!bell)continue
      companions.push({p:worldPoint(bell,[0,bell.length*.42,0]),t:h.t,radius:bell.length*.42,
        subject:bell.id,contact:true})
    }
    cuts.push({t,end,kind:p.kind,label:p.name,points,companions,reframe:true,thumbnail:t+.5*(end-t)})
    t=end
  }
  const bell=(i:number)=>parts.find(p=>p.kind==='bell'&&bells[i]&&[bells[i].a,bells[i].b].includes(p.id))
  const time=bells[0]?.t
  // Cut on the way out of the opening, partway to the next bell.
  const exit=time===undefined?0:Math.min(.194,((bells[1]?.t??duration)-time)*.434)
  const after=time!==undefined&&time>(open??lower??0)&&duration-time>.54?time+exit:duration
  const drop=span&&door?Math.max(lower!+.067,open!-.257):after
  if(span&&door&&drop>=after-.25)return
  if(span&&payload&&!rig&&lower!==undefined&&lower>.405&&drop-lower>.568){
    shoot(span,lower+.071)
    shoot(payload,drop,true)
  }else if(span)shoot(span,drop)
  if(door)shoot(door,after,false,bell(0))
  if(t<duration)shoot(bell(1)??payload,duration,true,bell(1))
  return cuts
}
