import type { Take, V3, View } from '../model.ts'
import type { Beat } from '../cinema/timeline.ts'
import { distance, mix } from '../cinema/timeline.ts'
import { aspect, type FilmShot } from '../cinema/filmPlan.ts'
import { project } from '../cinema/framing.ts'
import { add, diff, dot, unit } from '../props/skin.ts'
import { moments, smooth, type Moment } from './planner-path.ts'
import { sceneFor, type Scene } from './planner-scene.ts'
import type { Timing, Preferences } from './types.ts'

type Axis={yaw:number;tilt:number}
type Position=Axis & {eye:V3;d:number;cost:number}
type Step={m:Moment;options:Position[]}
const fov=33
const h=Math.tan(fov*Math.PI/360)

/** Solve for the minimum lens setback under perspective projection. A point
 * ahead of the target may need considerably more space than one behind it. */
function fit(m:Moment,{yaw,tilt}:Axis,ceiling?:number){
  const c=Math.cos(tilt),s=Math.sin(tilt),x=Math.sin(yaw),z=Math.cos(yaw)
  const back:V3=[x*c,s,z*c],right:V3=[z,0,-x],up:V3=[-x*s,c,-z*s]
  let d=m.distance
  for(const f of m.coverage){
    const delta=diff(f.p,m.target)
    const horizontal=(Math.abs(dot(delta,right))+Math.max(f.radius,(m.beat.span??0)*.5))/(.83*h*aspect)
    const vertical=(Math.abs(dot(delta,up))+f.radius)/(.765*h)
    d=Math.max(d,dot(delta,back)+Math.max(horizontal,vertical))
  }
  if(ceiling!==undefined)d=Math.max(d,(ceiling-m.target[1])/s)
  return {d,back}
}

function assess(scene:Scene,m:Moment,axis:Axis):Position {
  const {d,back}=fit(m,axis)
  const eye=add(m.target,back,d)
  const {focus}=m
  // Prefer a downstage view. Changes in azimuth, elevation and setback
  // are cheaper here than trying to keep the target behind a moving occluder.
  const pan=axis.yaw-m.yaw,tilt=axis.tilt-m.tilt
  let cost=pan*pan*.59+tilt*tilt*1.32+Math.log(d/m.distance)*.24
  if(scene.collision(eye,eye,m.take,m.take))cost+=1e5
  else if(scene.occluded(eye,focus,m.take)||m.beat.threshold?.occludes(m.take,focus.p,eye))cost+=7.5
  else {
    // Sight of the centre alone can still leave half the rider behind a rail.
    const bottom=add(focus.p,[0,-1,0],focus.radius*.36)
    if(scene.occluded(eye,{...focus,p:bottom},m.take))cost+=.74
  }
  return {...axis,d,eye,cost}
}

function stations(scene:Scene,frames:Moment[]) {
  const end=frames.at(-1)!.t
  const n=Math.max(1,Math.ceil(end/.375))
  return Array.from({length:n+1},(_,i):Step=>{
    const m=frames[Math.round((frames.length-1)*i/n)]
    const angles:Axis[]=[{yaw:m.yaw,tilt:m.tilt},{yaw:0,tilt:1.26}]
    for(const yaw of [-1.04,-.58,0,.58,1.04])for(const tilt of [.254,.546,.883])
      angles.push({yaw,tilt})
    if(m.beat.threshold){
      const yaw=m.beat.threshold.screen.yaw+Math.PI*.5*m.beat.threshold.side
      angles.push({yaw,tilt:.184},{yaw,tilt:.48})
    }
    return {m,options:angles.map(axis=>assess(scene,m,axis))}
  })
}

function joint(a:Position,b:Position) {
  return 1.65*(b.yaw-a.yaw)**2+2.35*(b.tilt-a.tilt)**2+
    .74*Math.log(b.d/a.d)**2+.21*(distance(a.eye,b.eye)/(.5*(a.d+b.d)))**2
}

function bend(a:Position,b:Position,c:Position){
  const x=c.eye[0]-2*b.eye[0]+a.eye[0],y=c.eye[1]-2*b.eye[1]+a.eye[1],z=c.eye[2]-2*b.eye[2]+a.eye[2]
  return .69*(x*x+y*y+z*z)/(b.d*b.d)+.59*(c.yaw-2*b.yaw+a.yaw)**2+.81*(c.tilt-2*b.tilt+a.tilt)**2
}

