import { capacity, ml } from '../props/water-layout'
import { barFrequency } from '../physics/chime'
import { kinds, materials, type Finish, type Kind, type Part } from '../model'
import { machineFrom } from '../documents/format'
import { makePart, mechanisms, type Adjustable } from './mechanisms'

export const types = ['Tracks','Motion','Objects','Structures','Sound','Air','Water','Toys','Power','Theatre','Effects'] as const
export const actions = ['Guide a marble','Transfer motion','Start a chain','Support a track','Make sound','Connect parts','Move air','Catch a part','Show a signal','Slow down','Pull a gate','Move water','Switch on'] as const
export type Category = typeof types[number]
export type Action = typeof actions[number]
export interface Variant {
  id: string
  label: string
  values?: Partial<Pick<Part,Adjustable|'friction'|'material'|'profile'|'tune'>>
}
export interface Family {
  id: string
  kind: Kind
  name: string
  category: Category
  actions: Action[]
  tags: string[]
  summary: string
  finishes: Finish[]
  default: string
  variants: Variant[]
}

/** A saved choice is a reference. Only concrete Part values enter the machine. */
export interface Choice { family: string; variant: string; finish: Finish }
export function equal(a: Choice,b: Choice) {
  return a.family===b.family && a.variant===b.variant && a.finish===b.finish
}
export function choiceId(item: Choice) { return [item.family,item.variant,item.finish].join('/') }
export const validCode = (id: string) => typeof id==='string' && /^[a-z][a-z0-9-]{0,62}$/.test(id)
const normalize = (s:string) => s.normalize('NFKD').toLowerCase().replace(/(\d)(mm|hz|g)\b/g,'$1 $2').replace(/[^a-z0-9]+/g,' ').trim()
const mm = (x:number) => +(x*1000).toFixed(2)
export function dimensions(p:Part) {
  const d=mm(p.length), w=mm(p.width), h=mm(p.height)
  switch(p.kind) {
    case 'marble': case 'bell': return 'Ø '+d+' mm'
    case 'roller': return 'Ø '+d+' × '+w+' mm'
    case 'chime': return w+' × '+d+' mm · '+Math.round(barFrequency(p))+' Hz'
    case 'weight': return 'Ø '+d+' × '+h+' mm'
    case 'pendulum': return d+' mm arm · Ø '+w+' mm bob'
    case 'domino': return p.count+' × '+h+' mm tall · '+mm(p.spacing)+' mm apart'
    case 'ramp': return d+' × '+w+' mm · '+h+' mm drop'
    case 'lever': return d+' × '+w+' mm · '+h+' mm axle'
    case 'support': return [d,w,h].join(' × ')+' mm'
    case 'band': return d+' mm relaxed'
    case 'spur':case 'bevel':return p.tune!.input+' ∶ '+p.tune!.output+' teeth · '+h+' mm axle'
    case 'geneva':return p.tune!.slots+' slots · '+d+' mm centres'
    case 'crank':return d+' mm stroke'
    case 'rack':return p.tune!.run+' mm travel'
    case 'escapement':return p.tune!.swing+' mm pendulum'
    case 'cam':return Math.round(d*p.tune!.lift*.01)+' mm lift'
    case 'clockmotor':return p.tune!.wind+' turns · '+h+' mm axle'
    case 'ratchet':case 'flywheel':return 'Ø '+d+' mm · '+h+' mm axle'
    case 'lift':return h+' mm travel · '+p.tune!.weight+' g load'
    case 'drawbridge':return d+' mm · '+p.tune!.raise+'° up'
    case 'trapdoor':return d+' × '+w+' mm · '+p.tune!.trip+' g trip'
    case 'trolley':return d+' mm · '+p.tune!.fall+' mm drop'
    case 'disco':case 'stage':return 'Ø '+d+' mm · '+p.tune!.speed+' rpm'
    case 'curtains':case 'sign':return d+' × '+h+' mm · '+p.tune!.ohms+' Ω'
    case 'clapper':return d+' mm · '+p.tune!.raise+'° open'
    case 'spotlight':return h+' mm · '+p.tune!.focus+'° beam'
    case 'magnet':return d+' mm · '+p.tune!.field+' mT'
    case 'battery':return d+' mm · '+p.tune!.volts+' V · '+p.tune!.energy+' J'
    case 'lead':return d+' mm · Ø '+w+' mm'
    case 'motor':return 'Ø '+d+' mm · '+p.tune!.ratio+' ∶ 1'
    case 'pad':return d+' mm · '+p.tune!.press+' g trip'
    case 'lamp':return h+' mm · '+p.tune!.ohms+' Ω'
    case 'buzzer':return d+' mm · '+p.tune!.pitch+' Hz'
    case 'reed':return d+' mm · '+p.tune!.threshold+' mT'
    case 'solenoid':return d+' mm · '+p.tune!.force+' N/A'
    case 'coil':return d+' mm · '+p.tune!.strength+' mT/A'
    case 'railway':return d+' mm · '+(p.tune!.curve?p.tune!.curve+'° bend':'level')
    case 'locomotive':return d+' mm · '+p.tune!.wind+' turns'
    case 'top':return 'Ø '+d+' mm · '+p.tune!.speed+' rpm'
    case 'cradle':return '5 × Ø '+d+' mm · '+h+' mm frame'
    case 'horse':return d+' mm · '+p.tune!.lean+'° start'
    case 'duck':return d+' mm · '+p.tune!.offset+' mm offset'
    case 'penguin':return 'Ø '+d+' mm · '+p.tune!.ballast+'% ballast'
    case 'yoyo':return 'Ø '+d+' mm · '+p.tune!.drop+' mm drop'
    case 'jackbox':return d+' mm · '+p.tune!.bow+'° bow'
    case 'ladder':return '6 tiles · '+h+' mm frame'
    case 'tank':case 'wateringcan':case 'sponge':return d+' mm · '+Math.round(capacity(p)/ml)+' mL'
    case 'waterwheel':return 'Ø '+d+' mm · '+h+' mm axle'
    case 'siphon':return d+' mm · '+p.tune!.bore+' mm bore'
    case 'screw':return h+' mm lift · '+p.tune!.turns+' turns'
    case 'stopcock':case 'drain':return d+' mm · '+p.tune!.rate+' mL/s'
    case 'cork':return 'Ø '+d+' mm · '+Math.round(p.mass*1000)+' g'
    case 'gutter':return d+' mm · '+h+' mm fall'
    case 'triangle':case 'cymbal':case 'gong':case 'singingbowl':return d+' mm · '+p.tune!.pitch+' Hz'
    case 'snare':return 'Ø '+d+' mm · '+p.tune!.rate+' N/m'
    case 'castanets':return d+' mm · '+Math.round(p.mass*1000)+' g'
    case 'maraca':return d+' mm · '+p.tune!.grain+' mm travel'
    case 'tambourine':return 'Ø '+d+' mm · '+p.tune!.gap+' mm travel'
    case 'kalimba':return Math.round(p.width*1000)+' mm · '+p.tune!.pitch+' Hz'
    case 'musicbox':return d+' mm · '+p.tune!.speed+' rpm'
    case 'fan':return 'Ø '+d+' mm · '+p.tune!.speed+' rpm'
    case 'sailcart':return d+' mm · '+h+' mm mast'
    case 'parachute':return 'Ø '+d+' mm · '+p.tune!.vent+'% vent'
    case 'balloon':return 'Ø '+d+' mm · '+p.tune!.density+' kg/m³'
    case 'pingpong':return 'Ø '+d+' mm · '+Number((p.mass*1000).toFixed(2))+' g'
    case 'shutter':return d+' mm · opens to '+p.tune!.opening+'°'
    case 'whistle':return d+' mm · '+p.tune!.threshold+' m/s breath'
    case 'windsock':case 'vane':return d+' mm · '+h+' mm pivot'
    case 'glider':return Math.round(p.width*1000)+' mm span · '+p.tune!.start+' m/s'
    case 'egg':return d+' × '+h+' mm'
    case 'rollingpin':return w+' mm barrel · Ø '+d+' mm'
    case 'whisk':return d+' mm cage · Ø '+w+' mm'
    case 'mug':case 'spinner':return 'Ø '+d+' mm · '+h+' mm tall'
    case 'ladle':return 'Ø '+w+' mm bowl · '+h+' mm hook'
    case 'ice': return d+' mm cube'
    case 'toast':return w+' × '+h+' mm · '+d+' mm thick'
    case 'toaster':return w+' × '+d+' × '+h+' mm'
    case 'lid':return 'Ø '+d+' mm'
    case 'cord':return d+' mm long · Ø '+w+' mm'
    case 'drum':case 'tackle':case 'pulley':return h+' mm axle · '+d+' mm cord'
    case 'spring':case 'trampoline':case 'doorstop':return 'Ø '+d+' mm · '+h+' mm tall'
    case 'measure':return d+' mm reach'
    case 'tube': return 'Ø '+d+' mm clear · '+h+' mm tall'
    case 'funnel':return 'Ø '+d+' to '+w+' mm · '+h+' mm tall'
    case 'loop':return 'Ø '+d+' mm loop · '+h+' mm drop'
    case 'bank':return d+' mm curve · '+w+' mm wide'
    case 'pencil': return w+' mm long · '+d+' mm across'
    case 'coin': case 'tape': case 'spool': return 'Ø '+d+' × '+w+' mm'
    default: return [d,w,h].join(' × ')+' mm'
  }
}

