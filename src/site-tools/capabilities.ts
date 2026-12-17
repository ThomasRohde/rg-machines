import type { Family } from '../catalog/catalog'
import { mechanisms } from '../catalog/mechanisms'
import { fixedMount } from '../documents/placement'
import { property } from '../documents/fields'
import type { Kind, Part } from '../model'
import { flexible } from '../props/cables'
import { clocked, inputPort, outputPort, transmission } from '../props/gearing'
import { device, electrical } from '../props/power-layout'
import { localPoint } from '../props/rig'
import { capacity, initial, wet } from '../props/water-layout'
import { position } from './report'

export const abilities=['signal','sound','guide','lift','rotation','linear-to-rotary','rotation-to-linear',
  'drive','connector','electric','switch','magnet','water','air','mount','rolling','mechanical-trigger'] as const
export type Ability=typeof abilities[number]

/** Search aids express design possibilities. They do not predict a successful run. */
export function abilitiesFor(p:Part,f:Family) {
  const m=mechanisms[p.kind]
  const set=new Set<Ability>()
  if (m.signal || m.voice) set.add('signal')
  if (m.voice || f.actions.includes('Make sound')) set.add('sound')
  if (f.actions.includes('Guide a marble')) set.add('guide')
  if (p.kind==='lift' || p.kind==='tackle' || p.kind==='pulley' || p.kind==='drum') set.add('lift')
  if (m.motion==='hinge' || clocked(p) || m.rolls) set.add('rotation')
  if (['lever','cup','pinwheel','waterwheel','vane','whisk','spinner','roller','spool'].includes(p.kind))
    set.add('linear-to-rotary')
  if (['rack','cam','crank','drum','screw'].includes(p.kind)) set.add('rotation-to-linear')
  if (clocked(p)) set.add('drive')
  if (p.ends) set.add('connector')
  if (electrical(p)) set.add('electric')
  if (p.kind==='reed' || p.kind==='pad') set.add('switch')
  if (['magnet','coil','reed','solenoid'].includes(p.kind)) set.add('magnet')
  if (wet(p) || p.kind==='cork') set.add('water')
  if (f.category==='Air' || f.actions.includes('Move air')) set.add('air')
  if (p.kind==='support'||f.actions.includes('Support a track')) set.add('mount')
  if (m.rolls) set.add('rolling')
  if (f.actions.includes('Transfer motion') || f.actions.includes('Start a chain') || m.motion==='slide' ||
    set.has('switch') || set.has('drive')) set.add('mechanical-trigger')
  return [...set]
}

export function liftTravel(p:Part) {
  if (p.kind!=='lift') return
  const {min,max}=property(p,'height')
  return {key:'height',minMm:min,maxMm:max,configuredMm:p.height*1000,
    constraint:'Geometric travel only. Check load, counterweight, initial height and recorded displacement.'}
}

const checks:Partial<Record<Kind,string>>={
  ramp:'Check marble diameter, entry height and rail width. Test that the ball exits the intended end.',
  domino:'Keep centre spacing greater than thickness and within reach of the falling tile.',
  bell:'Check that the striker reaches the dome with enough impulse for a named bell strike.',
  band:'The band pulls only when stretched. Check both endpoints and rest length.',
  cord:'Check slack, routed length and obstructions before tension builds.',
  lead:'Both ends need different devices, valid terminals and sufficient wire length.',
  candle:'Check wick height and alignment with the air jet. A recorded puff alone does not establish extinction.',
  battery:'Check Power, stored energy, polarity, return path and switch closure.',
  sign:'Connect A to positive to reveal the message. Check current and available time.',
  lift:'Check counterweight against car plus payload and inspect travel limits.',
  musicbox:'Check spring energy and whether the start latch needs a strike.',
  jackbox:'Check the release button, lid clearance and clown motion separately.',
}

export function capabilities(p:Part,f:Family) {
  const m=mechanisms[p.kind]
  const abilities=abilitiesFor(p,f)
  const rotary=clocked(p)
  const terminals=device(p)
  const water=wet(p)
  const signal=m.signal??m.voice
  const constraints=[
    checks[p.kind],
    rotary ? 'Check drive source, engagement and transmission direction. Input shafts cannot form cycles.' : undefined,
    terminals ? 'Check the A and B terminals, circuit continuity and polarity.' : undefined,
    water ? 'Inspect inlet alignment, fill, flow, overflow and end-of-run water balance.' : undefined,
    m.motion==='dynamic' ? 'Check support, drop height and the path after release.' :
      m.motion==='hinge' ? 'Check sweep clearance and starting torque.' :
      m.motion==='slide' ? 'Check travel clearance and available force.' :
      'Check mounting height and whether the moving part reaches this surface.',
  ].filter((s):s is string=>!!s)
  return {
    actions:f.actions,abilities,behavior:f.summary,
    mounting:flexible(p)?'endpoints':fixedMount(p)?'fixed base (check for unsupported gaps)':'free body',
    inputs:[...(terminals?['terminal A (+)','terminal B (−)']:[]),
      ...(p.ends ? rotary?['drive']:p.kind==='drum'?['A']:['A','B']:[]),
      ...f.actions],
    outputs:[...(signal?[signal]:[]),...(rotary?['output shaft']:[]),
      ...(m.motion!=='fixed'?['recorded motion']:[]),...(water?['water balance']:[])],
    checks:constraints,
    ...(rotary&&{drive:{acceptsInput:!!p.ends,transmission:transmission(p),
      inputMm:position(localPoint(p,inputPort(p))),outputMm:position(localPoint(p,outputPort(p)))}}),
    ...(terminals&&{terminals:{A:'red (+)',B:'black (−)'}}),
    ...(water&&capacity(p)>0&&{capacityMl:capacity(p)*1e6,initialMl:initial(p)*1e6}),
    ...(p.kind==='sign'&&{messageFormat:'1–7 uppercase letters A–Z, digits, spaces or ! ? . -'}),
    ...(p.kind==='lift'&&{travel:liftTravel(p)}),
  }
}
