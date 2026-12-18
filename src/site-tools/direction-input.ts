import { behaviours, styles, type Edit, type Key } from '../direction/types'
import { ensure } from '../direction/time'
import { boolean, choice, list, number, object, partId, string, takeId, type Input } from './inputs'
import { metres, vector } from './parts'

const film=number(0,240)
const directionId=string(100,'A directionId in rg_inspect_direction. Defaults to the pending edit, then the active direction.')
const revision=string(80,'Current temporary direction revision. Read again after each edit.')
const name=string(80,'Name for this cut of the film.')
const fraction=number(0,1)
const preferences=object({},{pace:fraction,energy:fraction,intimacy:fraction,slow:fraction,cuts:fraction})
const range=object({start:film,end:film})
const style=choice(styles)
const behaviour=choice(behaviours)
const at=film
const specs={
  split:object({op:choice(['split']),at}),
  merge:object({op:choice(['merge']),at}),
  move:object({op:choice(['move']),at,to:film}),
  lock:object({op:choice(['lock']),range,locked:boolean}),
  key:object({op:choice(['key']),at},{eyeMm:vector,targetMm:vector,fovDegrees:number(2,120),
    focusMm:number(.1,60000),ease:choice(['smooth','linear','in','out'])}),
  removeKey:object({op:choice(['removeKey']),at}),
  behaviour:object({op:choice(['behaviour']),range,behaviour},{subject:partId,receiver:partId}),
  speed:object({op:choice(['speed']),range,speed:number(.1,2),ramp:number(0,60)}),
  hold:object({op:choice(['hold']),at,seconds:number(.1,10)}),
  replay:object({op:choice(['replay']),range,behaviour}),
  sound:object({op:choice(['sound']),sound:choice(['Natural','Physical'])}),
  rename:object({op:choice(['rename']),name}),
}
const edit:Input<Edit>={
  schema:{oneOf:Object.values(specs).map(s=>s.schema),description:'Edits run in order. All at and range values are seconds on the current film. Move and merge identify the cut by the start of the right shot. The ramp is measured in recorded seconds inside each end. XYZ is in mm, Y up.'},
  read(value,path){
    const op=(value as {op:unknown}|null)?.op
    ensure(typeof op==='string'&&Object.hasOwn(specs,op),'Each edit needs a valid op.')
    const row=specs[op as keyof typeof specs].read(value,path)
    if(row.op!=='key')return row
    const key:Omit<Key,'at'>={}
    if(row.eyeMm)key.eye=metres(row.eyeMm)
    if(row.targetMm)key.target=metres(row.targetMm)
    if(row.fovDegrees!==undefined)key.fov=row.fovDegrees
    if(row.focusMm!==undefined)key.focus=row.focusMm/1000
    ensure(Object.keys(key).length,'Set eyeMm, targetMm, fovDegrees or focusMm on the key.')
    if(row.ease)key.ease=row.ease
    return {op:'key',at:row.at,key}
  },
}
export const inspectDirection=object({takeId},{directionId,compareTo:directionId,offset:number(0,32768,true),at,
  section:choice(['summary','actions','shots','keys','timing'])})
export const createDirection=object({takeId,name},{style,preferences,duplicate:directionId,revision})
export const editDirectionInput=object({takeId,revision},{edits:list(edit,32),regenerate:range,style,preferences,alternative:number(1,3,true),range})
export const reviewDirection=object({takeId,mode:choice(['audit','storyboard','transition','clip','alternatives','close'])},
  {directionId,range,times:list(film,12,true),at,includeMedia:boolean})
export const proposeDirection=object({takeId,revision,note:string(800,'Creative choices and any remaining caveats for the viewer.')})
