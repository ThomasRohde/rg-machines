import type { Kind, Machine, Part, V3 } from '../model'
import { machineFrom } from './format'
import { dropToSurface, type Landing } from './drop'
import { bounds, newPart, onRamp, overlap, placementProblem, replaceParts, rotate, seatedAtStart, suggestedPart, supportTop, translate, uid } from './placement'
import { placeOnRamp } from '../physics/layout'
import { isRail, moveStarts, railPosition } from '../props/turns-layout'

export interface Revision { doc: Machine; ids: string[] }
interface Edit { before: Revision; after: Revision; key?: string; at: number }
const limit = 100

/** UI-independent transactions. Edits replace changed parts, never live physics poses. */
export class Editor {
  private back: Edit[] = []
  private forward: Edit[] = []
  private saved?: Machine
  private landingCache?: Revision & {result:Landing}
  doc: Machine
  ids: string[] = []
  constructor(doc: Machine, unsaved = false) {
    this.doc = doc
    // History is immutable. Undo can restore the saved object by identity.
    // A recovered unsaved draft has no saved revision in this session.
    if (!unsaved) this.markSaved()
  }

  get hasChanges() { return this.saved !== this.doc }
  markSaved() { this.saved = this.doc }

  get selected() { return this.ids.map(id => this.doc.parts.find(p => p.id===id)).filter((p): p is Part => !!p) }
  get primary() { return this.doc.parts.find(p => p.id === this.ids.at(-1)) }
  get canUndo() { return !!this.back.length }
  get canRedo() { return !!this.forward.length }
  get revision() { return {doc:this.doc, ids:this.ids} }

