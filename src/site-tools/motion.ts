import { Quaternion } from 'three/webgpu'
import type { Q4, Take, V3 } from '../model'
import { playbackPoses } from '../documents/recording'
import { add, between, diff, rotated, times } from '../props/skin'
import { position } from './report'

/** Pose access shares the replay's dense track when available. Never expose a buffer. */
export function track(take:Take,partId:string,bodyId?:string) {
  const view=playbackPoses(take)
  const keys=view.keys.filter(key=>key.startsWith(partId+':'))
  const key=bodyId??(keys.length===1?keys[0]:undefined)
  if(!key||!keys.includes(key)) throw new Error(keys.length?
    'Choose a moving bodyId for '+partId+' from '+keys.slice(0,16).join(', ')+'. Use rg_describe_part for its layout.':
    'No recorded motion for '+partId+'. Inspect its authored position with rg_measure.')
  const stride=view.keys.length*7
  const base=view.keys.indexOf(key)*7
  const count=view.samples.length/stride
  function frame(index:number) {
    const i=base+index*stride,s=view.samples
    return {pos:[s[i],s[i+1],s[i+2]] as V3,rot:[s[i+3],s[i+4],s[i+5],s[i+6]] as Q4}
  }
  function at(seconds:number) {
    if(!Number.isFinite(seconds)||seconds<0||seconds>take.duration)throw new Error('Choose a time from 0 to '+take.duration+' s.')
    const tick=Math.min(count-1,seconds*view.fps),index=Math.floor(tick),f=tick-index
    const a=frame(index)
    if(f<1e-8)return a
    const b=frame(index+1)
    return {pos:between(a.pos,b.pos,f),rot:new Quaternion(...a.rot).slerp(new Quaternion(...b.rot),f).toArray() as Q4}
  }
  return {key,frame,at,count,fps:view.fps}
}

type Path=ReturnType<typeof track>
export const rounded=(n:number)=>+n.toFixed(6)

export function rates(path:Path,t:number) {
  const end=(path.count-1)/path.fps
  const i=Math.max(0,Math.min(end,t)-.5/path.fps),j=Math.min(end,t+.5/path.fps)
  if(j<=i)return
  const a=path.at(i),b=path.at(j)
  const q=new Quaternion(...b.rot).multiply(new Quaternion(...a.rot).invert()).normalize()
  const n=Math.hypot(q.x,q.y,q.z)
  const k=n<1e-10?0:(q.w<0?-1:1)*2*Math.atan2(n,Math.abs(q.w))/(n*(j-i))
  return {velocityMmPerSecond:position(times(diff(b.pos,a.pos),1/(j-i))),
    angularRadPerSecond:[q.x,q.y,q.z].map(x=>rounded(x*k)),differenceWindowSeconds:[i,j]}
}

export function interval(take:Pick<Take,'duration'>,start=0,end=take.duration) {
  if(!(0<=start && start<end && end<=take.duration))throw new Error('Choose increasing times from 0 to '+take.duration+' s.')
  return {start,end}
}

/** Measure all recorded frames within the window, including both interpolated endpoints. */
export function trajectory(path:Path,start:number,end:number,samples=9,local:V3=[0,0,0],crossingYmm?:number) {
  const point=(pose:{pos:V3;rot:Q4})=>add(pose.pos,rotated(local,pose.rot))
  const first=point(path.at(start)),min=[...first] as V3,max=[...first] as V3
  let last=first,length=0,peak=0,peakTime=start,top=start,lastTime=start
  let crossing:object|null=null
  function visit(t:number,p:V3) {
    length+=Math.hypot(...diff(p,last))
    const offset=Math.hypot(...diff(p,first))
    if(offset>peak){peak=offset;peakTime=t}
    if(p[1]>max[1])top=t
    for(let i=0;i<3;i++){min[i]=Math.min(p[i],min[i]);max[i]=Math.max(p[i],max[i])}
    if(crossingYmm!==undefined && !crossing && last[1]*1000<crossingYmm && p[1]*1000>=crossingYmm) {
      const f=(crossingYmm/1000-last[1])/(p[1]-last[1])
      crossing={bracketSeconds:[lastTime,t],interpolatedSeconds:lastTime+f*(t-lastTime)}
    }
    last=p
    lastTime=t
  }
  for(let i=Math.floor(start*path.fps)+1;i<path.count&&i/path.fps<end;i++)visit(i/path.fps,point(path.frame(i)))
  visit(end,point(path.at(end)))
  return {bodyId:path.key,fromSeconds:start,toSeconds:end,localMm:position(local),sampleHz:path.fps,
    travelMm:rounded(length*1000),displacementMm:position(diff(last,first)),maxDisplacementMm:rounded(peak*1000),
    maxDisplacementSeconds:peakTime,highestSeconds:top,minMm:position(min),maxMm:position(max),
    ...(crossingYmm!==undefined&&{crossingYmm,firstUpwardCrossing:crossing}),
    points:Array.from({length:samples},(_,i)=>{
      const t=i===samples-1?end:start+(end-start)*i/(samples-1)
      return {timeSeconds:t,positionMm:position(point(path.at(t)))}
    })}
}
