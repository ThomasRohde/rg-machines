import type { Take, V3, View } from '../model.ts'
import { directorTrack, interpolateView, type CameraShot } from '../cinema/director.ts'
import { aspect, poseAt, type FilmShot } from '../cinema/filmPlan.ts'
import { distance, mix, trackedFocus, type Beat, type Focus } from '../cinema/timeline.ts'
import { project, ease } from '../cinema/framing.ts'
import { add, diff, dot, unit } from '../props/skin.ts'
import { filmAt, takeAt, clamp } from './time.ts'
import { moments, type Moment } from './planner-path.ts'
import { alternate, oneTake } from './planner-camera.ts'
import { turn } from './planner-review.ts'
import { sceneFor, type Scene } from './planner-scene.ts'
import type { Action, Preferences, Style, Timing } from './types.ts'

interface Point { t:number;label:string;priority:number }
interface Candidate {
  shot:FilmShot
  camera:string
  loss:number
  previous?:Candidate
}

function policy(style:Style,p:Preferences) {
  const fact=style==='Documentary',show=style==='Spectacular'
  const energy=clamp(fact?.29*p.energy:show?.42+.58*p.energy:p.energy,0,1)
  const intimacy=clamp(fact?.54*p.intimacy:show?.33+.67*p.intimacy:p.intimacy,0,1)
  const interval=(fact?4.1:show?1.87:2.81)*(1.57-1.14*p.cuts)*(1.19-.38*p.pace)
  return {fact,show,interval,preferences:{...p,energy,intimacy}}
}
type Policy=ReturnType<typeof policy>

/** A small moving body may touch two mechanisms in quick succession.
 * A chapter can already be following the receiver while the body is
 * still airborne. Score its actual visibility all the way to touchdown
 * and keep the two contacts together, even across a speed change. */
function flights(take:Take,actions:Action[],frames:Moment[],timing:Timing) {
  const prior=new Map<string,Action>()
  const windows:{from:number;to:number}[]=[]
  const bodies=new Map<Moment,Focus[]>()
  for(const a of actions){
    if(a.event===undefined||!a.receiver||take.hits[a.event].type!=='impact')continue
    const before=prior.get(a.subject)
    prior.set(a.subject,a)
    if(!before||a.t-before.t>.49||before.receiver===a.receiver)continue
    const part=take.machine.parts.find(p=>p.id===a.subject)
    if(!part||!['marble','pingpong','egg','roller','ice'].includes(part.kind))continue
    const index=take.keys.indexOf(part.id+':0')
    if(index<0)continue
    const leg=frames.filter(m=>m.take>=before.t&&m.take<=a.t)
    if(!leg.some(m=>[a.subject,before.receiver,a.receiver].includes(m.focus.subject)))continue
    windows.push({from:filmAt(timing,before.t),to:filmAt(timing,a.t)})
    for(const frame of leg){
      const body=trackedFocus(take,part,index,frame.take)
      bodies.set(frame,[...bodies.get(frame)??[],body])
    }
  }
  return {windows,bodies}
}
type Flights=ReturnType<typeof flights>

/** Chapter starts are suggestions. Include the approach, and place a
 * deliberate gap around the event itself so a transfer has time to read. */
function opportunities(timing:Timing,beats:Beat[],actions:Action[],legacy:CameraShot[],rules:Policy,flight:Flights) {
  const candidates:Point[]=[]
  const hits=actions.filter(a=>a.event!==undefined&&a.importance>.68).map(a=>filmAt(timing,a.t))
  const offer=(t:number,label:string,priority:number)=>{
    if(t<.51||timing.duration-t<.58)return
    if(hits.some(h=>t>h-.186&&t<h+.217))return
    if(flight.windows.some(w=>t>w.from&&t<w.to))return
    candidates.push({t,label,priority})
  }
  for(const s of legacy)offer(filmAt(timing,s.t),s.label,3)
  for(const b of beats){
    offer(filmAt(timing,b.t),b.label,2)
    if(b.arrival!==undefined)offer(filmAt(timing,b.arrival)-.435,b.label,1.8)
  }
  for(const a of actions){
    if(a.event===undefined||a.importance<.85)continue
    offer(filmAt(timing,a.t)-.492,a.label,1)
  }
  const points:Point[]=[{t:0,label:beats[0].label,priority:3}]
  for(const c of candidates.sort((a,b)=>b.priority-a.priority||a.t-b.t)){
    if(points.every(pt=>Math.abs(pt.t-c.t)>Math.min(.44,rules.interval*.174)))points.push(c)
    if(points.length>=64)break
  }
  points.push({t:timing.duration,label:'End',priority:3})
  return points.sort((a,b)=>a.t-b.t)
}