interface Indexed {
  family: Family
  name: string
  terms: string
  presets: Map<string,{ terms:string; part:Part }>
}
export interface Match { family:Family; choice:Choice }
export interface Filter { query?:string; type?:Category; action?:Action }
function requireValid(value:unknown, message:string):asserts value {
  if (!value) throw new Error(message)
}

export class Catalog {
  private entries = new Map<string,Indexed>()
  constructor(readonly families:readonly Family[]) {
    for(const f of families) {
      requireValid(validCode(f.id) && !this.entries.has(f.id),'Invalid or duplicate family ID '+f.id)
      requireValid(kinds.includes(f.kind) && types.includes(f.category) && f.actions.length &&
        f.actions.every(a=>actions.includes(a)) && f.name.trim() && f.summary.trim() && f.tags.every(t=>t.trim()),
        'Unknown mechanism or invalid metadata for '+f.id)
      requireValid(f.finishes.length && f.finishes.every(m=>materials.includes(m) && (mechanisms[f.kind].finishes?.includes(m)??true)) &&
        new Set(f.finishes).size===f.finishes.length,'Invalid finishes for '+f.id)
      const presets:Indexed['presets']=new Map()
      for (const variant of f.variants) {
        const {id,label,values}=variant
        requireValid(validCode(id) && !presets.has(id) && label.trim(),'Invalid or duplicate preset '+f.id+'/'+id)
        const caps = mechanisms[f.kind]
        const allowed = new Set<string>([...caps.fields,'friction','bounce','material'])
        if (caps.parameters)allowed.add('tune')
        if (f.kind==='ramp') allowed.add('profile')
        requireValid(Object.keys(values??{}).every(k=>allowed.has(k)),'Unsupported parameter for '+f.id+'/'+id)
        const basis=makePart(f.kind,'sample')
        const part={...basis,...values}
        if(values?.tune){
          requireValid(caps.parameters && Object.keys(values.tune).every(k=>Object.hasOwn(caps.parameters!,k)),
            'Unsupported setting for '+f.id+'/'+id)
          part.tune={...basis.tune,...values.tune}
        }
        requireValid(f.finishes.includes(part.material),'Missing finish for '+f.id+'/'+id)
        machineFrom({version:1,space:'table',name:'Sample',views:[],duration:1,parts:[part]})
        requireValid(part.count<=1 || part.spacing>=part.length,'Overlapping tiles in '+id)
        const terms=normalize([label,id,dimensions(part),part.material].join(' '))
        presets.set(id,{part,terms})
      }
      requireValid(presets.has(f.default),'Missing default preset for '+f.id)
      const terms=normalize([f.id,f.name,f.category,...f.actions,...f.tags,...f.finishes].join(' '))
      this.entries.set(f.id,{family:f,name:normalize(f.name),terms,presets})
    }
  }
  get(id:string) { return this.entries.get(id)?.family }
  choose(family:string,variant?:string,finish?:Finish):Choice {
    const entry=this.entries.get(family)
    const id=variant??entry?.family.default
    const base=entry && id && entry.presets.get(id)
    requireValid(entry && id && base && (!finish || entry.family.finishes.includes(finish)),'Unavailable part '+family+'/'+id)
    return {family,variant:id,finish:finish??base.part.material}
  }
  has(c:Choice) {
    const entry=this.entries.get(c.family)
    return !!entry && entry.presets.has(c.variant) && entry.family.finishes.includes(c.finish)
  }
  sample(c:Choice):Part {
    const template=this.entries.get(c.family)?.presets.get(c.variant)?.part
    requireValid(template && this.has(c),'This part or finish is unavailable.')
    return {...template,pos:[0,0,0],material:c.finish,
      ...(template.tune ? {tune:{...template.tune}} : {}),...(template.ends ? {ends:[null,null] as [null,null]} : {})}
  }
  /** The everyday shelf can adapt mass, diameter or material at a connection.
   * Keep the corresponding preset in Recent when there is a matching recipe. */
  placedChoice(source:Choice,part:Part):Choice {
    const entry=this.entries.get(source.family)
    if (!entry || !entry.family.finishes.includes(part.material)) return source
    const fields=mechanisms[part.kind].fields
    for (const [id,p] of entry.presets) {
      if (fields.every(k=>p.part[k]===part[k]) && p.part.profile===part.profile &&
        Object.keys(p.part.tune??{}).every(k=>p.part.tune![k]===part.tune?.[k]))
        return this.choose(source.family,id,part.material)
    }
    return {...source,finish:part.material}
  }
  /** One result per family. A size or preset search selects the matching variant. */
  search({query='',type,action}:Filter={}, saved?:readonly Choice[]):Match[] {
    const q=normalize(query)
    const words=q ? q.split(' ') : []
    const exact:Match[]=[],preset:Match[]=[],prefix:Match[]=[],other:Match[]=[]
    const candidates=saved ?? this.families
    for (const candidate of candidates) {
      const stored='family' in candidate ? candidate : undefined
      if (stored && !this.has(stored)) continue
      const entry=this.entries.get('family' in candidate ? candidate.family : candidate.id)!
      const f=entry.family
      if ((type && f.category!==type) || (action && !f.actions.includes(action))) continue
      const extra=words.filter(w=>!entry.terms.includes(w))
      let variant=stored?.variant ?? f.default
      if (extra.length) {
        let found=false
        for (const [id,p] of entry.presets) {
          if ((!stored || id===stored.variant) && extra.every(w=>p.terms.includes(w))) {
            variant=id
            found=true
            break
          }
        }
        if (!found) continue
      }
      const finish=f.finishes.find(m=>words.includes(m))
      if (finish && stored && stored.finish!==finish) continue
      const choice=stored ?? this.choose(f.id,variant,finish)
      // An exact stock preset (e.g. Block) outranks an unrelated family
      // prefix (Block and tackle). A full family name still wins outright.
      const list=entry.name===q ? exact : f.default===q && variant===q ? preset : entry.name.startsWith(q) ? prefix : other
      list.push({family:f,choice})
    }
    return exact.concat(preset,prefix,other)
  }
}
