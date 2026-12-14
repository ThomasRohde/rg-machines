import type { BodySpec, Finish, Kind, Part } from '../model.ts'
import { props } from '../props/registry.ts'
import { records } from '../props/spec.ts'

export type Adjustable = 'length'|'width'|'height'|'angle'|'pivot'|'mass'|'count'|'spacing'|'bend'|'bounce'
export interface Mechanism {
  motion: BodySpec['motion']
  movingBodies?: number
  fields: Adjustable[]
  labels?: Partial<Record<Adjustable,string>>
  rolls?: boolean
  voice?: 'bell'|'chime'
  finishes?:Finish[]
  bounds?:Partial<Record<Adjustable,[number,number]>>
  link?:boolean
  parameters?:Record<string,Parameter>
  signal?:string
}
export interface Parameter {label:string; unit:string; min:number; max:number; step:number; value:number}

// The first two controls also appear in Quick adjustments. Keep the simulation
// dependent only on physical capabilities, never on a search index or browser.
export const mechanisms: Record<Kind, Mechanism> = {
  ...props,
  marble: {motion:'dynamic', fields:['length','mass'], labels:{length:'Diameter'}, rolls:true},
  ramp: {motion:'fixed', fields:['length','height','bend','width'], labels:{height:'Drop'}},
  domino: {motion:'dynamic', fields:['count','spacing','height','width','length','mass'], labels:{length:'Thickness'}},
  lever: {motion:'hinge', fields:['length','pivot','angle','height','width','mass'], labels:{height:'Axle height'}},
  weight: {motion:'dynamic', fields:['length','height','mass'], labels:{length:'Diameter'}},
  pendulum: {motion:'hinge', fields:['length','angle','height','width','mass'],
    labels:{angle:'Swing',height:'Axle height',width:'Bob diameter'}},
  bell: {motion:'fixed', fields:['length','bounce'], labels:{length:'Diameter'}, voice:'bell'},
  roller: {motion:'dynamic', fields:['length','width','mass'], labels:{length:'Diameter',width:'Roller width'}, rolls:true},
  chime: {motion:'fixed', fields:['width','height','length'], labels:{width:'Bar span',height:'Height',length:'Face width'},
    voice:'chime', finishes:['brass','steel']},
  support: {motion:'fixed', fields:['length','height','width']},
}

/** Geometry in metres. The same parts feed the renderer, picker, physics and export. */
const defaults: Record<Kind, Partial<Part>> = {
  ...records(props,s=>s.defaults),
  marble: {name: 'Marble', length: 0.036, mass: 0.060, friction: 0.27, bounce: 0.24, material: 'glass'},
  ramp: {name: 'Ramp', length: 0.38, width: 0.062, height: 0.13, bend: 0.04, friction: 0.37},
  domino: {name: 'Dominoes', length: 0.012, width: 0.036, height: 0.072, mass: 0.032, friction: 0.54, material: 'ivory', count: 8},
  lever: {name: 'Lever', length: 0.18, height: 0.036, width: 0.036, mass: 0.036, friction: 0.4},
  weight: {name: 'Weight', length: 0.028, height: 0.036, mass: 0.18, material: 'brass', friction: 0.36},
  pendulum: {name: 'Pendulum', length: 0.145, height: 0.196, width: 0.032, mass: 0.036, material: 'brass', friction: 0.35, bounce: 0.38},
  bell: {name: 'Bell', length: 0.126, material: 'brass', bounce: 0.34},
  roller: {name:'Roller',length:.04,width:.036,material:'maple',mass:.031,friction:.46,bounce:.09},
  chime: {name:'Chime bar',length:.032,height:.028,width:.14,material:'brass',friction:.31,bounce:.39},
  support: {name: 'Support', length: 0.24, height: 0.08, width: 0.10, material: 'walnut'},
}

export function makePart(kind: Kind, id: string): Part {
  return {
    id, kind, name: '', pos: [0,0,0], yaw: 0, angle: 0, material: 'maple',
    length: 0.05, height: 0.05, width: 0.05, mass: 0.05, friction: 0.48,
    bounce: 0.06, count: 1, spacing: 0.034, pivot: 0.5, bend: 0,
    ...defaults[kind],
    // New parts have independent physical settings and attachment slots.
    ...(defaults[kind].tune?{tune:{...defaults[kind].tune}}:{}),
    ...(defaults[kind].ends?{ends:structuredClone(defaults[kind].ends!)}:{}),
  }
}
