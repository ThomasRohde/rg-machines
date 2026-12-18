import type { View, V3 } from '../model.ts'
import type { FilmShot } from '../cinema/filmPlan.ts'

export const styles = ['One Take','Cinematic','Documentary','Spectacular'] as const
export type Style = typeof styles[number]
export const behaviours = ['Follow','Lead','Await','Reveal','Handoff','Orbit','Hold','Pullback'] as const
export type Behaviour = typeof behaviours[number]
export type SoundMode = 'Natural'|'Physical'
/** All preferences range from zero to one. Pace .5 is neutral. */
export interface Preferences { pace:number; energy:number; intimacy:number; slow:number; cuts:number }
export const defaults:Preferences={pace:.5,energy:.5,intimacy:.5,slow:.65,cuts:.5}

/** Resolved piecewise linear map. Contiguous film seconds. Take jumps only at cuts. */
export interface Span { start:number; end:number; from:number; to:number }
export interface Timing { duration:number; spans:Span[]; sound:SoundMode }
export interface Action {
  t:number; end:number; label:string; subject:string; receiver?:string
  event?:number; importance:number; reason:string; companions?:string[]
}
export interface Finding {
  t:number; end:number; kind:string; message:string; severity:'warning'|'info'
}
export interface Automatic { timing:Timing; shots:FilmShot[]; actions:Action[]; findings:Finding[] }
export type CameraPose = View & {focus:number}
export type Ease = 'smooth'|'linear'|'in'|'out'
/** Explicit overrides use local seconds from the start of their shot. */
export interface Key { at:number; eye?:V3; target?:V3; fov?:number; focus?:number; ease?:Ease }
/** A trimmed curve still needs its outside neighbours. Store only the nearest
 * knot on either side of each channel, with times measured out from that
 * edge. They keep easing independent of cuts and are never editable keys. */
export type Control=Key & {origin:CameraPose}
export type Continuation=Partial<Record<keyof CameraPose,{
  lead:number; tail:number; before?:Control; after?:Control
}>>
export interface Setup {
  t:number; end:number; label:string; locked:boolean; manual:boolean
  behaviour?:Behaviour; subject?:string; receiver?:string; keys:Key[]
  continuation?:Continuation
  /** Frozen automatic scaffold. Intentionally stored so reopening never reruns a planner. */
  base:FilmShot
}
export interface Direction {
  version:1; id:string; name:string; style:Style; preferences:Preferences
  timing:Timing; setups:Setup[]; actions:Action[]; findings:Finding[]
}
export interface Range { start:number; end:number }
export type Edit =
  | {op:'split'; at:number}
  | {op:'merge'; at:number}
  | {op:'move'; at:number; to:number}
  | {op:'lock'; range:Range; locked:boolean}
  | {op:'key'; at:number; key:Omit<Key,'at'>}
  | {op:'removeKey'; at:number}
  | {op:'behaviour'; range:Range; behaviour:Behaviour; subject?:string; receiver?:string}
  | {op:'speed'; range:Range; speed:number; ramp:number}
  | {op:'hold'; at:number; seconds:number}
  | {op:'replay'; range:Range; behaviour:Behaviour}
  | {op:'sound'; sound:SoundMode}
  | {op:'rename'; name:string}