function sampleShot(t:number,end:number,label:string,lens:(f:number)=>View & {focus?:number}):FilmShot {
  const n=Math.max(1,Math.ceil((end-t)*30))
  const frames=Array.from({length:n+1},(_,i)=>{
    const view=lens(i===n?end:t+(end-t)*i/n)
    return {...view,focus:view.focus??distance(view.eye,view.target)}
  })
  return {t,end,label:label.slice(0,80),fov:frames[0].fov,frames}
}

/** An alternative to following: set up at the receiver and wait. Fit the
 * movement as a whole, leaving both actors on screen through the transfer.
 * A short travelling arc brings the viewer closer to the point of contact. */
function awaitAction(leg:Moment[],start:Point,end:number,rules:Policy,finale:boolean) {
  const {energy,intimacy}=rules.preferences
  const min:V3=[Infinity,Infinity,Infinity],max:V3=[-Infinity,-Infinity,-Infinity]
  let radius=0
  for(const {focus,beat} of leg){
    for(let k=0;k<3;k++){
      min[k]=Math.min(min[k],focus.p[k])
      max[k]=Math.max(max[k],focus.p[k])
    }
    radius=Math.max(radius,focus.radius,(beat.span??0)*.35)
  }
  if(distance(min,max)>Math.max(.63,radius*9.5))return
  const target=mix(min,max,.5)
  const mid=leg[Math.floor(leg.length/2)]
  const board=leg.some(m=>['sign','curtains','clapper'].includes(m.beat.kind))
  const action=leg.some(m=>['domino','lever','bell','strike'].includes(m.beat.kind))
  const tilt=board?.113:action?.201:mid.rider?.55:.35
  const pan=board?mid.yaw:action?.13:mid.yaw*.82-.2
  const axes=(u:number)=>{
    const yaw=pan+(u-.5)*(board?.035:.56)*energy
    const c=Math.cos(yaw),s=Math.sin(yaw),v=Math.sin(tilt),h=Math.cos(tilt)
    const back:V3=[s*h,v,c*h],right:V3=[c,0,-s],up:V3=[-s*v,h,-c*v]
    return {back,right,up}
  }
  const fov=rules.show?27:31
  const half=Math.tan(fov*Math.PI/360)
  let depth=.12
  for(const fraction of [0,.5,1]){
    const {back,right,up}=axes(fraction)
    for(const {focus,beat} of leg){
      const offset=diff(focus.p,target)
      const x=Math.abs(dot(right,offset))+Math.max(focus.radius,(beat.span??0)*.5)
      const y=Math.abs(dot(up,offset))+focus.radius
      depth=Math.max(depth,dot(offset,back)+Math.max(y/.76,x/(aspect*.85))/half)
    }
  }
  depth*=1.23-.29*intimacy
  return sampleShot(start.t,end,start.label,t=>{
    const f=(t-start.t)/(end-start.t),u=ease(f)
    const retreat=finale?ease((f-.52)/.48)*.32:0
    const eye=add(target,axes(u).back,depth*(1+(1-u)*.26*energy+retreat))
    return {eye,target,fov}
  })
}

/** Cost per second of looking at this composition. Compare the active
 * subject and nearby incoming action before comparing editorial rhythm. */
