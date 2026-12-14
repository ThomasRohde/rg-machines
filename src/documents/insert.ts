import type { Machine, Part, V3 } from '../model'
import type { Catalog, Choice, Match } from '../catalog/catalog'
import { connection, insertionIssue, newPart, suggest, uid, type Suggestion } from './placement'
import { dropToSurface, landingMessage } from './drop'

export type Location = {surface:V3;on?:Part} | {track:Part} | {outside:true}

// Each connection check belongs to one target and one immutable machine
// revision. Shared physical profiles need only one clearance check per target.
export function checkFit(catalog:Catalog,doc:Machine,target:Part) {
  const cache=new Map<string,string>()
  const id=uid()
  return (choice:Choice)=>{
    const p=catalog.sample(choice)
    const key=[p.kind,p.material,p.length,p.width,p.height,p.count,p.spacing,p.bend,p.profile,p.angle,p.pivot].join('/')
    const known=cache.get(key)
    if (known!==undefined) return known
    const plan=connection({...p,id},target)
    const reason=plan && !plan.problem && !insertionIssue(doc,plan.part) ? plan.reason : ''
    cache.set(key,reason)
    return reason
  }
}

/** A trial is scoped to an immutable editor revision. There is no edit until
 * the user confirms the exact Part shown in the workshop. */
export class Insertion {
  private readonly trialId=uid()
  private readonly compatible?:ReturnType<typeof checkFit>
  private lowered=false
  query=''
  results:Match[]=[]
  index=0
  fits=false
  choice?:Choice
  plan?:Suggestion
  location?:Location
  constructor(readonly catalog:Catalog,readonly doc:Machine,readonly selected:Part|undefined,
    readonly origin:V3,readonly snap:boolean,initial?:Choice) {
    if (selected && snap) this.compatible=checkFit(catalog,doc,selected)
    this.search('')
    if (initial) {
      this.index=Math.max(0,this.results.findIndex(m=>m.family.id===initial.family))
      this.configure(initial)
    }
  }
  search(query:string) {
    this.query=query
    this.index=0
    const list=this.catalog.search({query})
    this.results=this.fits ? list.filter(({choice})=>this.compatible?.(choice)) : list
    this.configure(this.results[0]?.choice)
  }
  select(index:number) {
    this.index=index
    this.configure(this.results[index]?.choice)
  }
  configure(choice?:Choice) {
    if (choice?.family!==this.choice?.family) this.lowered=false
    this.choice=choice
    if (!choice) { this.plan=undefined; return }
    const p=this.catalog.sample(choice)
    const part=newPart(p.kind,this.doc.parts,p,this.trialId)
    this.plan=this.position(part)
    if (this.lowered) this.drop()
  }
  private position(part:Part):Suggestion {
    const spot=this.location
    if (!spot) return suggest(this.doc,part,this.selected,this.origin,this.snap,false,true)
    if ('outside' in spot) {
      return {part:{...part,pos:this.plan?.part.pos??this.origin},reason:'',problem:'Choose a work surface.'}
    }
    let plan:Suggestion
    if ('track' in spot) {
      plan=connection(part,spot.track) ?? {part:{...part,pos:spot.track.pos},reason:'',problem:'Choose a flat surface for this part.'}
    } else {
      plan={part:{...part,pos:spot.surface},reason:spot.on ? 'On '+spot.on.name+'.' : 'At your chosen point.'}
    }
    plan.problem??=insertionIssue(this.doc,plan.part)
    return plan
  }
  drop() {
    if (!this.plan || !this.ready) return
    const result=dropToSurface(this.doc,[this.plan.part])
    if ('problem' in result) return result.problem
    const [part]=result.parts
    this.lowered=true
    this.plan={part,reason:landingMessage(result),problem:insertionIssue(this.doc,part)}
  }
  point(location?:Location) {
    this.lowered=false
    this.location=location
    this.configure(this.choice)
  }
  get ready() { return !!this.plan && !this.plan.problem && !!this.choice }
}
