import type { Kind, Machine, Take } from '../model.ts'

// RG Film v1 is a closed contract shared by the two geometry adapters.
export const classicKinds: readonly Kind[] = [
  'marble','ramp','domino','lever','weight','pendulum','bell','support',
]
export const filmKinds: readonly Kind[] = [...classicKinds]

export function workshopGeometry(machine:Machine) {
  return new Set(machine.parts.filter(p=>!classicKinds.includes(p.kind) || p.profile==='straight').map(p=>p.id))
}

export function unsupportedParts(machine: Machine) {
  const issues = new Set<string>()
  for (const p of machine.parts) {
    if (!filmKinds.includes(p.kind)) issues.add(p.name+' ('+p.kind+')')
    else if (p.profile !== undefined && (p.kind !== 'ramp' || p.profile !== 'switchback'))
      issues.add(p.name+' (unsupported ramp profile)')
    else if (p.ends !== undefined || p.tune !== undefined || p.message !== undefined)
      issues.add(p.name+' (attachments or mechanism settings)')
  }
  return [...issues]
}

export function filmIssue(take: Take) {
  const issues = unsupportedParts(take.machine)
  if (take.water || take.circuit) issues.push('water or circuit recording')
  if (take.hits.some(h=>h.type==='signal' || h.type==='chime')) issues.push('mechanism or chime events')
  return issues.length ? 'RG Render cannot reproduce '+issues.join(', ')+'.' : ''
}

export function requireFilmSupport(take: Take) {
  const message = filmIssue(take)
  if (message) throw new Error(message)
}
