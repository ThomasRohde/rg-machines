import { lighting } from './lighting.ts'
import { dressLeads } from '../props/lead.ts'
import { pumping } from './pumping.ts'
import { cableRide } from './theatre.ts'
import type { Hit, Kind, Part, Shot, Take, V3 } from '../model.ts'
import { mechanisms } from '../catalog/mechanisms.ts'
import { worldPoint } from '../physics/layout.ts'
import { roomFloor, tableBoard, tableFloor } from '../physics/surfaces.ts'
import { outlet, port, stride, suction, waterHz } from '../props/water-layout.ts'
import { props } from '../props/registry.ts'
import { isBall } from '../props/rig.ts'
import { records } from '../props/spec.ts'

export interface Focus {
  t: number
  p: V3
  radius: number
  subject: string
  contact?: boolean
}

interface Entry {
  t: number
  part: Part
  key: number
  contact?: Hit
  resume?: boolean
}

/** A navigable action beat. The edit can cover several beats in one shot. */
export interface Beat extends Shot {
  thumbnail: number
  span?: number
  end: number
  kind: Kind | 'catch' | 'wide' | 'drop' | 'relay' | 'strike'
  points: Focus[]
  destination?: Focus[]
  companions?: Focus[]
  arrival?: number
  reframe?: boolean
}

const labels: Record<Kind, string> = {
  ...records(props,s=>s.name),
  marble: 'Marble', lever: 'Lever', domino: 'Dominoes', weight: 'Weight',
  pendulum: 'Pendulum', bell: 'Bell', ramp: 'Track', support: 'Platform', roller:'Roller', chime:'Chime bar',
}

