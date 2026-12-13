import { Vector3 } from 'three/webgpu'
import type { Part } from '../model'
import type { Stage } from './stage'
import { bounds } from '../documents/placement'

const axes = [new Vector3(1,0,0), new Vector3(0,1,0), new Vector3(0,0,1)]
const project = (stage:Stage,p:Vector3) => {
  const v=p.clone().project(stage.camera)
  return {x:(1+v.x)*stage.width/2, y:(1-v.y)*stage.height/2, visible:v.z>-1 && v.z<=1 && Math.abs(v.x)<1 && Math.abs(v.y)<1}
}

export interface AxisDrag { index:number; x:number; y:number; metresPerPixel:number }

/** Project axes through the actual working point. The target stays 30 CSS px at any zoom. */
export function handles(stage: Stage, parts: Part[]) {
  const center=bounds(parts).getCenter(new Vector3())
  const origin=project(stage,center)
  const scale=2*center.distanceTo(stage.camera.position)*Math.tan(stage.camera.fov*Math.PI/360)/stage.height
  const drags:AxisDrag[]=[]
  for(const [index,vector] of axes.entries()) {
    const p=project(stage,center.clone().addScaledVector(vector,scale))
    const dx=p.x-origin.x,dy=p.y-origin.y
    const length=Math.hypot(dx,dy)
    let x=dx/length,y=dy/length
    // An end-on axis has no well-defined direction. Keep it reachable with
    // a diagonal handle, without magnifying tiny pointer movements.
    if(length<.075) { x=-.7071; y=.7071 }
    for (const other of drags) {
      if(x*other.x+y*other.y>.87) {
        const angle=Math.atan2(y,x)+(other.x*y-other.y*x>0?.64:-.64)
        x=Math.cos(angle)
        y=Math.sin(angle)
      }
    }
    drags.push({index,x,y,metresPerPixel:scale/Math.max(.4,length)})
  }
  return {origin,drags}
}

export function paintHandles(stage:Stage, parts:Part[]) {
  const host=stage.host.querySelector<HTMLElement>('[data-handles]')
  if (!host) return
  const {origin,drags}=handles(stage,parts)
  host.style.visibility=origin.visible?'visible':'hidden'
  if (!origin.visible) return
  host.style.transform='translate('+origin.x+'px,'+origin.y+'px)'
  const radius=stage.width<650 ? 56 : 75
  for(const axis of drags) {
    const spoke=host.querySelector<HTMLElement>('[data-axis="'+axis.index+'"]')
    if(!spoke) continue
    const {x,y}=axis
    spoke.style.transform='translate('+x*radius+'px,'+y*radius+'px)'
    const line=spoke.previousElementSibling as HTMLElement
    line.style.width=radius+'px'
    line.style.transform='rotate('+Math.atan2(y,x)+'rad)'
  }
}
