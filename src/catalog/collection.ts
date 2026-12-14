import { materials } from '../model'
import { choiceId, equal, validCode, type Choice, type Filter } from './catalog'

export interface Kit { id:string; name:string; items:Choice[] }
export type Section = 'All parts' | 'Favorites' | 'Recent' | 'Tray'
interface Preferences {
  version:1
  favorites:Choice[]
  recent:Choice[]
  trays: Record<string, Choice[]>
  sets:Kit[]
  dock:boolean
  height:number
  dense:boolean
}
export const storageKey='rg.parts.1'
const maxItems=128
const maxSets=48
const projectKey=(id:string)=>typeof id==='string' && /^[a-z0-9_-]{1,72}$/i.test(id) &&
  !Object.hasOwn(Object.prototype,id)
function choices(value:unknown,limit=maxItems): value is Choice[] {
  return Array.isArray(value) && value.length<=limit && value.every(c=>c && validCode(c.family) &&
    validCode(c.variant) && materials.includes(c.finish)) && new Set(value.map(choiceId)).size===value.length
}
function validName(n:unknown):n is string {
  return typeof n==='string' && !!n.trim() && n.length<=48 && !/[\x00-\x1f]/.test(n)
}

// Retain well-formed references to retired parts. The UI can mark them as
// unavailable and let the builder remove them. Never guess a replacement.
export function readPreferences(raw:string):Preferences {
  if (raw.length>2_000_000) throw Error('Parts preferences exceed the size limit.')
  const p:Preferences=JSON.parse(raw)
  if (p?.version!==1 || !choices(p.favorites) || !choices(p.recent,24) ||
    !p.trays || typeof p.trays!=='object' || Array.isArray(p.trays) || Object.keys(p.trays).length>64 ||
    Object.entries(p.trays).some(([id,items])=>!projectKey(id) || !choices(items)) ||
    !Array.isArray(p.sets) || p.sets.length>maxSets ||
    p.sets.some(s=>!s || !projectKey(s.id) || !validName(s.name) || !choices(s.items) || !s.items.length) ||
    new Set(p.sets.map(s=>s.id)).size!==p.sets.length ||
    typeof p.dock!=='boolean' || typeof p.dense!=='boolean' || !Number.isFinite(p.height) ||
    p.height<30 || p.height>75) throw Error('Unrecognized parts library settings.')
  return p
}

export class Collection {
  data:Preferences={version:1,favorites:[],recent:[],sets:[],trays:{},dock:false,dense:false,height:46}
  private store?: Pick<Storage,'getItem'|'setItem'>
  warning=''
  project='table'
  expanded=false
  saveTray=false
  section:Section='All parts'
  filter:Filter={}
  byAction=false
  fitsTo?:string
  selected?:Choice
  anchor?:{index:number;offset:number}
  compact:'Essentials'|'Favorites'|'Tray'='Essentials'
  restore(storage:()=>Pick<Storage,'getItem'|'setItem'>) {
    try {
      const store=storage()
      const raw=store.getItem(storageKey)
      if (raw!==null) this.data=readPreferences(raw)
      this.store=store
    } catch {
      this.warning='Parts settings could not be read. Changes to sets and favorites will last for this session only.'
    }
  }
  save() {
    try {
      const raw=JSON.stringify(this.data)
      if (raw.length>2_000_000) throw Error()
      this.store?.setItem(storageKey,raw)
    } catch {
      this.warning='Storage is full or unavailable. New parts settings are only in this session.'
    }
  }
  useProject(key:string,copy=false) {
    const items=this.tray
    this.project=projectKey(key) ? key : crypto.randomUUID()
    if (copy && items.length) this.fill(items)
    this.compact='Essentials'
    this.expanded=false
    this.reset()
  }
  reset(section:Section='All parts') {
    this.filter={}
    this.fitsTo=undefined
    this.section=section
    this.selected=undefined
    this.anchor=undefined
  }
  get tray() { return this.data.trays[this.project] ?? [] }
  get saved() {
    return this.section==='Tray' ? this.tray : this.section==='Favorites' ? this.data.favorites : this.section==='Recent' ? this.data.recent : undefined
  }
  get compactChoices() {
    return this.compact==='Favorites' ? this.data.favorites : this.compact==='Tray' ? this.tray : undefined
  }
  remember(item:Choice) {
    this.data.recent=[item,...this.data.recent.filter(c=>c.family!==item.family)].slice(0,24)
    this.save()
  }
  favorite(item:Choice) {
    const other=this.data.favorites.filter(c=>c.family!==item.family)
    if (!this.data.favorites.some(c=>equal(c,item))) {
      if (other.length>=maxItems) throw Error('Remove a favorite to make room.')
      other.push(item)
    }
    this.data.favorites=other
    this.save()
  }
  fill(items:Choice[]) {
    if (!choices(items)) throw Error('A tray holds up to '+maxItems+' distinct parts.')
    const trays=this.data.trays
    delete trays[this.project]
    if (items.length) trays[this.project]=[...items]
    // Keep a bounded, most recently edited tray for each local project.
    if (Object.keys(trays).length>64) delete trays[Object.keys(trays)[0]]
    this.save()
  }
  toggle(item:Choice) {
    this.fill(this.tray.some(c=>equal(c,item)) ? this.tray.filter(c=>!equal(c,item)) : [...this.tray,item])
  }
  saveSet(name:string,id?:string) {
    name=name.trim()
    if (!validName(name)) throw Error('Choose a set name of up to 48 characters.')
    const sets=this.data.sets
    if (sets.some(k=>k.id!==id && k.name.toLowerCase()===name.toLowerCase())) throw Error('A set already has that name.')
    const item=sets.find(k=>k.id===id)
    if (item) item.name=name
    else {
      if (id || !this.tray.length) throw Error('Add parts to the tray first.')
      if (sets.length>=maxSets) throw Error('Remove a set to make room.')
      sets.push({id:crypto.randomUUID(),name,items:[...this.tray]})
    }
    this.save()
    return item??sets.at(-1)!
  }
  removeSet(id:string) {
    this.data.sets=this.data.sets.filter(k=>k.id!==id)
    this.save()
  }
}
