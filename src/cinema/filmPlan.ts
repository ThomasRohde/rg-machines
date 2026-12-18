import type { Timing, CameraPose } from '../direction/types.ts'
import type { Take, View } from '../model.ts'
import type { CameraChoice } from '../workshop.ts'
import { directorTrack, interpolateView, type CameraShot } from './director.ts'

export const aspect = 16/9
export const speeds = [.25,.5,.75,1,1.5,2] as const
export interface Choices {
  camera: CameraChoice
  speed: number
  scenery: boolean
  muted: boolean
}
export type FilmShot = Omit<CameraShot,'frames'> & {
  frames: (CameraShot['frames'][number] & {focus:number; fov?:number})[]
}

export function frameCount(duration:number, fps:number, speed:number) {
  return Math.ceil(duration*fps/speed)
}

export function viewAt(shots:FilmShot[], t:number) {
  const cut = shots.findLast(s=>t>=s.t) ?? shots[0]
  const view=interpolateView(cut,cut,t)
  if (cut.frames[0].fov!==undefined) view.fov=poseAt(cut,t).fov
  return view
}

export function poseAt(cut:FilmShot,t:number):CameraPose {
  const {frames}=cut
  const u=Math.min(1,Math.max(0,(t-cut.t)/(cut.end-cut.t)))*(frames.length-1)
  const i=Math.floor(u),a=frames[i],b=frames[i+1]??a
  const f=a.fov??cut.fov
  return {...interpolateView(cut,cut,t),focus:a.focus+(b.focus-a.focus)*(u-i),
    fov:f+((b.fov??cut.fov)-f)*(u-i)}

}

/** Resolve the cut list from the preview before selecting higher-rate poses. */
export function filmPlan(take:Take, choices:Choices, stationary?:View) {
  const {camera} = choices
  let cuts: CameraShot[]
  if (camera==='Director') cuts=directorTrack(take,aspect)
  else {
    if (!stationary) throw new Error('Missing '+camera+' camera.')
    cuts=[{t:0,end:take.duration,label:camera,fov:stationary.fov,frames:[stationary]}]
  }
  const shots:FilmShot[] = cuts.map(({t,end,label,fov,frames})=>({
    t,end,label,fov,frames:frames.map(({eye,target})=>({
      eye,target,focus:Math.hypot(...eye.map((value,i)=>value-target[i])),
    })),
  }))
  return {...choices,shots,view:(time:number)=>viewAt(shots,time)}
}

export type FilmPlan = ReturnType<typeof filmPlan> & {timing?:Timing}
