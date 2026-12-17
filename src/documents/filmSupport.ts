import type { Kind, Machine, Take } from '../model.ts'
import { mechanisms } from '../catalog/mechanisms.ts'

// RG Film v1 is a closed contract shared by the two geometry adapters.
export const classicKinds: readonly Kind[] = [
  'marble','ramp','domino','lever','weight','pendulum','bell','support',
]
export const filmKinds: readonly Kind[] = [
  ...classicKinds,
  'spotlight','disco',
  'clapper','sign',
  'stage','curtains',
  'drawbridge','trapdoor',
  'lift','trolley',
  'motor','solenoid','buzzer',
  'magnet','reed','coil',
  'battery','lead','pad','lamp',
  'wateringcan','screw',
  'siphon','sponge','drain',
  'waterwheel','cork',
  'tank','stopcock','gutter',
  'castanets','kalimba','musicbox',
  'snare','tambourine','maraca',
  'gong','triangle','cymbal','singingbowl',
  'glider','pingpong','balloon','parachute',
  'sailcart','shutter','whistle',
  'fan','windsock','vane',
  'geneva','ratchet','escapement',
  'flywheel','cam','crank',
  'spur','bevel','rack','clockmotor',
  'whisk','spinner','ice',
  'toast','toaster','ladle',
  'egg','mug','lid',
  'measure','springscale',
  'spring','doorstop','trampoline',
  'drum','tackle',
  'pulley','basket',
  'flap','switchtrack','stairs','pegboard',
  'loop','spiral','tube',
  'funnel','bank','halfpipe',
  'candle','confetti',
  'pinwheel','flag','blower',
  'cup','bellows','bolt','band',
  'stapler','pen','tape',
  'clothespin','pencilcase','ruler',
  'roller','pencil','eraser','book',
  'chime',
  'spool','coin','rollingpin',
  'top','horse','yoyo','cradle',
  'duck','cord',
  'railway','locomotive',
  'jackbox','penguin','ladder',
]

// The file version describes the minimum vocabulary needed to read the
// design. Improving the renderer for a v1 part must not invalidate its films.
export function filmGeometry(machine:Machine) {
  return machine.parts.some(p=>!classicKinds.includes(p.kind) || p.profile==='straight')?2:1
}

export function workshopGeometry(machine:Machine) {
  return new Set(machine.parts.filter(p=>p.kind!=='weight').map(p=>p.id))
}

export function unsupportedParts(machine: Machine) {
  const issues = new Set<string>()
  for (const p of machine.parts) {
    if (!filmKinds.includes(p.kind)) issues.add(p.name+' ('+p.kind+')')
    else if (p.profile !== undefined && (p.kind !== 'ramp' || (p.profile !== 'switchback' && !(p.profile==='straight' && p.bend===0))))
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
  // Circuit channels are independently validated against the electrical parts.
  // checkedTake validates every signal against its emitter and event schema.
  return issues.length ? 'RG Render cannot reproduce '+issues.join(', ')+'.' : ''
}

export function requireFilmSupport(take: Take) {
  const message = filmIssue(take)
  if (message) throw new Error(message)
}