function readability(shot:FilmShot,frames:Moment[],scene:Scene,rules:Policy,flight:Flights){
  const n=shot.frames.length-1,dt=(shot.end-shot.t)/n
  const total=frames.at(-1)!.t
  const {energy,intimacy}=rules.preferences
  let score=0,previous=shot.frames[0],prior=frames[0]
  let last:ReturnType<typeof project>|undefined
  for(const [i,v] of shot.frames.entries()){
    const m=frames[Math.round((shot.t+i*dt)*(frames.length-1)/total)]
    const {focus}=m
    if(scene.collision(previous.eye,v.eye,i?prior.take:m.take,m.take))return 1e5
    const view={...v,fov:v.fov??shot.fov}
    const q=project(view,focus.p,aspect)
    const extent=2*focus.radius*q.scale
    let loss=0
    if(q.scale<=0||q.x<.045||q.x>.955||q.y<.048||q.y>.952)loss+=32
    else {
      const expected=(m.rider?.17:m.beat.kind==='domino'?.32:.465)*(.63+.74*intimacy)
      loss+=.45*Math.min(4,Math.log(Math.max(.001,extent)/expected)**2)
      // A receiver can be visible and still unreadable. A large incoming
      // landmark must not pull a small working mechanism into a distant
      // establishing shot for the entire time in which it operates.
      if(!m.rider && (m.beat.reframe || m.beat.span!==undefined || m.beat.points.length<=2)) {
        const minimum=(rules.fact?.19:.246)*(.84+.32*intimacy)
        loss+=Math.min(7,5.6*Math.max(0,Math.log(minimum/Math.max(.001,extent)))**2)
      }
      loss+=Math.max(0,Math.abs(q.x-.5)-.28)*1.6+Math.max(0,Math.abs(q.y-.5)-.27)*3.2
      if(i%2===0&&(scene.occluded(v.eye,focus,m.take)||m.beat.threshold?.occludes(m.take,focus.p,v.eye)))loss+=19
      if(i%3===0)for(const f of m.coverage){
        if(f===focus||f.t<focus.t-.1||f.t>focus.t+.185)continue
        const at=project(view,f.p,aspect)
        if(at.scale<0||at.x<.025||at.x>.975||at.y<.035||at.y>.965)loss+=f.contact?3.5:.38
      }
    }
    for(const body of flight.bodies.get(m)??[]){
      const at=project(view,body.p,aspect)
      if(at.scale<0||at.x<.025||at.x>.975||at.y<.035||at.y>.965||scene.occluded(v.eye,body,m.take))loss+=27
    }
    if(i&&last){
      const angle=turn({...previous,fov:shot.fov},view)/dt
      const speed=distance(previous.eye,v.eye)/(dt*Math.max(.075,v.focus))
      loss+=.25*Math.max(0,angle-.43*energy)**2+.08*Math.max(0,speed-.41-energy)**2
      if(prior.focus.subject===focus.subject&&last.scale>0&&q.scale>0) {
        const rate=Math.hypot(last.x-q.x,last.y-q.y)/dt
        loss+=.55*Math.min(2,Math.max(0,rate-.395-energy*.44))**2
      }
    }
    previous=v
    prior=m
    last=q
    score+=dt*loss*(i===0||i===n?.5:1)
  }
  const length=shot.end-shot.t
  // Heading into a long still finale can be restful. Rapid subdivisions
  // during a single moving passage make it harder to follow.
  const short=Math.max(0,Math.min(1.37,rules.interval*.405)-length)
  const long=Math.max(0,length-rules.interval*1.14)
  return score+2.6*short*short+.222*long*long
}

