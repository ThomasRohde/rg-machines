import type { Direction, Edit, Range, Setup } from '../../direction/types'
import type { Workshop } from '../../workshop'

export type Tab = 'Shot'|'Camera'|'Timing'|'Film'
export const tabs:Tab[]=['Shot','Camera','Timing','Film']
export const fps=60

/** The playhead, selection and loop are in film seconds. The source clock
 * never drives UI stepping. The same source event may occur several times. */
export interface Desk {
  s:Workshop
  d:Direction
  t:number
  takeTime:number
  index:number
  shot:Setup
  range:Range
  selection?:Range
  seek:(time:number)=>void
  select:(range?:Range)=>void
  edit:(...changes:Edit[])=>boolean
  tab:Tab
  openTab:(tab:Tab)=>void
  dual:boolean
  setDual:(dual:boolean)=>void
  alternatives:()=>void
  compare:()=>void
  review:()=>void
  loop:()=>void
  mark:(edge:'start'|'end')=>void
}

export function shotAt(d:Direction,t:number){
  return Math.max(0,d.setups.findLastIndex(shot=>t>=shot.t))
}
export function locked(d:Direction,r:Range){
  return d.setups.some(shot=>shot.locked&&shot.end>r.start&&shot.t<r.end)
}
export function keyAt(shot:Setup,t:number){
  return shot.keys.find(key=>Math.abs(key.at+shot.t-t)<1e-7)
}
/** A resolved film samples between authored keys. Editing another axis of a
 * key must keep the original coordinates, including between film frames. */
export function editablePose(s:Workshop,t:number){
  const st=s.studio
  const shot=st.current.setups[shotAt(st.current,t)]
  const k=keyAt(shot,t),p=st.pose(t)
  return {eye:k?.eye??p.eye,target:k?.target??p.target,fov:k?.fov??p.fov,focus:k?.focus??p.focus}
}
export function shotTitle(d:Direction,i:number){
  const shot=d.setups[i]
  return shot.label==='One Take'&&d.setups.length>1?'Shot '+(i+1):shot.label
}
export function previousFrame(t:number){
  return Math.max(0,(Math.ceil(t*fps-1e-7)-1)/fps)
}
export function nextFrame(t:number){
  return (Math.floor(t*fps+1e-7)+1)/fps
}
export function splitHere({edit,t}:Desk) {
  edit({op:'split',at:t})
}
export function setKey({s,t,edit}:Desk){
  edit({op:'key',at:t,key:editablePose(s,t)})
}
export const atPercent=(time:number,duration:number)=>time/duration*100+'%'
export function fmt(x:number,digits=2){return +x.toFixed(digits)}
