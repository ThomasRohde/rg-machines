import type { Take, View } from '../model.ts'
import { distance } from '../cinema/timeline.ts'
import { project } from '../cinema/framing.ts'
import { poseAt, aspect, type FilmShot } from '../cinema/filmPlan.ts'
import { diff, unit } from '../props/skin.ts'
import type { Finding, Timing } from './types.ts'
import { performancePath } from './planner-path.ts'
import { sceneFor } from './planner-scene.ts'
import { takeAt } from './time.ts'

export function turn(a:View,b:View) {
  return 2*Math.asin(Math.min(1,distance(unit(diff(a.eye,a.target)),unit(diff(b.eye,b.target)))*.5))
}

/** Inspect the resolved, retimed edit. Camera travel and sight lines use
 * different geometry tests, and a real subject reversal is not a cut. */
export function diagnose(take:Take,timing:Timing,shots:FilmShot[]):Finding[]{
  const scene=sceneFor(take),path=performancePath(take)
  const findings:Finding[]=[],latest=new Map<string,Finding>()
  const push=(kind:string,t:number,message:string,severity:Finding['severity']='warning',end=t)=>{
    const last=latest.get(kind)
    if(last&&t-last.end<=.062){last.end=Math.max(end,last.end);return}
    const note={kind,t,end,message,severity}
    findings.push(note)
    latest.set(kind,note)
  }
  for(const [index,shot] of shots.entries()){
    const length=shot.end-shot.t
    if(length<.35&&shots.length>1)push('Rhythm',shot.t,'This shot lasts '+length.toFixed(2)+' s. Merge it with the arrival or hold it longer.','info',shot.end)
    const previous=shots[index-1]
    if(previous){
      const a=poseAt(previous,previous.end),b=poseAt(shot,shot.t)
      const before=takeAt(timing,Math.max(0,shot.t-1e-7)),after=takeAt(timing,shot.t)
      const left=path(before).focus,right=path(after).focus
      const p=project(a,left.p,aspect),q=project(b,right.p,aspect)
      const angle=turn(a,b)*180/Math.PI
      const relative=left.subject===right.subject?1:left.radius/Math.max(.001,right.radius)
      if(angle>59||Math.hypot(p.x-q.x,p.y-q.y)>.36||Math.abs(Math.log(p.scale/q.scale*relative))>.98)
        push('Continuity',shot.t,'View changes by '+angle.toFixed(0)+'° at this cut. Compare the outgoing and incoming framing or try a longer lead-in.','info')
    }
    // Visit every key and every half interval, including sparse user tracks.
    const segments=Math.max(1,shot.frames.length-1)
    const n=segments*Math.max(2,Math.ceil(length*60/segments))
    let prior=poseAt(shot,shot.t),prevTime=takeAt(timing,shot.t)
    let prev=path(prevTime).focus,last=project(prior,prev.p,aspect)
    const dt=length/n
    for(let i=0;i<=n;i++){
      const t=i===n?shot.end:shot.t+i*dt
      const time=takeAt(timing,i===n&&shot.end<timing.duration?Math.max(shot.t,t-1e-8):t)
      const {focus,beat}=path(time),view=poseAt(shot,t)
      const q=project(view,focus.p,aspect)
      if(scene.collision(prior.eye,view.eye,prevTime,time))
        push('Clearance',t,'The lens crosses a moving part, a fixed surface or the edge of the set. Raise the camera or choose a wider angle.')
      if(q.scale<=0||q.x<.032||q.x>.968||q.y<.04||q.y>.96)
        push('Framing',t,'The action reaches the frame edge. Widen the shot or aim towards the next mechanism earlier.')
      else if(scene.occluded(view.eye,focus,time)||beat.threshold?.occludes(time,focus.p,view.eye))
        push('Visibility',t,'The centre of the subject passes behind geometry. Try an elevated angle or a Cinematic cut to the receiver.')
      else if(q.scale*focus.radius<.008)
        push('Scale',t,'The active mechanism is small in this view. Try a closer angle or split the approach from the handoff.','info')
      if(i){
        const degrees=turn(prior,view)*180/(Math.PI*dt)
        if(degrees>89)push('Camera motion',t,'Camera turns at '+degrees.toFixed(0)+'°/s. Spread the move across more time.')
        const speed=Math.hypot(q.x-last.x,q.y-last.y)/dt
        if(focus.subject===prev.subject&&speed>1.65&&q.scale>0&&last.scale>0)
          push('Screen motion',t,'Fast action crosses the frame. Lead it sooner or slow the passage.','info')
      }
      prior=view
      prevTime=time
      prev=focus
      last=q
    }
  }
  // An individual contact can hide a centre point for one or two samples.
  // Report sustained loss of action and all clearance or camera failures.
  return findings.filter(f=>!['Visibility','Screen motion','Framing','Scale'].includes(f.kind)||
    f.end-f.t>=(f.kind==='Scale'?.4:.145)).slice(0,64)
}