function transition(out:FilmShot,into:FilmShot,frames:Moment[],rules:Policy){
  const t=into.t,middle=frames.at(-1)!.t
  const index=Math.round(t*(frames.length-1)/middle)
  const m=frames[index],prev=frames[Math.max(0,index-2)],next=frames[Math.min(frames.length-1,index+2)]
  const a=poseAt(out,t),b=poseAt(into,t)
  const p=project(a,prev.focus.p,aspect),q=project(b,next.focus.p,aspect)
  const radians=turn(a,b)
  const shared=prev.focus.subject===next.focus.subject
  const jump=Math.hypot(p.x-q.x,p.y-q.y)
  // Match apparent subject size when handing off to another object.
  // A tiny latch and a large door need different physical magnifications.
  const relative=shared?1:prev.focus.radius/Math.max(.001,next.focus.radius)
  const zoom=p.scale>0&&q.scale>0?Math.abs(Math.log(p.scale/q.scale*relative)):2
  let cost=rules.show?.18:rules.fact?.61:.3
  cost+=4.2*Math.max(0,radians-(rules.show?1.04:.75))**2
  cost+=Math.max(0,zoom-.42)**2*(shared?2.54:.26)
  cost+=Math.max(0,jump-.087)*(shared?3.27:1.04)
  // Two neighbouring subjects can share exactly the same composition.
  // A tiny change in camera angle on their shared background reads as a
  // bump, even when the incoming object has a different physical size.
  const carry=project(b,prev.focus.p,aspect)
  if(radians<.322 && p.scale>0 && carry.scale>0 &&
      Math.abs(Math.log(p.scale/carry.scale))<.234 && Math.hypot(p.x-carry.x,p.y-carry.y)<.31)return Infinity
  if(shared){
    // Compare the same physical movement through both lenses. Preserve a
    // real reversal on the machine while avoiding an editorial axis flip.
    const u=project(a,next.focus.p,aspect),v=project(b,prev.focus.p,aspect)
    const x=u.x-p.x,y=u.y-p.y,z=q.x-v.x,w=q.y-v.y
    if(x*z<-.00036||x*z+y*w<-.0005)cost+=2.8
    const before=project(poseAt(out,t-.083),prev.focus.p,aspect)
    const after=project(poseAt(into,t+.083),next.focus.p,aspect)
    const pa=project(a,m.focus.p,aspect),pb=project(b,m.focus.p,aspect)
    cost+=Math.min(.86,2.4*Math.hypot(pa.x-before.x-after.x+pb.x,pa.y-before.y-after.y+pb.y))
  }
  return cost
}

export function edit(take:Take,beats:Beat[],actions:Action[],timing:Timing,style:Style,p:Preferences) {
  const rules=policy(style,p),scene=sceneFor(take)
  const frames=moments(take,beats,timing,rules.preferences)
  const journey=oneTake(take,beats,timing,rules.preferences,frames)
  if(p.cuts===0)return [journey]
  const sources=[journey,alternate(frames,journey,rules.preferences,false),alternate(frames,journey,rules.preferences,true)]
  const legacy=directorTrack(take,aspect)
  const flight=flights(take,actions,frames,timing)
  const points=opportunities(timing,beats,actions,legacy,rules,flight)
  const paths=points.map(():Candidate[]=>[])
  const index=(t:number)=>Math.round(t*(frames.length-1)/timing.duration)
  // Bounded shortest path. Each edge can span several independent
  // opportunities. The final choice includes both sides of every cut.
  for(let i=0;i<points.length-1;i++){
    const start=points[i],t=start.t
    for(let j=i+1;j<=Math.min(i+5,points.length-1);j++){
      const end=points[j].t
      if(end-t<.46&&points.length>2)continue
      const leg=frames.slice(index(t),index(end)+1)
      function offer(camera:string,shot:FilmShot){
        let cost=0,previous:Candidate|undefined
        if(i>0){
          cost=Infinity
          for(const candidate of paths[i]){
            if(candidate.camera===camera&&camera.startsWith('track'))continue
            const value=candidate.loss+transition(candidate.shot,shot,frames,rules)
            if(value<cost){cost=value;previous=candidate}
          }
          if(!previous)return
        }
        const loss=readability(shot,frames,scene,rules,flight)
        if(loss>=1e5)return
        paths[j].push({shot,camera,loss:loss+cost,previous})
      }
      sources.forEach((source,k)=>offer('track'+k,sampleShot(t,end,start.label,f=>poseAt(source,f))))
      const stationary=awaitAction(leg,start,end,rules,j===points.length-1)
      if(stationary)offer('receiver',stationary)
      const from=takeAt(timing,t),to=takeAt(timing,end)
      const original=legacy.find(s=>from>=s.t-1e-7&&to<=s.end+1e-7)
      if(original){
        offer('mechanism',sampleShot(t,end,start.label,f=>{
          const v=interpolateView(original,original,takeAt(timing,f))
          const gaze=unit(diff(v.eye,v.target))
          const change=(.5-rules.preferences.intimacy)*.42
          return {...v,eye:add(v.eye,gaze,change*distance(v.eye,v.target))}
        }))
      }
    }
  }
  let best:Candidate|undefined
  for(const candidate of paths.at(-1)!)if(!best||candidate.loss<best.loss)best=candidate
  const shots:FilmShot[]=[]
  while(best){
    shots.unshift(best.shot)
    best=best.previous
  }
  return shots.length?shots:[journey]
}
