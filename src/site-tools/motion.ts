import { Quaternion } from 'three/webgpu'
import type { Q4, Take, V3 } from '../model'
import { playbackPoses } from '../documents/recording'
import { between } from '../props/skin'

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