/** Dynamic programming over pairs of camera positions. Each cost retains
 * the incoming velocity, so we can score the acceleration needed to reach
 * the next position without pruning the journey greedily at every beat. */
function trajectory(scene:Scene,frames:Moment[],preferences:Preferences) {
  const steps=stations(scene,frames)
  const weight=1.38-.93*preferences.energy
  const links:Int16Array[]=[]
  let costs=Float64Array.from(steps[0].options,v=>v.cost)
  for(let i=1;i<steps.length;i++){
    const a=steps[i-2]?.options,b=steps[i-1].options,c=steps[i].options
    const next=new Float64Array(b.length*c.length),link=new Int16Array(next.length)
    for(let j=0;j<b.length;j++)for(let k=0;k<c.length;k++){
      const index=j*c.length+k
      let min=costs[j],via=0
      if(a){
        min=Infinity
        for(let l=0;l<a.length;l++){
          const trial=costs[l*b.length+j]+weight*bend(a[l],b[j],c[k])
          if(trial<min){min=trial;via=l}
        }
      }
      const crossing=scene.collision(b[j].eye,c[k].eye,steps[i-1].m.take,steps[i].m.take)
      next[index]=min+c[k].cost+weight*joint(b[j],c[k])+(crossing?1e4:0)
      link[index]=via
    }
    links.push(link)
    costs=next
  }
  const route:Position[]=[]
  let ix=costs.indexOf(Math.min(...costs))
  for(let i=steps.length-1;i>=0;i--){
    const options=steps[i].options
    route[i]=options[ix%options.length]
    if(i>0)ix=links[i-1][ix]*steps[i-1].options.length+Math.floor(ix/options.length)
  }
  const radius=(1.68-.68*preferences.energy)*(steps.length-1)/frames.at(-1)!.t
  return frames.map((_,i)=>{
    const u=i*(route.length-1)/(frames.length-1)
    const [yaw,tilt]=smooth(route,u,radius,v=>[v.yaw,v.tilt,0])
    return {yaw,tilt}
  })
}

/** Spread distance requirements over a longer interval than a single
 * contact. This lets the camera widen ahead of a fall without pulsing at
 * the cadence of the dominoes. */
function dolly(demand:number[],dt:number,energy:number) {
  const radius=Math.min(demand.length,Math.ceil(1.7/dt))
  const weights=Array.from({length:radius+1},(_,i)=>Math.exp(-(1.11+.78*energy)*(i*dt)**2))
  const envelope=demand.map((d,i)=>{
    for(let j=Math.max(0,i-radius);j<=Math.min(demand.length-1,i+radius);j++)
      d=Math.max(d,demand[j]*weights[Math.abs(j-i)])
    return d
  })
  return envelope.map((_,i)=>smooth(envelope,i,.508/dt,v=>[v,0,0])[0]*1.063)
}

function develop(frames:Moment[],axes:Axis[],p:Preferences,ceiling?:number):FilmShot {
  const end=frames.at(-1)!.t,dt=end/(frames.length-1)
  const fits=frames.map((m,i)=>fit(m,axes[i],ceiling))
  const range=dolly(fits.map(f=>f.d),dt,p.energy)
  const eyes=frames.map((m,i)=>add(m.target,fits[i].back,range[i]))
  const raw=frames.map(({focus,target},i)=>{
    // The operator floats through a turn while the gaze can be more precise.
    const eye=smooth(eyes,i,(.432-.125*p.energy)/dt,v=>v)
    const depth=dot(diff(eye,focus.p),unit(diff(eye,target)))
    return {eye,target,focus:Math.max(.024,depth)}
  })
  return {t:0,end,fov,label:'One Take',frames:raw.map((v,i)=>({
    ...v,focus:smooth(raw,i,.205/dt,pose=>[pose.focus,0,0])[0],
  }))}
}