  select(id?: string, toggle = false, single = false) {
    const part = this.doc.parts.find(p => p.id===id)
    if (!part) { this.ids = []; return }
    const group = single || !part.group ? [] :
      this.doc.parts.filter(p => p.group===part.group && p!==part).map(p=>p.id)
    const batch = [...group,part.id]
    const remaining = this.ids.filter(key => !batch.includes(key))
    this.ids = toggle ? this.ids.includes(part.id) ? remaining : [...remaining, ...batch] : batch
  }
  commit(doc: Machine, ids = this.ids, key?: string) {
    if (this.doc === doc) return
    machineFrom(doc) // validate without stripping referential identity from unchanged parts
    const before = this.revision, after = { doc, ids }
    const at = performance.now()
    const previous = this.back.at(-1)
    if (key && previous?.key === key && at - previous.at < 450 && !this.forward.length && this.hasChanges) {
      this.back.pop()
      this.back.push({before:previous.before, after, key, at})
    } else {
      this.back.push({before,after,key,at})
      if (this.back.length > limit) this.back.shift()
    }
    this.forward = []
    this.restore(after)
  }
  private restore(rev: Revision) {
    this.doc = rev.doc
    this.ids = rev.ids
  }
  undo() {
    const change = this.back.pop()
    if (change) { this.forward.push(change); this.restore(change.before) }
  }
  redo() {
    const change = this.forward.pop()
    if (change) { this.back.push(change); this.restore(change.after) }
  }
  edit(changed: Part[], key?: string) {
    this.commit(replaceParts(this.doc,changed),this.ids,key)
  }
  modify(p: Part, patch: Partial<Part>, combine?: string) {
    if (patch.yaw!==undefined && this.ids.length>1 && p===this.primary) {
      this.turn(patch.yaw-p.yaw)
      return
    }
    const part={...p,...patch}
    const edits=[part]
    // Keep an exactly seated ball or roller on the edited running surface. An authored
    // offset, even a fraction of a millimetre, instead belongs to the user.
    if(p.kind==='ramp' && ['bend','height','length','width'].some(k=>k in patch)) {
      for (const q of this.doc.parts) if (seatedAtStart(q,p)) {
        if (q.kind==='roller' && part.profile!=='straight')
          throw new Error('Move the roller off the ramp before changing its profile.')
        edits.push({...q,pos:placeOnRamp(part,q.length)})
      }
    }
    if(isRail(p) && ['height','length','width','angle','tune','yaw'].some(k=>k in patch))
      edits.push(...moveStarts(p,part,this.doc.parts))
    this.edit(edits,combine && p.id + '/' + combine)
  }
  seatMarble(ramp:Part) {
    const marbles=this.doc.parts.filter(q=>q.kind==='marble')
    const seated=marbles.find(q=>seatedAtStart(q,ramp))
    if(seated) { this.select(seated.id,false,true); return }
    const existing=marbles.find(q=>overlap(q,ramp))
    const marble=existing ? {...existing,pos:(isRail(ramp)?railPosition:placeOnRamp)(ramp,existing.length)}
      : onRamp(newPart('marble',this.doc.parts),ramp)
    const next=existing ? replaceParts(this.doc,[marble]) : {...this.doc,parts:[...this.doc.parts,marble]}
    const problem=placementProblem(next.parts,new Set([marble.id]),this.doc.space)
    if(problem) throw new Error(problem)
    this.commit(next,[marble.id])
  }
  shift(delta: V3) {
    this.edit(translate(this.selected,delta), 'shift/'+this.ids.join('/'))
  }
  get landing() {
    const cached=this.landingCache
    if (cached?.doc===this.doc && cached.ids===this.ids) return cached.result
    const result=dropToSurface(this.doc,this.selected)
    this.landingCache={...this.revision,result}
    return result
  }
  drop() {
    const result=this.landing
    if ('parts' in result) this.edit(result.parts)
    return result
  }
  turn(angle: number) {
    if (this.primary) this.edit(rotate(this.selected,this.primary.pos,angle))
  }
  add(kind: Kind, part?: Part, origin?: V3, snap = true) {
    const p = part ?? suggestedPart(this.doc, kind, this.primary, origin, snap)
    this.commit({...this.doc,parts:[...this.doc.parts,p]},[p.id])
  }
  duplicate(offset?: V3) {
    const selection = this.selected
    if (!selection.length) return
    const invalid=placementProblem(selection,undefined,this.doc.space,this.doc.parts)
    if(invalid) throw new Error(invalid+' Fix the selection before copying it.')
    const size = bounds(selection)
    const dx = size.max.x - size.min.x + 0.02
    const dz = size.max.z - size.min.z + 0.02
    const group = selection.length > 1 ? this.nextGroup() : undefined
    const used = new Set(this.doc.parts.map(p=>p.name))
    const copies = selection.map(p=>{
      const base = p.name.replace(/ copy(?: \d+)?$/,'').slice(0,70)+' copy'
      let name = base
      for (let n=2;used.has(name);n++) name=base+' '+n
      used.add(name)
      return {...p,id:uid(),name,group}
    })
    const ids = copies.map(p=>p.id)
    const remap=new Map(selection.map((p,i)=>[p.id,ids[i]]))
    for(const copy of copies) if(copy.ends) {
      copy.ends=copy.ends.map(e=>e && remap.has(e.part) ? {...e,part:remap.get(e.part)!}: null) as Part['ends']
    }
    if (offset) {
      this.commit({...this.doc,parts:[...this.doc.parts,...translate(copies,offset)]},ids)
      return
    }
    const edited = new Set(ids)
    const other = this.doc.parts.filter(p=>!this.ids.includes(p.id))
    const supported = (p:Part) => Math.abs(p.pos[1]-supportTop(other,p.pos[0],p.pos[2],this.doc.space))<.0005
    const bases = selection.map(supported)
    let fallback: Machine | undefined
    for (let distance=1;distance<=12;distance++) {
      for (const [x,z] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]]) {
        const placed = translate(copies,[distance*dx*x,0,distance*dz*z])
        const parts = [...this.doc.parts,...placed]
        if (placementProblem(parts,edited,this.doc.space)) continue
        const design={...this.doc,parts}
        // Prefer a neighbour on the same board or shelf. If all the nearby
        // surfaces are full, keep the first clear position at the authored Y.
        if (placed.some((p,i)=>bases[i] && !supported(p))) {
          fallback ??= design
          continue
        }
        this.commit(design,ids)
        return
      }
      if (fallback && distance>=2) break
    }
    if (fallback) { this.commit(fallback,ids); return }
    throw new Error('No clear space nearby. Move the selection before duplicating.')
  }
  private nextGroup() {
    let n=1
    while (this.doc.parts.some(p => p.group === 'Assembly '+n)) n++
    return 'Assembly '+n
  }
  group(ungroup = false) {
    const group = ungroup ? undefined : this.nextGroup()
    this.edit(this.selected.map(p => ({...p,group})))
  }
  remove() {
    if (!this.ids.length) return
    const removed=new Set(this.ids)
    const parts=this.doc.parts.filter(p=>!removed.has(p.id)).map(p=>
      p.ends?.some(e=>e && removed.has(e.part)) ?
        {...p,ends:p.ends.map(e=>e && removed.has(e.part)?null:e) as Part['ends']} : p)
    this.commit({...this.doc,parts},[])
  }
}
