import type { Kind, Machine, Take } from '../model.ts'
import { mechanisms } from '../catalog/mechanisms.ts'

// RG Film v1 is a closed contract shared by the two geometry adapters.
export const classicKinds: readonly Kind[] = [
  'marble','ramp','domino','lever','weight','pendulum','bell','support',
]
export const filmKinds: readonly Kind[] = [
  ...classicKinds,
  'top','horse','yoyo','cradle',
  'duck','cord',
  'railway','locomotive',
  'jackbox','penguin','ladder',
]

export function workshopGeometry(machine:Machine) {
  return new Set(machine.parts.filter(p=>!classicKinds.includes(p.kind) || p.profile==='straight').map(p=>p.id))
}

export function unsupportedParts(machine: Machine) {
  const issues = new Set<string>()
  for (const p of machine.parts) {
    if (!filmKinds.includes(p.kind)) issues.add(p.name+' ('+p.kind+')')
    else if (p.profile !== undefined && (p.kind !== 'ramp' || p.profile !== 'switchback'))
      issues.add(p.name+' (unsupported ramp profile)')
    else if ((p.ends !== undefined && !mechanisms[p.kind].link) ||
      (p.tune !== undefined && (!mechanisms[p.kind].parameters ||
        Object.keys(p.tune).some(key=>!Object.hasOwn(mechanisms[p.kind].parameters!,key)))) ||
      (p.message !== undefined && p.kind!=='sign'))
      issues.add(p.name+' (attachments or mechanism settings)')
  }
  return [...issues]
}

export function filmIssue(take: Take) {
  const issues = unsupportedParts(take.machine)
  if (take.water || take.circuit) issues.push('water or circuit recording')
  // checkedTake validates every signal against its emitter and event schema.
  if (take.hits.some(h=>h.type==='chime')) issues.push('chime events')
  return issues.length ? 'RG Render cannot reproduce '+issues.join(', ')+'.' : ''
}

export function requireFilmSupport(take: Take) {
  const message = filmIssue(take)
  if (message) throw new Error(message)
}