function assessPath(scene:Scene,frames:Moment[],shot:FilmShot) {
  let cost=0,unsafe=false
  for(const [i,v] of shot.frames.entries()){
    const m=frames[i],previous=Math.max(0,i-1),a=shot.frames[previous]
    const mid=mix(a.eye,v.eye,.5),time=(frames[previous].take+m.take)*.5
    if(scene.collision(a.eye,mid,frames[previous].take,time)||scene.collision(mid,v.eye,time,m.take)){
      unsafe=true
      cost+=1e4
    }
    const view:View={...v,fov}
    const {x,y,scale}=project(view,m.focus.p,aspect)
    if(scale<=0||x<.045||x>.955||y<.059||y>.941)cost+=4
    if(scene.occluded(v.eye,m.focus,m.take)||m.beat.threshold?.occludes(m.take,m.focus.p,v.eye))cost++
  }
  return {cost,unsafe}
}

function travellingShot(scene:Scene,frames:Moment[],preferences:Preferences) {
  const axes=trajectory(scene,frames,preferences)
  const shot=develop(frames,axes,preferences)
  // Blending the best viewing directions can let a small rider disappear
  // behind the lip of a chute. Search above the lip, then ease the entire
  // approach and departure through the clear angle instead of snapping up.
  const dt=shot.end/(frames.length-1)
  const lift=frames.map((m,i)=>{
    const eye=shot.frames[i].eye
    if(!m.rider||!scene.occluded(eye,m.focus,m.take))return 0
    const {yaw,tilt}=axes[i],d=distance(eye,m.target)
    for(let elevation=tilt+.09;elevation<1.38;elevation+=.09){
      const v=add(m.target,fit(m,{yaw,tilt:elevation}).back,d)
      if(!scene.occluded(v,m.focus,m.take)&&!scene.collision(v,v,m.take,m.take))return elevation+.062-tilt
    }
    return 0
  })
  if(!lift.some(Boolean))return shot
  const spread=Math.ceil(1.34/dt)
  const envelope=lift.map((n,i)=>{
    for(let j=Math.max(0,i-spread);j<=Math.min(i+spread,lift.length-1);j++)
      n=Math.max(n,lift[j]*Math.max(0,1-((j-i)/spread)**2)**2)
    return n
  })
  const corrected=axes.map(({yaw,tilt},i)=>({yaw,tilt:Math.min(1.36,
    tilt+smooth(envelope,i,.45/dt,v=>[v,0,0])[0])}))
  const candidate=develop(frames,corrected,preferences)
  return assessPath(scene,frames,candidate).cost<assessPath(scene,frames,shot).cost?candidate:shot
}

/** Hard failure of the best graph route is recoverable. Restrict additional
 * searches to the same smooth full-length motion with different clearances.
 * Never join two pieces by teleporting the camera. */
export function oneTake(take:Take,beats:Beat[],timing:Timing,p:Preferences,
  frames=moments(take,beats,timing,p)){
  const scene=sceneFor(take)
  let shot=travellingShot(scene,frames,p)
  let best=assessPath(scene,frames,shot)
  if(best.unsafe||best.cost>Math.max(6,.068*frames.length)){
    for(const [yaw,tilt,ceiling] of [[0,.61],[.51,.85],[-.51,.85],[0,1.295,scene.ceiling]]){
      const alternate=develop(frames,frames.map(()=>({yaw,tilt})),p,ceiling)
      const score=assessPath(scene,frames,alternate)
      if(score.cost+(score.unsafe?0:Math.max(5,.025*frames.length))<best.cost){shot=alternate;best=score}
      if(!best.unsafe&&best.cost<2)break
    }
  }
  return shot
}

/** A continuous alternate camera for the editor. Its orientation remains
 * related to the same journey, allowing a match on the moving subject. */
export function alternate(frames:Moment[],journey:FilmShot,p:Preferences,high:boolean){
  const axes=journey.frames.map(({eye,target},i)=>{
    const [x,y,z]=diff(eye,target)
    const pan=Math.atan2(x,z)
    const u=i/(journey.frames.length-1)
    const yaw=pan*(high?.52:.16)+(high?-.13:.17)+.18*p.energy*(2*u-1)
    const tilt=high?Math.max(.79,Math.atan2(y,Math.hypot(x,z))):.255
    return {yaw,tilt}
  })
  return develop(frames,axes,p)
}
