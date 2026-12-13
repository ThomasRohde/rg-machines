import { noteHz } from './props/music'
import type { Hit, Take } from './model'
import { mechanisms } from './catalog/mechanisms'

const guideResults = {lost:'Lost contact', returned:'Rolled back', alternate:'Second route'}

/** Run diagnostics and site tools use the same timeline, excluding rolling audio cues. */
export function diagnostics(take: Pick<Take,'machine'|'hits'>) {
  const parts = new Map(take.machine.parts.map(p=>[p.id,p]))
  const label = (id: string) => parts.get(id)?.name ?? 'Surface'
  const action = (h: Hit) => {
    if (h.type==='bell') return 'Bell struck'
    if (h.type==='chime') return 'Chime struck'
    if (h.type==='impact') return 'Impact'
    if (h.type==='roll') return 'Rolling'
    if (h.result) return guideResults[h.result]
    const actor = parts.get(h.a)
    if(actor && h.note!==undefined)return mechanisms[actor.kind].signal+' · '+Math.round(noteHz(actor,h.note))+' Hz'
    return actor ? mechanisms[actor.kind].signal ?? actor.name : 'Surface'
  }
  const events = take.hits.filter(h=>h.type!=='roll')
  const signals = events.filter(h=>h.type==='signal')
  const at = (h: Hit) => action(h)+' at '+h.t.toFixed(3)+' s.'
  const instrument = (kind: 'bell'|'chime') => {
    const strike = events.find(h=>h.type===kind)
    if (strike) return at(strike)
    return take.machine.parts.some(p=>p.kind===kind) ? 'The '+kind+' stayed silent.' : ''
  }
  const last=signals.at(-1)
  const tiles=last && parts.get(last.a)?.kind==='ladder'?signals.filter(h=>h.a===last.a):[]
  const tail=tiles.length>1?signals.filter(h=>h.a!==last!.a).slice(-3):signals.slice(-4)
  const chord=tail.length>1 && tail.every(h=>h.note!==undefined && h.t===tail[0].t && h.a===tail[0].a)
  const actor=chord && parts.get(tail[0].a)
  const final=actor?[mechanisms[actor.kind].signal+' · '+tail.map(h=>Math.round(noteHz(actor,h.note!))).join(', ')+
    ' Hz at '+tail[0].t.toFixed(3)+' s.']:tail.map(at)
  if(tiles.length>1)final.push(tiles.length+' tiles flipped by '+last!.t.toFixed(3)+' s.')
  if(!signals.length && take.machine.parts.some(p=>p.kind==='battery'))final.push('No current drawn. Check the pack, wires and switches.')
  const outcome = [...final,instrument('bell'),instrument('chime')]
    .filter(Boolean).join(' ') || 'No bell in this design.'

  // A signal belongs to its actor, never its trigger. A strike can have
  // the instrument on either side. Generic contacts have no named outcome.
  function outcomes(partIds: readonly string[]) {
    const matches = new Map<string,{eventIndex:number; count:number}>()
    events.forEach((h,eventIndex)=>{
      if (h.type!=='signal' && h.type!=='bell' && h.type!=='chime') return
      const id = h.type==='signal' || parts.get(h.a)?.kind===h.type ? h.a : h.b
      const found = matches.get(id)
      if (found) found.count++
      else matches.set(id,{eventIndex,count:1})
    })
    return partIds.map(partId=>{
      const match = matches.get(partId)
      if (!match) return {partId,status:'not_recorded' as const,action:null,timeSeconds:null,eventIndex:null,count:0}
      const hit = events[match.eventIndex]
      return {partId,status:'recorded' as const,action:action(hit),timeSeconds:hit.t,...match}
    })
  }
  return {events,action,label,hasSignals:signals.length>0,outcome,outcomes}
}