export function distance(a: V3, b: V3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function mix(a: V3, b: V3, f: number): V3 {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

function focusRadius(p: Part) {
  switch (p.kind) {
    case 'ratchet':case 'escapement':case 'cam':case 'crank':case 'flywheel':return p.length*.54
    case 'maraca':return p.length*.519
    case 'snare':case 'tambourine':return Math.hypot(p.length*.546,p.height*.5)
    case 'measure':return Math.max(p.height*.52,p.width*.42)
    case 'fan':return p.length*.57
    case 'windsock':return Math.hypot(.612*p.length,.565*p.width)
    case 'vane':return p.length*.52
    case 'sailcart':return Math.max(p.height*.59,p.length*.55,p.width*.62)
    case 'whistle':return Math.hypot(p.length*.527,p.width*.595)
    case 'shutter':return Math.max(p.height*.535,p.length*.62)
    case 'parachute':return Math.max(p.length*.55,(p.height+p.length*.42)*.54)
    case 'balloon':return .58*p.length
    case 'pingpong':return .54*p.length
    case 'glider':return Math.hypot(.45*p.length,.5*p.width)
    case 'ladle':return p.width*.54
    case 'whisk':return .23*p.length
    case 'spinner':return .25*p.length
    case 'ice':return .81*p.length
    case 'toaster':return p.height*.39
    case 'cord':return p.width*3
    case 'pulley':case 'tackle':case 'drum':return p.width*.54
    case 'roller': return Math.max(p.length,p.width)*.81
    case 'marble': return p.length * .81
    case 'domino': return Math.max(p.width, p.height) * .54
    case 'weight': return Math.max(p.length, p.height) * .67
    case 'lever': return p.length * .37
    case 'pendulum': return Math.max(.8 * p.width, .25 * p.length)
    case 'bell': return p.length * .52
    default: return Math.max(p.length, p.height, p.width) * .5
  }
}

/** Look up a moving body using the same sample and local offsets as
 * the main action. Also used for secondary subjects during a handoff. */
export function trackedFocus(take:Take,part:Part,key:number,t:number){
  return subject(take,{part,key,t},t)
}

/** Local Y rotated by the recorded quaternion. The bob is below the hinge. */
function subject(take: Take, e: Entry, t: number): Focus {
  const part = e.part
  const p: V3 = [...part.pos]
  if (e.key >= 0) {
    const sample = take.samples
    const frame = Math.min(Math.round(take.duration * take.fps), Math.max(0, Math.round(t * take.fps)))
    const base = (frame * take.keys.length + e.key) * 7
    p[0] = sample[base]
    p[1] = sample[base + 1]
    p[2] = sample[base + 2]
    if(part.kind==='locomotive'||part.kind==='duck')p[1]+=part.height*.471
    if(part.kind==='spinner')p[1]+=.44*part.height
    if(part.kind==='whisk')p[1]-=.48*part.length
    if(part.kind==='top')p[1]+=part.height*.58
    if(part.kind==='sailcart'){
      // Follow the deck centre, including the tilt when rolling
      // down a step. Wheel tracks carry the axle rotation instead.
      const deck=take.keys.indexOf(part.id+':0')
      const a=(frame*take.keys.length+deck)*7
      const x=sample[a+3],y=sample[a+4],z=sample[a+5],w=sample[a+6],h=part.height*.535
      p[0]=sample[a]+h*2*(x*y-z*w)
      p[1]=sample[a+1]+h*(1-2*(x*x+z*z))
      p[2]=sample[a+2]+h*2*(y*z+x*w)
    }
    if(part.kind==='shutter'){
      p[0]=part.pos[0]
      p[2]=part.pos[2]
    }
    if(part.kind==='parachute'){
      const x=sample[base+3],y=sample[base+4],z=sample[base+5],w=sample[base+6]
      const h=part.height*.5+part.length*.21
      p[0]+=h*2*(x*y-z*w)
      p[1]+=h*(1-2*(x*x+z*z))
      p[2]+=h*2*(y*z+x*w)
    }
    // A spring pivots at its foot. The vibration is visible at its tip.
    if(part.kind==='doorstop')p[1]+=part.height*.45
    if(part.kind==='vane')p[1]-=part.length*.074
    if(part.kind==='windsock'){
      // Follow the centre of the swinging cloth, including free fall
      // before a gust reaches its mouth. The recorded origin is the axle.
      const x=sample[base+3],y=sample[base+4],z=sample[base+5],w=sample[base+6]
      const reach=part.length*.418
      p[0]+=reach*(1-2*(y*y+z*z))
      p[1]+=reach*2*(x*y+z*w)
      p[2]+=reach*2*(x*z-y*w)
    }
    if (part.kind === 'pendulum' || part.kind==='ladle') {
      const x = sample[base + 3], y = sample[base + 4], z = sample[base + 5], w = sample[base + 6]
      p[0] -= part.length * 2 * (x * y - z * w)
      p[1] -= part.length * (1 - 2 * (x * x + z * z))
      p[2] -= part.length * 2 * (y * z + x * w)
    }
  } else {
    if(part.kind==='jackbox' && e.contact){
      p[1]+=part.length*1.061
      return {t,p,radius:part.length*.823,subject:part.id}
    }
    if(part.kind==='confetti' && e.contact?.type==='signal') {
      p[1]+=part.height*.67+.086
      return {t,p,radius:Math.max(.164,part.length*2.35),subject:part.id}
    }
    p[1] += part.kind==='whistle'?part.height:part.kind === 'bell' ? part.length * .36 : part.height * .5
  }
  return { t, p, radius: focusRadius(part), subject: part.id }
}

/**
 * Detect the first real movement of each body. A resting weight's contact
 * events should never steal the camera from the leading edge of a chain.
 */
function entries(take: Take) {
  const parts = new Map(take.machine.parts.map(p => [p.id, p]))
  const events: Entry[] = []
  const stride = take.keys.length * 7
  const samples = take.samples
  const contacts = new Map<string, Hit[]>()
  const bells = new Set<string>()
  for (const hit of take.hits) {
    if (hit.type === 'roll') continue
    for (const id of new Set([hit.a, hit.b])) {
      const part = parts.get(id)
      if (!part) continue
      // These signals describe the rider's progress. Keep the rider in focus.
      if(hit.type==='signal' && (part.kind==='loop'||part.kind==='spiral'))continue
      if(hit.type==='signal' && ['pulley','tackle','cord','trampoline','doorstop'].includes(part.kind))continue
      if ((hit.type === mechanisms[part.kind].voice || hit.type==='signal' && id===hit.a) && !bells.has(id)) {
        // Follow a travelling egg or the bowl of the spoon. A signal
        // marks the start of motion, not a return to the authored pose.
        const track=['lift','trolley','magnet','solenoid','locomotive','duck','yoyo','penguin','top','cork','tambourine','maraca','sailcart','parachute','fan','windsock','vane','balloon','glider','pingpong','flywheel','spur','bevel','clockmotor','crank','cam','egg','ladle','lid','toaster','ice','whisk','spinner'].includes(part.kind)
        events.push({t: hit.t, part, key: track?take.keys.indexOf(id+':0'):-1, contact: hit})
        bells.add(id)
      }
      if (!contacts.has(id)) contacts.set(id, [])
      contacts.get(id)!.push(hit)
    }
  }
  take.keys.forEach((key, index) => {
    const part = parts.get(key.slice(0, key.lastIndexOf(':'))) ?? parts.get(key)
    if (!part) return
    const first = index * 7
    const threshold = Math.max(.0005, Math.min(.002, part.length * .035))
    for (let i = first + stride; i < samples.length; i += stride) {
      const dx = samples[i] - samples[first]
      const dy = samples[i + 1] - samples[first + 1]
      const dz = samples[i + 2] - samples[first + 2]
      const dot = samples[i + 3] * samples[first + 3] + samples[i + 4] * samples[first + 4] +
        samples[i + 5] * samples[first + 5] + samples[i + 6] * samples[first + 6]
      if (dx * dx + dy * dy + dz * dz < threshold * threshold && Math.abs(dot) > .99964) continue
      const t = (i - first) / (stride * take.fps)
      const entry: Entry = {t, part, key: index}
      const {p, radius} = subject(take, entry, t)
      // Backdate to the handoff so the filmstrip still can show the first contact.
      const touch = contacts.get(part.id)?.find(h => h.t >= t - .075 && h.t <= t &&
        distance(p, h.pos) < radius * 1.65 && h.a && h.b)
      if (touch) {
        entry.contact = touch
        entry.t = touch.t
      }
      events.push(entry)
      break
    }
  })
  // The carrier stops while its load is still rising. Follow a slice
  // that actually leaves the slot, up to the next handoff.
  for(const oven of take.machine.parts.filter(p=>p.kind==='toaster')){
    const release=events.findLast(e=>e.part===oven&&e.contact?.type==='signal')
    if(!release)continue
    for(const bread of events.filter(e=>e.part.kind==='toast'&&e.key>=0&&e.t<=release.t)){
      if(!contacts.get(oven.id)?.some(h=>h.t<=release.t+.04&&(h.a===bread.part.id||h.b===bread.part.id)))continue
      const t=release.t+.001
      const top=oven.pos[1]+oven.height+bread.part.height*.5
      if([.04,.1,.16,.22].some(dt=>subject(take,bread,t+dt).p[1]>top)){
        events.push({...bread,t,resume:true,contact:undefined})
        break
      }
    }
  }
  // A pair of jingles can sound after its frame has already started
  // moving. Pick up the striker again if it rolls out of that shot.
  for(const ring of take.machine.parts.filter(p=>p.kind==='tambourine')){
    const hit=take.hits.find(h=>h.type==='impact'&&(h.a===ring.id||h.b===ring.id)&&
      isBall(parts.get(h.a===ring.id?h.b:h.a)??ring))
    if(!hit)continue
    const source=events.find(e=>e.part.id===(hit.a===ring.id?hit.b:hit.a)&&e.key>=0)
    if(!source||hit.t+.65>take.duration)continue
    const resume=hit.t+.33
    if(events.some(e=>e.part!==ring&&e.part!==source.part&&e.t>=hit.t&&e.t<resume))continue
    const centre=trackedFocus(take,ring,take.keys.indexOf(ring.id+':0'),hit.t+.65)
    const at=subject(take,source,hit.t+.65)
    if(distance(centre.p,at.p)>ring.length+at.radius)
      events.push({...source,t:resume,resume:true,contact:undefined})
  }
  // Follow the incoming body through a jump. It may have started moving
  // long before the most recent load or gate took over the shot.
  for(const mat of take.machine.parts.filter(p=>p.kind==='trampoline')){
    const hit=take.hits.find(h=>h.type==='impact'&&(h.a===mat.id||h.b===mat.id))
    if(!hit)continue
    const source=events.find(e=>e.part.id===(hit.a===mat.id?hit.b:hit.a) && e.key>=0)
    if(source)events.push({...source,t:Math.max(source.t,hit.t-.312),resume:true,contact:undefined})
  }
  events.sort((a, b) => a.t - b.t || b.key - a.key)
  const result: Entry[] = []
  for (let i = 0; i < events.length; i++) {
    const e = events[i]
    const active = result.at(-1)
    result.push(e)
    // A gate may swing out of the way as the marble keeps rolling. Return to
    // the travelling piece once it has carried the action beyond the gate.
    const until = events[i + 1]?.t ?? take.duration
    if (!active || !mechanisms[active.part.kind].rolls || until - e.t < .65 || mechanisms[e.part.kind].voice) continue
    const travel = distance(subject(take, active, e.t).p, subject(take, active, e.t + .5).p)
    if (travel > Math.max(.1, active.part.length * 3)) {
      result.push({...active, t: e.t + .24, resume: true, contact: undefined})
    }
  }
  return result
}

function still(take: Take): Beat[] {
  const leads=dressLeads(take.machine.parts)
  const points: Focus[] = []
  for (const part of take.machine.parts) {
    const {length, width, height, count, spacing, kind} = part
    const add = (local: V3, radius: number) => points.push({
      t: 0, p: worldPoint(part, local), subject: part.id, radius,
    })
    if (kind==='lead') {
      const {points:wire}=leads.get(part.id)!
      for(const [i,p] of wire.entries())if(!(i%5)||i===wire.length-1)
        points.push({t:0,p,subject:part.id,radius:.011})
    } else if (kind === 'domino') {
      add([0, height / 2, 0], focusRadius(part))
      add([(count - 1) * spacing, height / 2, 0], focusRadius(part))
    } else if (kind === 'ramp' || kind === 'support') {
      // Include both ends of a long structure without assigning its whole
      // length to its height in a portrait shot.
      for (const s of [-1, 1]) for (const side of [-1, 1]) {
        add([s * length / 2, height / 2, side * (width / 2 + Math.abs(part.bend))], height / 2)
      }
    } else if (kind === 'pendulum') {
      add([0, height / 2, 0], Math.max(height / 2, length))
    } else if (mechanisms[kind].rolls) {
      add([0, length / 2, 0], focusRadius(part))
    } else {
      points.push(subject(take, {part, key: -1, t: 0}, 0))
    }
  }
  if (!points.length) points.push({p: [0, .1, 0], t: 0, radius: .32, subject: ''})
  return [{ t: 0, label: 'Wide', kind: 'wide', end: take.duration, thumbnail: 0, points }]
}

function marks(take: Take, actions: Entry[]) {
  const room = take.machine.space === 'room'
  const min = room ? .72 : .34
  const lead = room ? .26 : .105
  const cuts: Omit<Beat, 'points' | 'end'>[] = [
    {t: 0, label: 'Release', thumbnail: 0, kind: actions[0].part.kind},
  ]
  let last: Entry | undefined
  for (const action of actions) {
    if (!last || last.part.id === action.part.id || action.resume ||
        (action.part.kind === 'domino' && last.part.kind === 'domino' && action.t - last.t < .6)) {
      last = action
      continue
    }
    const kind = action.part.kind
    if(kind==='trampoline'||kind==='doorstop'){
      const t=action.t-(kind==='trampoline'?.314:.054)
      if(t>cuts.at(-1)!.t+.27)cuts.push({t,kind,label:labels[kind],thumbnail:action.t+.05,arrival:action.t})
      last=action
      continue
    }
    // At a marble-to-domino handoff the previous high angle can see into
    // the track, while the low angle along the row sees over the end rail
    // only once the ball is clear.
    const leaveTrack = kind === 'domino' && mechanisms[last.part.kind].rolls
    let at = action.t - (kind==='mug'?.39:leaveTrack ? .015 : lead)
    const previous = cuts[cuts.length - 1]
    if(kind==='confetti' && action.contact?.type==='signal') {
      const t=Math.max(at,Math.min(action.t,previous.t+min))
      if(t-previous.t>.15 && t<take.duration-.15)
        cuts.push({t,label:labels[kind],thumbnail:Math.min(take.duration,action.t+.24),kind,arrival:action.t})
      last=action
      continue
    }
    if (action.t > previous.t + min + .04) at = Math.max(at, previous.t + min)
    if (at - previous.t < min && mechanisms[kind].voice) {
      // Include the striker's approach when jumping to the bell. For a fast
      // handoff, borrow a little time from the shots leading up to it.
      at = action.t - (room ? .18 : .09)
      const hold = room ? .5 : .31
      if (at < cuts.length * hold) {
        Object.assign(previous, {kind, label: labels[kind], thumbnail: action.t})
        last = action
        continue
      }
      let next = at
      for (let i = cuts.length - 1; i > 0 && cuts[i].t > next - hold; i--) {
        next -= hold
        cuts[i].t = next
      }
    }
    if (mechanisms[kind].voice || (at - previous.t >= min - .001 && at < take.duration - .18)) {
      const thumbnail = Math.max(at, action.t + (kind === 'domino' ? .115 : 0))
      cuts.push({t: at, label: kind === 'pendulum' ? action.part.name : labels[kind], thumbnail, kind, arrival: action.t})
    }
    last = action
  }
  if (room) {
    // A large vertical drop and reversal are one physical event even when
    // there are multiple collisions. Cut wide before it leaves the shelf.
    const ramps = new Map(take.machine.parts.filter(p => p.kind === 'ramp').map(p => [p.id, p]))
    const guides=new Set(take.machine.parts.filter(p=>p.kind==='spiral'||p.kind==='loop').map(p=>p.id))
    const passages=take.hits.filter(h=>h.type==='signal' && guides.has(h.a))
    let previous = -Infinity
    let sequence = 0
    for (const hit of take.hits) {
      if (hit.type !== 'impact' || hit.t - previous < 1 || hit.t < 1.2) continue
      const active = actions.findLast(a => a.t <= hit.t)
      if(guides.has(hit.a)||guides.has(hit.b)||
        passages.some(h=>h.b===active?.part.id && Math.abs(h.t-hit.t)<.4))continue
      if (!active || active.part.kind !== 'marble' || hit.impulse < active.part.mass ||
          (active.part.id !== hit.a && active.part.id !== hit.b)) continue
      if (subject(take, active, hit.t - .58).p[1] - subject(take, active, hit.t).p[1] < .16) continue
      previous = hit.t
      const at = hit.t - .72
      if (cuts.some(c => Math.abs(c.t - at) < .5)) continue
      sequence++
      cuts.push({t: at, label: sequence > 1 ? 'Drop ' + sequence : 'Drop', kind: 'drop', thumbnail: hit.t - .1})
      const back = hit.t + .6
      if (back > take.duration - .8 || cuts.some(c => Math.abs(c.t - back) < min)) continue
      const landing = take.hits.find(h => h.t >= hit.t && h.t < back + .25 &&
        (h.a === active.part.id || h.b === active.part.id) && (ramps.has(h.a) || ramps.has(h.b)))
      const platform = landing && (ramps.get(landing.a) ?? ramps.get(landing.b))
      cuts.push({t: back, label: platform?.name ?? 'Follow', kind: 'marble', thumbnail: back + .3})
    }
  }
  // Locate the approach in the recording itself. A slower or failed run still
  // gets a side view, including the point at which the ball falls away.
  for(const guide of take.machine.parts){
    if(guide.kind!=='loop' && guide.kind!=='spiral')continue
    const hit=take.hits.find(h=>h.type==='signal' && h.a===guide.id)
    const ball=hit && actions.find(e=>e.part.id===hit.b && e.key>=0)
    if(!hit||!ball)continue
    const loop=guide.kind==='loop'
    let start=hit.t
    for(;start>0;start-=1/take.fps){
      const [x,y,z]=subject(take,ball,start).p
      const radius=Math.hypot(x-guide.pos[0],z-guide.pos[2])
      if(radius>guide.length*(loop?.75:.55)+guide.width*.6 ||
        y>guide.pos[1]+(loop?guide.length:guide.height)+guide.width) break
    }
    const t=Math.max(0,start)
    const label=hit.result==='lost'?'Lost contact':hit.result==='returned'?'Rolled back':labels[guide.kind]
    if(t>.34 && !cuts.some(c=>Math.abs(c.t-t)<.31))
      cuts.push({t,label,kind:guide.kind,thumbnail:loop?hit.t:(t+hit.t)/2,arrival:hit.t})
    else if(t<=.34 && cuts[0].kind==='marble') Object.assign(cuts[0],{label,kind:guide.kind,thumbnail:hit.t,arrival:hit.t})
    if(!loop && !cuts.some(c=>Math.abs(c.t-hit.t)<.46))
      cuts.push({t:hit.t,label:'Exit',kind:'marble',thumbnail:hit.t+.12})
  }
  return cuts.sort((a, b) => a.t - b.t)
}

function path(take: Take, actions: Entry[]): Focus[] {
  const result: Focus[] = []
  let current = 0
  const fps = Math.min(30, take.fps)
  for (let i = 0; i <= Math.ceil(take.duration * fps); i++) {
    const t = Math.min(take.duration, i / fps)
    while (current + 1 < actions.length && actions[current + 1].t <= t) current++
    result.push(subject(take, actions[current], t))
  }
  // Retain every fast handoff, even one falling between two camera samples.
  for (const e of actions) {
    result.push(subject(take, e, e.t))
    if (e.contact) result.push({p: e.contact.pos, t: e.t, radius: .012, subject: e.part.id, contact: true})
  }
  return result.sort((a, b) => a.t - b.t)
}

/** A loose rider can pass through the backdrop or fall indefinitely
 * beyond the floor. Stop the camera at the last departure from the set.
 * Keep any return or later mechanism contact, and the full take clock. */
function departure(take: Take, final: Entry, points: Focus[]) {
  if (!mechanisms[final.part.kind].rolls) return -1
  const room = take.machine.space === 'room'
  const floor = room ? roomFloor : tableFloor
  const [x,y,z] = points.at(-1)!.p
  const back = room ? floor.pos[2]-floor.size[2]/2 : -.493 // studio plaster
  if (y >= floor.pos[1] && Math.abs(x) <= floor.size[0]/2 &&
      z <= floor.pos[2]+floor.size[2]/2 && z >= back) return -1
  const stage = room ? floor : tableBoard
  const exit = points.findLastIndex(f => f.t >= final.t && f.p[1] >= stage.pos[1] &&
    Math.abs(f.p[0]) <= stage.size[0]/2 && Math.abs(f.p[2]-stage.pos[2]) <= stage.size[2]/2)
  if (exit >= 0 && take.hits.some(h => h.t > points[exit].t && h.a && h.b &&
      (h.a === final.part.id || h.b === final.part.id))) return -1
  return exit
}

/** With no body tracks, the moving subject is the liquid. Follow one
 * continuous route using the actual release ticks and receiving heights.
 * Leave independent or mixed machines to the ordinary action planner. */
function waterCourse(take:Take):Beat[]|undefined{
  if(!take.water||take.keys.length||take.circuit||take.duration<.9)return
  const parts=take.machine.parts
  const hits=take.hits.filter(h=>h.type==='signal')
  const head=parts.find(p=>(p.kind==='tank'||p.kind==='siphon')&&p.id===hits[0]?.a)
  if(!head)return
  const route:Part[]=[head]
  for(const h of hits.slice(1)){
    const {to}=outlet(parts,route.at(-1)!)
    if(!to||to.id!==h.a||route.includes(to))return
    route.push(to)
  }
  const source=take.water.levels.find(l=>l.id===head.id)
  if(!source)return
  const off=Math.floor(source.rows.findLastIndex((n,i)=>i%stride===1&&n>0)/stride)/waterHz
  const beats:Beat[]=[]
  let t=0
  const siphon=head.kind==='siphon'
  const inlet=siphon?worldPoint(head,suction(head)):head.pos
  const detail=Math.max(.031,head.length*.14,head.height*.25,(head.tune?.bore??0)*.002)
  if(siphon){
    const short=off<=.55
    const end=Math.min(.82,Math.max(.49,(hits[1]?.t??2)*.49),take.duration*.43)
    const p=short?inlet:worldPoint(head,[0,head.height*.53,0])
    const radius=short?detail:Math.max(head.height*.52,head.length*.325)
    beats.push({t,end,kind:head.kind,label:head.name,thumbnail:end*.54,reframe:true,
      points:[0,end].map(t=>({t,p,radius,subject:head.id}))})
    t=end
  }
  for(const [index,p] of route.entries()){
    const {to,fall,arm}=outlet(parts,p)
    if(!to)break
    const next=hits[index+1]
    const change=next?Math.max(t+.42,next.t+(to.kind==='sponge'?.32:-.137)):take.duration
    const end=change+.53>take.duration?take.duration:change
    const from=worldPoint(p,port(p))
    const entry:V3=[from[0],from[1]-fall,from[2]]
    const run=to.kind==='gutter',catching=to.kind==='tank'
    // A choked gutter may never discharge. Keep the overflow at the
    // entry in sight when no water has reached the far end.
    const last=run?mix(entry,worldPoint(to,port(to)),next?1:.24):worldPoint(to,[0,to.height*(catching?.44:.54),0])
    const r=run?Math.max(to.width*.72,(to.length*.5-arm)*.235):
      Math.max(to.height*.412,to.length*.262,to.width*.281)
    const open=Math.min(fall*.566+to.height*.147,r*2.56)
    const radius=run&&!next?Math.max(to.width,.035):to.kind==='drain'?Math.max(r,to.width*.367,to.length*.306):r
    const count=Math.max(8,Math.ceil(Math.min(end-t,1.3)*20))
    const points=Array.from({length:count+1},(_,i)=>{
      const at=Math.min(end,t+Math.min(end-t,1.3)*i/count)
      const u=Math.min(1,(at-t)/.83)
      const start=mix(from,entry,Math.max(.423,1-Math.max(r,open)*1.47/fall))
      const pull=Math.min(1,(at-t)/1.07)
      const reach=Math.max(radius,open)*(1-pull)+radius*pull
      return {t:at,p:mix(start,last,(run?.23:.33)+(run?.575:.509)*u),radius:reach,subject:to.id}
    })
    if(points.at(-1)!.t<end)points.push({...points.at(-1)!,t:end})
    beats.push({t,end,kind:to.kind,label:to.name,thumbnail:Math.min(end-.02,t+fall*.3+.258),points,reframe:true})
    if(end===take.duration)break
    t=end
  }
  if(!beats.length)return
  const last=beats.at(-1)!
  last.end=take.duration
  if(off>last.t+1.6&&off<take.duration-.243){
    const t=off-.67
    const target=siphon?inlet:mix(worldPoint(head,[0,head.height*.238,0]),worldPoint(head,port(head)),.6)
    const radius=siphon?detail:Math.max(head.length*.242,head.height*.31)
    // Show the intake breaking the surface, then return to the last
    // receiving vessel to follow the end of the falling stream.
    const end=siphon&&last.kind!==head.kind&&off<take.duration-.97?off+.39:take.duration
    const tail=last.points.at(-1)!
    last.end=t
    last.points=last.points.filter(f=>f.t<t)
    beats.push({t,end,kind:head.kind,label:head.name,thumbnail:off-.188,reframe:true,
      points:[t,end].map(t=>({t,p:target,radius,subject:head.id}))})
    if(end<take.duration)beats.push({...last,t:end,end:take.duration,thumbnail:(end+take.duration)*.5,
      points:[end,take.duration].map((t,i)=>({...tail,t,radius:tail.radius*(1-.18*i)}))})
  }
  return beats
}

export function timeline(take: Take): Beat[] {
  if (take.hits.some((h, i) => i > 0 && h.t < take.hits[i - 1].t)) {
    take = {...take, hits: [...take.hits].sort((a, b) => a.t - b.t)}
  }
  const sequence=lighting(take)??pumping(take)??waterCourse(take)
  if(sequence)return sequence
  const ride=cableRide(take)
  if(ride)return ride
  const actions = entries(take)
  if (actions.length === 0) return still(take)
  const points = path(take, actions)
  const edits = marks(take, actions)
  const firstLine=take.machine.parts.find(p=>(p.kind==='pulley'||p.kind==='tackle') &&
    take.hits.some(h=>h.a===p.id && h.t<.37 && h.type==='signal'))
  if(firstLine && actions[0].t<.37){
    edits[0].kind=firstLine.kind
    points.unshift({t:0,p:worldPoint(firstLine,[0,firstLine.height,0]),radius:firstLine.width*.56,subject:firstLine.id})
  }
  const room = take.machine.space === 'room'
  const exit = departure(take, actions.at(-1)!, points)
  if (exit >= 0 && points[exit].t >= edits.at(-1)!.t) {
    points.length = exit+1
    if (!room && actions.length === 1 && edits.length === 1) {
      // With no receiver, let the rider leave the frame. Show the
      // missed mechanism and the edge together in one fixed setup.
      const [wide] = still(take)
      wide.label = edits[0].label
      wide.points.push(...points)
      return [wide]
    }
  }
  const cuts: Beat[] = []
  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i]
    const end = edits[i + 1]?.t ?? take.duration
    const segment = points.filter(p => p.t >= edit.t && p.t <= end)
    if (!segment.length) continue
    // At a fast handoff the cut can fall between path samples. Include the
    // incoming marble at the exact jump point so the lens can see over a rail.
    if (edit.kind==='domino' && segment[0].t > edit.t) {
      const incoming=actions.findLast(e=>e.t<=edit.t)
      if (incoming && mechanisms[incoming.part.kind].rolls) segment.unshift(subject(take,incoming,edit.t))
    }
    // A gate continues rising after release. Leave it in the opening view
    // once the falling ball has taken over the shot.
    if (edit.kind === 'trampoline' && i && ['pulley','tackle'].includes(edits[i-1].kind)) {
      const rider = segment.findIndex(f => take.machine.parts.some(p => p.id===f.subject && isBall(p)))
      if (rider > 0 && segment[rider].t-edit.t < .05) segment.splice(0,rider)
    }
    const travel = segment.reduce((m, p) => Math.max(m, distance(p.p, segment[0].p)), 0)
    // Let long room traversals alternate context and detail. Skip artificial
    // extra edits when a jam or the end of the run leaves the subject at rest.
    const reframe = room && i === 0 && end - edit.t >= 3.8 && travel > .7
    const relay = room && edit.kind === 'marble' && edits[i + 1]?.kind === 'domino' && end - edit.t > 5 && travel > 1.3
    const last = relay ? end - 3.25 : end
    if (reframe) {
      const split = edit.t + Math.min(1.7, (last - edit.t) * .35)
      cuts.push({...edit, kind: 'wide', end: split, points: segment.filter(p => p.t < split)})
      const surface = take.hits.find(h => h.type === 'roll' && h.t >= split)
      const ramp = take.machine.parts.find(p => p.kind === 'ramp' && (p.id === surface?.a || p.id === surface?.b))
      cuts.push({t: split, label: ramp?.name ?? 'Follow', kind: edit.kind, end: last, thumbnail: split + .32, points: segment.filter(p => p.t >= split && p.t <= last)})
    } else {
      cuts.push({...edit, end: last, points: segment.filter(p => p.t <= last)})
    }
    if (relay) {
      // Reorient after a long traversal. Include only the relay that actually
      // moved so a shortened or broken chain never promises a false finish.
      const destination = actions.filter(e => e.t >= end && e.t < end + 1.65).map(e => subject(take, e, e.t))
      cuts.push({t: last, label: 'Relay', kind: 'relay', thumbnail: last + .6, end,
        points: segment.filter(p => p.t >= last), destination})
    }
  }
  // A latch and a small suspended load can hand off across a large
  // vertical gap. Stay with the falling load instead of framing both
  // heights in a single shot. Keep the actual landing visible.
  for(const chute of take.machine.parts.filter(p=>p.kind==='parachute')){
    const drop=take.hits.find(h=>h.type==='signal' && h.a===chute.id)
    const key=take.keys.indexOf(chute.id+':0')
    if(!drop || key<0)continue
    const latch=take.hits.findLast(h=>h.type==='signal' && h.t<=drop.t && h.t>drop.t-.39 &&
      take.machine.parts.some(p=>p.kind==='bolt' && p.id===h.a) && distance(drop.pos,h.pos)<chute.length*1.35)
    if(!latch)continue
    const contacts=take.hits.filter(h=>h.t>drop.t&&[h.a,h.b].includes(chute.id))
    const landing=contacts.find(h=>h.type==='chime'||h.type==='bell')??
      contacts.find(h=>h.type==='impact'&&![h.a,h.b].includes(latch.a))
    if(!landing)continue
    const t=Math.max(0,latch.t-.235),end=Math.min(take.duration,landing.t+.72)
    const last=cuts.at(-1)!
    if(last.t>end || t<.24)continue
    while(cuts.length>1&&cuts.at(-1)!.t>t-.15)cuts.pop()
    const before=cuts.at(-1)!
    before.end=t
    before.points=before.points.filter(f=>f.t<t)
    const entry={part:chute,t:drop.t,key}
    const follow=(start:number,finish:number)=>{
      const points:Focus[]=[]
      for(let f=start;f<=finish;f+=1/take.fps){
        const point=subject(take,entry,f)
        points.push(point)
      }
      return points
    }
    cuts.push({t,end:take.duration,kind:'parachute',label:chute.name,thumbnail:drop.t,
      points:follow(t,take.duration)})
  }
  // A train starts together. Keep the key and both meshing wheels in
  // frame until the first handoff instead of racing along the shaft.
  const gear=take.machine.parts.find(p=>p.kind==='spur' &&
    take.hits.some(h=>h.a===p.id && h.t<.09 && h.type==='signal'))
  const wheel=gear && take.machine.parts.find(p=>p.kind==='flywheel' && p.id===gear.ends?.[0]?.part)
  const key=wheel && take.machine.parts.find(p=>p.kind==='clockmotor' && p.id===wheel.ends?.[0]?.part)
  if(gear && wheel && key && cuts[0].end>.25){
    const from=worldPoint(key,[0,key.height,0]),to=worldPoint(gear,[0,gear.height,0])
    const target=mix(from,to,.59)
    const radius=Math.max(wheel.length*.65,distance(from,to)*.36)
    const release=cuts[0]
    const end=Math.min(release.end,1)
    if(end<release.end-.3)cuts.splice(1,0,{...release,t:end,thumbnail:end,label:'Follow',
      points:release.points.filter(p=>p.t>=end)})
    cuts[0]={...release,kind:'flywheel',end:cuts[1]?.t??release.end,
      points:[0,end].map(t=>({t,p:target,radius,subject:wheel.id}))}
  }
  // Revisit a long indexing sequence when the drive keeps turning after
  // the first catch. Time the inserts from recorded steps, including stalls.
  for(const drive of take.machine.parts.filter(p=>p.kind==='geneva')){
    const indexes=take.hits.filter(h=>h.type==='signal' && h.a===drive.id)
    const close=cuts.at(-1)!
    if(indexes.length<3 || close.kind!=='mug')continue
    const a=indexes.at(-2)!.t,b=indexes.at(-1)!.t
    if(a<close.t+1 || b<a+.68 || b>close.end-.16)continue
    const t=a-.48,end=b-.26
    const target=worldPoint(drive,[drive.length*.375,drive.height+drive.length*.221,0])
    cuts.pop()
    cuts.push({...close,end:t,points:close.points.filter(f=>f.t<t)},
      {t,end,label:drive.name,kind:'geneva',thumbnail:a-.167,points:[t,end].map(at=>
        ({t:at,p:target,radius:drive.length*.736,subject:drive.id}))},
      {...close,kind:'catch',t:end,thumbnail:b+.1,label:'Last step',points:close.points.filter(f=>f.t>=end)})
    // When the barrel is still unwinding after the last delivery, cut
    // back to the turning train instead of holding on a stationary cup.
    const finish=b+.77
    const input=take.machine.parts.find(p=>p.id===drive.ends?.[0]?.part)
    if(gear&&wheel&&key&&(input===gear||input?.ends?.[0]?.part===gear.id)&&close.end-finish>1.16){
      const j=take.keys.indexOf(wheel.id+':0')
      const stride=7*take.keys.length
      let travel=0
      if(j>=0)for(let f=Math.round(finish*take.fps);f<Math.round(close.end*take.fps);f++){
        const i=f*stride+j*7+3
        let together=0,opposite=0
        for(let l=0;l<4;l++){
          const a=take.samples[i+l],b=take.samples[i+stride+l]
          together+=(a-b)**2
          opposite+=(a+b)**2
        }
        travel+=2*Math.sqrt(Math.min(together,opposite))
      }
      if(travel>.88&&cuts.at(-1)!.points.some(f=>f.t<finish)){
        const held=cuts.at(-1)!
        held.end=finish
        held.points=held.points.filter(f=>f.t<finish)
        const centre=worldPoint(wheel,[0,wheel.height,0])
        cuts.push({t:finish,end:close.end,label:wheel.name,kind:'flywheel',thumbnail:finish+.32,
          points:[finish,close.end].map(t=>({t,p:centre,radius:wheel.length*.57,subject:wheel.id}))})
      }
    }
  }
  for(const cut of cuts){
    if(cut.kind!=='gong'&&cut.kind!=='triangle')continue
    const gong=take.machine.parts.find(p=>p.kind===cut.kind && cut.points.some(f=>f.subject===p.id))
    if(!gong || !take.hits.some(h=>h.a===gong.id && h.t>=cut.t && h.t<=cut.end && h.type==='signal'))continue
    const p=worldPoint(gong,[0,gong.height*.466,0])
    const radius=Math.max(gong.height*.525,gong.length*.642)
    cut.points=[cut.t,cut.end].map(t=>({t,p,radius,subject:gong.id}))
  }
  // A second subject may interrupt the start of a tune. Return for
  // the final phrase only if the pins are still plucking after it.
  for(const box of take.machine.parts.filter(p=>p.kind==='musicbox')){
    const notes=take.hits.filter(h=>h.a===box.id && h.type==='signal')
    const last=cuts.at(-1)!
    if(notes.length<4 || notes.at(-1)!.t<last.t+1.23)continue
    const next=notes.find(h=>h.t>last.t+.72)
    if(!next)continue
    const t=next.t-.124
    const p=worldPoint(box,[-box.length*.018,box.height*.608,-box.width*.023])
    const radius=Math.max(box.length*.32,box.width*.45,box.height*.684)
    last.end=t
    last.points=last.points.filter(f=>f.t<t)
    cuts.push({t,end:take.duration,kind:'musicbox',label:'The comb',thumbnail:t+.2,
      points:[t,take.duration].map(t=>({t,p,radius,subject:box.id}))})
  }
  // A falling stream can be taller than a whole tabletop machine. Start
  // with the active valve and follow its real landing instead of backing
  // away to encompass the entire frame. Return when the supply runs out.
  for(const tap of take.machine.parts.filter(p=>p.kind==='stopcock')){
    const turn=take.hits.find(h=>h.type==='signal' && h.a===tap.id)
    const wheel=outlet(take.machine.parts,tap).to
    const head=take.machine.parts.find(p=>p.kind==='tank' && outlet(take.machine.parts,p).to===tap)
    if(!turn || turn.t>.25 || wheel?.kind!=='waterwheel' || !head || cuts.length<2)continue
    const from=worldPoint(tap,[0,tap.height,0]),to=worldPoint(wheel,[0,wheel.height,0])
    const radius=Math.max(wheel.length*.59,distance(from,to)*.436)
    const start=cuts[0]
    start.kind='stopcock'
    start.label=tap.name
    start.thumbnail=start.end*.65
    start.points=Array.from({length:13},(_,i)=>({t:start.end*i/12,p:mix(from,to,.075+.485*i/12),radius,subject:tap.id}))
    const row=take.water?.levels.find(n=>n.id===head.id)
    const stop=row?.rows.findLastIndex((v,i)=>i%stride===1 && v>0)??-1
    const empty=Math.floor(stop/stride)/waterHz
    const last=cuts.at(-1)!
    if(empty<last.t+1.285 || empty>take.duration-.33)continue
    const t=empty-.844
    last.end=t
    last.points=last.points.filter(f=>f.t<t)
    const chime=take.hits.find(h=>last.kind==='chime' && h.type==='chime' && h.t>=last.t && h.t<t)
    if(chime){
      const bar=take.machine.parts.find(p=>p.kind==='chime' && [chime.a,chime.b].includes(p.id))
      const ball=take.machine.parts.find(p=>isBall(p) && [chime.a,chime.b].includes(p.id))
      const key=ball?take.keys.indexOf(ball.id+':0'):-1
      if(bar && ball && key>=0){
        const aim=worldPoint(bar,[0,bar.height*1.15,0])
        const approach=subject(take,{part:ball,t:last.t,key},last.t).p
        const p=mix(approach,aim,.584)
        const radius=Math.max(bar.length*.693,bar.width*.456,distance(approach,aim)*.312)
        last.kind='strike'
        last.points=[last.t,t].map(at=>({t:at,p,radius,subject:bar.id}))
      }
    }
    const here=mix(worldPoint(head,[0,head.height*.176,0]),from,.457)
    // Once the last column has cleared the valve, finish on the
    // decelerating rotor. An inactive or bypassed mill gets no insert.
    const coast=empty+.178
    const spinning=take.hits.some(h=>h.a===wheel.id&&h.type==='signal'&&h.t<empty)
    const end=spinning&&take.duration-coast>=.83?coast:take.duration
    cuts.push({t,end,kind:'tank',label:head.name,thumbnail:t+.216,
      points:[t,end].map(at=>({t:at,p:here,radius:head.length*.386,subject:head.id}))})
    if(end<take.duration){
      const centre=worldPoint(wheel,[.036*wheel.length,wheel.height-.034*wheel.length,0])
      cuts.push({t:end,end:take.duration,kind:'waterwheel',label:wheel.name,thumbnail:end+.25,reframe:true,
        points:[end,take.duration].map(t=>({t,p:centre,radius:Math.max(wheel.length*.456,wheel.width*.33),subject:wheel.id}))})
    }
    break
  }
  // Stay with a powered train across incidental contacts. Time a cut to
  // a button only when the buffer actually trips it. A trailing load in
  // the same shot should stay visible as the train rounds a curve.
  const motor=take.machine.parts.find(p=>p.kind==='locomotive' &&
    take.hits.some(h=>h.a===p.id && h.t<.225 && h.type==='signal'))
  if(motor && !room){
    const train=take.keys.indexOf(motor.id+':0')
    const tow=take.machine.parts.find(p=>p.kind==='cord' && p.ends?.some(e=>e?.part===motor.id))
    const load=tow?.ends?.find(e=>e && e.part!==motor.id)
    const car=load && take.machine.parts.find(p=>p.kind==='duck' && p.id===load.part)
    const key=car?take.keys.indexOf(car.id+':0'):-1
    const contact=take.hits.find(h=>h.type==='impact' && [h.a,h.b].includes(motor.id) &&
      take.machine.parts.some(p=>p.kind==='jackbox' && [h.a,h.b].includes(p.id)))
    const box=contact && take.machine.parts.find(p=>p.kind==='jackbox' && [contact.a,contact.b].includes(p.id))
    const open=box && take.hits.find(h=>h.a===box.id && h.type==='signal' && h.t>=contact!.t-.01)
    const follow=(t:number,end:number,kind:'locomotive'|'railway',label:string):Beat=>{
      const points:Focus[]=[]
      for(let at=t;at<=end;at+=1/take.fps){
        const engine=subject(take,{part:motor,key:train,t},at)
        const trailer=car && key>=0 && subject(take,{part:car,key,t},at)
        if(trailer && distance(engine.p,trailer.p)<motor.length*2.35)
          engine.p=mix(engine.p,trailer.p,.372)
        engine.radius=motor.length*(kind==='locomotive'?.503:.768)
        points.push(engine)
      }
      return {t,end,kind,label,points,thumbnail:(t+end)*.5}
    }
    const finish=open?Math.max(0,open.t-.393):take.duration
    const mid=take.hits.find(h=>h.a===motor.id && h.type==='signal' && h.t>.706)
    if(train>=0 && finish>.25 && (open || cuts.length===1 || cuts.every(c=>c.kind==='duck'||c.kind==='locomotive'||c.kind==='penguin'))){
      cuts.length=0
      if(mid && finish>mid.t+.473){
        cuts.push(follow(0,mid.t,'locomotive',motor.name),follow(mid.t,finish,'railway','On the rails'))
      }else cuts.push(follow(0,finish,'locomotive',motor.name))
      if(open && box){
        const target=worldPoint(box,[-box.length*.467,box.length*.758,0])
        const first=take.hits.find(h=>h.type==='signal' && h.t>open.t &&
          take.machine.parts.some(p=>p.kind==='ladder' && p.id===h.a))
        const ladder=first && take.machine.parts.find(p=>p.id===first.a)
        const point=ladder && worldPoint(ladder,[0,ladder.height*.48,0])
        const span=point?distance(target,point):Infinity
        const rise=first && span<box.length*4 && first.t<take.duration-.26?first.t:take.duration
        cuts.push({t:finish,end:rise,kind:'jackbox',label:box.name,thumbnail:open.t,
          points:[finish,rise].map(t=>({t,p:target,radius:box.length*.665,subject:box.id}))})
        if(ladder && point && rise<take.duration){
          const final=take.hits.findLast(h=>h.a===ladder.id && h.type==='signal')!
          const high=worldPoint(box,[0,box.length*1.382,0])
          const p=mix(high,point,.498)
          const radius=Math.max(span*.45,ladder.height*.356)
          const end=final.t+.291<take.duration-.593?final.t+.291:take.duration
          cuts.push({t:rise,end,kind:'ladder',label:ladder.name,thumbnail:(rise+final.t)*.5,
            points:[rise,end].map(t=>({t,p,radius,subject:ladder.id}))})
          if(end<take.duration)cuts.push({t:end,end:take.duration,kind:'jackbox',label:box.name,thumbnail:end,
            points:[end,take.duration].map(t=>({t,p:high,radius:box.length*.492,subject:box.id}))})
        }
      }
    }
  }
  // A tabletop circuit can have many simultaneous events on a single
  // switch closure. Compose around the switches and their real load,
  // instead of cutting between every terminal at the same instant.
  if(!room && take.circuit && take.machine.parts.every(p=>
    ['magnet','battery','lead','lamp','motor','pad','buzzer','coil','solenoid','reed','support','cord'].includes(p.kind))){
    const items=new Map(take.machine.parts.map(p=>[p.id,p]))
    const fired=(kind:Kind)=>take.hits.find(h=>h.type==='signal' && items.get(h.a)?.kind===kind)
    const start=fired('reed'),ring=fired('buzzer'),drive=fired('motor'),bulb=fired('lamp')
    const pull=drive && take.machine.parts.find(p=>p.kind==='cord' && p.ends?.some(e=>e?.part===drive.a))
    const id=pull?.ends?.find(e=>e && e.part!==drive?.a)?.part
    const load=id && items.get(id),key=take.keys.indexOf(id+':0')
    if(start && bulb && drive && ring && load && key>=0 && ring.t>start.t+.474 && ring.t<take.duration-.632){
      const lamp=items.get(bulb.a)!,arm=items.get(drive.a)!,buzz=items.get(ring.a)!
      const light=worldPoint(lamp,[0,lamp.height*.656,0])
      const spindle=worldPoint(arm,[0,arm.height*.619,.057])
      const station=worldPoint(buzz,[0,buzz.height*.672,0])
      const ear=take.hits.find(h=>h.type==='signal' && items.get(h.a)?.kind==='reed' && Math.abs(h.t-ring.t)<.03)
      const sensor=ear?.pos??station
      const flat=take.circuit.find(c=>c.id===bulb.a)?.rows
      const ends=flat?.findIndex((n,i)=>i%4===3 && n<50 && i>3 && flat[i-4]>=50)??-1
      const off=flat && ends>=3?flat[ends-3]/take.hz:take.duration
      const still=(kind:Kind,label:string,t:number,end:number,p:V3,radius:number,subject:string,thumbnail:number):Beat=>
        ({kind,label,t,end,thumbnail,points:[t,end].map(at=>({t:at,p,radius,subject}))})
      const change=start.t+.201,zoom=ring.t-.124,returnTo=ring.t+.377
      const fall=off>returnTo+.473 && off<take.duration-.228?off-.174:take.duration
      const centre=mix(spindle,light,.41)
      const frame=Math.max(arm.height*.531,distance(centre,light)*.58)
      const points:Focus[]=[]
      for(let t=zoom;t<returnTo;t+=1/take.fps){
        const focus=subject(take,{part:load,key,t},t)
        const p=mix(focus.p,mix(station,sensor,.58),.499)
        const radius=Math.max(.083,distance(p,station)*.52,distance(p,focus.p)*.53)
        points.push({p,radius,t,subject:load.id})
      }
      cuts.length=0
      cuts.push(still('reed','Magnetic switch',0,change,start.pos,.096,start.a,start.t-.04),
        still('motor',arm.name,change,zoom,centre,frame,arm.id,(change+zoom)*.5),
        {kind:'buzzer',label:buzz.name,t:zoom,end:returnTo,thumbnail:ring.t,points},
        still('motor','The load',returnTo,fall,centre,frame,arm.id,(fall+returnTo)*.5))
      if(fall<take.duration)cuts.push(still('lamp',lamp.name,fall,take.duration,light,lamp.height*.397,bulb.a,fall))
    }
  }
  // A signal on the final tick, or two simultaneous cues, can leave
  // a zero-length chapter. Fit those contacts in the adjoining shot.
  const beats: Beat[] = []
  for (const cut of cuts) {
    if (!cut.points.length) continue
    const prev = beats.at(-1)
    if (prev && (cut.t <= prev.t || cut.t >= take.duration)) {
      prev.points = prev.points.concat(cut.points).sort((a,b) => a.t-b.t)
    } else if (cut.t < take.duration) beats.push(cut)
  }
  if (!beats.length) return still(take)
  beats[0].t = 0
  for (const [i,beat] of beats.entries()) {
    beat.end = beats[i+1]?.t ?? take.duration
    for(const part of take.machine.parts) {
      if(part.kind==='spring'||part.kind==='trampoline') fitRebound(take,beat,part)
    }
    // A glancing hit on a bar can be followed by a much longer skid.
    // Fit the instrument through the strike, then follow the paper down.
    if(i===beats.length-1&&(beat.kind==='chime'||beat.kind==='bell')){
      const hit=take.hits.find(h=>h.t===beat.arrival&&h.type===beat.kind)
      const plane=hit&&take.machine.parts.find(p=>p.kind==='glider'&&(hit.a===p.id||hit.b===p.id))
      if(plane&&hit){
        const key=take.keys.indexOf(plane.id+':0')
        const landing=trackedFocus(take,plane,key,beat.end)
        if(key>=0&&distance(landing.p,hit.pos)>plane.length*1.5){
          beat.points=beat.points.filter(f=>f.t<hit.t+.084)
          for(const f of beat.points)if(f.t>=hit.t)f.contact=true
          for(let t=hit.t;t<beat.end;t+=1/60)beat.points.push(trackedFocus(take,plane,key,t))
          beat.points.push(landing)
          beat.points.sort((a,b)=>a.t-b.t)
        }
      }
    }
    if (beat.kind === 'switchtrack') {
      // A quick strike can push the bell chapter back before the fork's
      // arrival. Keep the junction in the outgoing frame and track both
      // riders even if the actual pivot movement is in the next chapter.
      const fork=actions.find(a=>a.part.kind==='switchtrack'&&a.t===beat.arrival)
      if(fork&&!beat.points.some(f=>f.subject===fork.part.id)){
        beat.points.push(subject(take,fork,beat.end))
      }
      followSwitch(take,beats,i)
    }
    if (beat.kind === 'loop' || beat.kind === 'spiral') {
      // Keep neighbouring riders on the same guide in the composition.
      // Only the leading rider steers the camera.
      const guide = take.hits.find(h => h.type === 'signal' && h.t === beat.arrival &&
        take.machine.parts.some(p => p.kind === beat.kind && p.id === h.a))
      if (!guide) continue
      const riders = new Set(take.hits.filter(h => h.type === 'signal' && h.a === guide.a &&
        h.b !== guide.b && Math.abs(h.t-guide.t) < 1).map(h => h.b))
      for (const id of riders) {
        const part = take.machine.parts.find(p => p.id === id && isBall(p))
        const key = take.keys.indexOf(id+':0')
        if (!part || key < 0) continue
        for (const {t,p} of beat.points) {
          const companion = subject(take,{part,t,key},t)
          if (distance(p,companion.p) < part.length*24) (beat.companions ??= []).push(companion)
        }
      }
    }
  }
  return beats
}

/** The handoff can make the plate the subject just as its load leaves
 * the frame. Fit the free flight without steering towards each rebound. */
function fitRebound(take:Take,beat:Beat,plate:Part) {
  const hit=take.hits.find(h=>h.t>=beat.t && h.t<beat.end-.2 && h.type==='impact' &&
    (h.a===plate.id || h.b===plate.id))
  if (!hit) return
  const rider=take.machine.parts.find(p=>p.id===(hit.a===plate.id?hit.b:hit.a))
  if (!rider || rider.kind!=='weight' && !isBall(rider)) return
  const key=take.keys.indexOf(rider.id+':0')
  if (key<0 || !beat.points.some(f=>f.subject===plate.id && f.t>=hit.t-.05)) return
  for(let t=hit.t;t<=beat.end;t+=1/60){
    const focus=subject(take,{part:rider,key,t},t)
    if(Math.hypot(focus.p[0]-plate.pos[0],focus.p[2]-plate.pos[2])>plate.length)break
    beat.points.push({...focus,contact:true})
  }
  beat.points.sort((a,b)=>a.t-b.t)
}

function followSwitch(take: Take, beats: Beat[], i: number) {
  const beat = beats[i]
  // The switch stays put while its riders leave on different routes.
  // Keep them in view through the fork and the first sound they trigger.
  const fork = take.machine.parts.find(p => p.kind === 'switchtrack' && beat.points.some(f => f.subject === p.id))
  if (!fork) return
  for (const hit of take.hits) {
    if (hit.t > beat.t + 2.4) break
    if (hit.type !== 'signal' || hit.a !== fork.id || hit.t < beat.t) continue
    const part = take.machine.parts.find(p => p.id === hit.b && isBall(p))
    const key = take.keys.indexOf(hit.b+':0')
    if (!part || key < 0) continue
    const strike = take.hits.find(h => (h.type === 'bell' || h.type === 'chime') &&
      h.a === part.id && h.t >= hit.t && h.t <= hit.t + .5)
    const until = strike?.t ?? hit.t
    for (const active of beats.slice(i)) {
      if (active.t > until) break
      const riders = active.companions ??= []
      for (const {t} of active.points) {
        if (t <= until) riders.push(subject(take,{part,t,key},t))
      }
    }
    // Check the pose at contact, which can fall between preview frames.
    for (const t of strike ? [hit.t, strike.t] : [hit.t]) {
      const active = beats.findLast(b => b.t <= t)!
      const riders = active.companions ??= []
      const frame = Math.floor(t*take.fps)
      const a = subject(take,{part,t,key},frame/take.fps)
      const b = subject(take,{part,t,key},(frame+1)/take.fps)
      riders.push({...a,t,p:mix(a.p,b.p,t*take.fps-frame),contact:true})
    }
  }
}
