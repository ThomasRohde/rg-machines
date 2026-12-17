// The standalone film verifier also imports these modules directly in Node.
import { between,diff } from '../props/skin.ts'
import { cableway,liftPitch } from '../props/curtain-layout.ts'
import { localPoint } from '../props/rig.ts'
import { stride, port, waterHz } from '../props/water-layout.ts'
import { barFrequency } from '../physics/chime.ts'
import { music, noteHz } from '../props/music.ts'
import { mechanisms } from '../catalog/mechanisms.ts'
import type { Finish, Hit, Kind, Part, Take, V3 } from '../model.ts'

export interface Cue {
  start: number
  duration: number
  position: V3
  gain: number
  kind: Hit['type']
  primary: Finish
  secondary: Finish
  pitch: number
  seed: number
  speed: number
  attack: number
  signal?: Kind
  ride?: {points:V3[];rates:Float32Array;rate:number;offset:number;first:boolean}
  flow?: {rates:number[],offset:number,spill:number}
  vessel?: 'mug'|'ladle'|'lid'
  wheel?: {turn: number; hz: number}
  bearing?: {rates:Float32Array;rate:number;offset:number;teeth?:number}
}

const tau = Math.PI * 2
const floorMaterial: Finish = 'walnut'
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

/** Frequency, relative level, time for the amplitude to fall by 1/e. */
type Mode = [number, number, number]
interface Voice { modes: Mode[]; click: number; tail: number }

// Hand-tuned modal resonators. Red pieces have a painted hardwood core.
const maple: Voice = {
  modes: [[210, .42, .015], [382, .38, .011], [834, .26, .009], [1825, .31, .005], [3100, .23, .004]],
  click: .34, tail: .13,
}
const voices: Record<Finish, Voice> = {
  maple, red: maple,
  walnut: {
    modes: [[167, .49, .028], [308, .42, .012], [637, .34, .009], [1640, .26, .005], [2675, .12, .004]],
    click: .25, tail: .15,
  },
  rubber: { modes: [[96, .65, .025], [203, .45, .012], [436, .15, .005]], click: .055, tail: .13 },
  ivory: {
    modes: [[576, .31, .006], [1460, .41, .004], [2972, .54, .003], [5198, .33, .0025]],
    click: .81, tail: .085,
  },
  brass: {
    modes: [[1040, .36, .061], [2190, .39, .037], [3774, .29, .029], [5880, .16, .017]],
    click: .31, tail: .34,
  },
  steel: {
    modes: [[1310, .38, .071], [2395, .32, .050], [4610, .28, .041], [6744, .19, .018]],
    click: .37, tail: .41,
  },
  glass: {
    modes: [[1310, .29, .011], [2928, .26, .008], [5250, .2, .005], [8125, .13, .004]],
    click: .5, tail: .2,
  },
}

// Pairs of close shell modes produce the slow beating of a real bell.
const bell: Mode[] = [
  [594, .13, .22], [932, .08, .083],
  [1141, .345, .49], [1144.8, .205, .46],
  [1727, .125, .34], [2013, .205, .39], [2018.5, .15, .31],
  [2764, .093, .25], [2927, .14, .21], [3452, .081, .175],
  [3934, .105, .12], [4804, .092, .11], [6230, .073, .065],
]

function hash(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x80000000 - 1
  }
}

function mass(part?: Part) {
  return !part || mechanisms[part.kind].motion==='fixed' ? Infinity : part.mass
}

function sizePitch(p?: Part) {
  if (!p) return .86
  const diameter = p.kind === 'domino' ? p.height : p.kind === 'pendulum' ? p.width : p.length
  return clamp((.062 / diameter) ** .35, .63, 1.48)
}

function tone(part:Part) {
  if (part.kind==='chime') return {pitch:barFrequency(part)/880,duration:1.95}
  return {pitch:clamp((.126 / part.length) ** .84, .48, 1.65),duration:2.35}
}

const effects:Partial<Record<Kind,[number,number]>>={
  lift:[.635,.135],drawbridge:[.28,.196],trapdoor:[.25,.211],trolley:[.947,.184],
  stage:[.513,.126],curtains:[1.063,.138],clapper:[.194,.367],sign:[.102,.196],spotlight:[.167,.112],disco:[.86,.098],
  magnet:[.163,.126],reed:[.082,.152],pad:[.118,.17],solenoid:[.143,.211],motor:[.335,.082],buzzer:[.292,.219],
  locomotive:[.281,.253],top:[.718,.17],horse:[.416,.132],yoyo:[.525,.134],duck:[.326,.181],
  penguin:[.367,.157],jackbox:[.527,.264],ladder:[.193,.29],cradle:[.48,.142],
  tank:[.45,.167],stopcock:[.33,.16],waterwheel:[.48,.175],gutter:[.49,.157],cork:[.207,.221],
  siphon:[.61,.224],wateringcan:[.66,.183],screw:[.5,.161],drain:[.43,.123],sponge:[.28,.162],
  gong:[2.91,.355],snare:[.419,.387],triangle:[1.87,.251],castanets:[.194,.367],tambourine:[.213,.26],
  cymbal:[1.889,.321],kalimba:[.793,.356],musicbox:[1.314,.279],maraca:[.287,.305],singingbowl:[2.448,.314],
  fan:[1.34,.169],sailcart:[.369,.134],windsock:[.428,.155],whistle:[.724,.288],balloon:[.253,.105],
  pingpong:[.076,.103],parachute:[.445,.164],shutter:[.103,.091],vane:[.193,.104],glider:[.396,.123],
  ratchet:[.117,.18],escapement:[.144,.205],geneva:[.237,.23],clockmotor:[.258,.16],
  flywheel:[.243,.056],spur:[.236,.091],bevel:[.21,.074],rack:[.19,.15],crank:[.135,.098],cam:[.119,.12],
  toaster:[.289,.32],whisk:[.386,.12],spinner:[.63,.19],
  doorstop:[1.36,.41],trampoline:[.42,.34],spring:[.62,.29],measure:[.23,.246],drum:[.36,.18],
  cord:[.2,.23],tackle:[.29,.21],pulley:[.28,.222],springscale:[.28,.081],basket:[.23,.066],
  switchtrack:[.23,.20],flap:[.14,.11],
  ruler:[.23,.14],clothespin:[.19,.25],stapler:[.32,.36],pen:[.2,.27],pencilcase:[.4,.4],
  bellows:[.28,.27],blower:[.72,.23],pinwheel:[.42,.09],confetti:[.94,.39],
  candle:[.18,.076],flag:[.25,.25],bolt:[.18,.14],cup:[.13,.1],
}
function effect(part:Part,start:number,position:V3,speed:number,seed:number,note=0):Cue|undefined {
  const shape=effects[part.kind]
  if(!shape) return
  const [duration,gain]=shape
  const twang=part.kind==='doorstop'
  if(Object.hasOwn(music,part.kind)){
    const k=part.tune!,id=part.kind
    const comb=id==='musicbox'||id==='kalimba'
    const pitch=id==='snare'?Math.sqrt(k.rate/780*.024/part.mass):
      comb?noteHz(part,note)/440:k?.pitch?k.pitch/440:clamp(.104/part.length,.56,1.52)
    const touch=.48+.55*(1-Math.exp(-4*speed))
    return {start,duration,position,kind:'signal',signal:id,gain:gain*touch,pitch,primary:part.material,
      secondary:'maple',attack:.0005,speed,seed}
  }
  const pitch=part.kind==='buzzer'?part.tune!.pitch/440:part.kind==='whistle'?clamp(.104/part.length,.45,2):twang?clamp(Math.sqrt(part.tune!.spring/part.mass)/part.height/63,.41,3.8):sizePitch(part)
  return {kind:'signal',signal:part.kind,primary:part.material,secondary:'maple',pitch,
    gain,duration,start,position,attack:.001,speed,seed}
}

// A small reference tap, played through the same resonator as an actual contact.
// This never enters a machine's event log, trajectory, playback or export.
export function auditionCue(part:Part):Cue | undefined {
  if(part.kind==='mug'||part.kind==='lid'||part.kind==='ladle'){
    return {start:0,position:[0,0,0],kind:'impact',primary:part.material,secondary:'maple',
      duration:.79,gain:.39,pitch:sizePitch(part),speed:1,seed:456,attack:.00025,vessel:part.kind}
  }
  const kind=mechanisms[part.kind].voice
  if (!kind) return effect(part,0,[0,0,0],1,456)
  return {kind,start:0,position:[0,0,0],...tone(part),gain:.42,primary:part.material,
    secondary:'maple',speed:.75,seed:456,attack:.00025}
}

/** Trace rotation from the recording. The speed of each axle sets the
 * pulse rate of its wires, staves, teeth or winding barrel. */
function bearing(take:Take,id:string,cue:Cue,out:Cue[],teeth?:number){
  const j=take.keys.indexOf(id+':0')
  if(j<0)return false
  const frames=take.samples,rate=take.fps,step=7*take.keys.length
  const base=7*j+4
  const first=Math.floor(cue.start*rate)
  const speed=(i:number)=>{
    const a=base+i*step,b=a+step
    if(b+2>=frames.length)return 0
    if(teeth){
      // Z twist in the previous local frame. Both signs of a recorded
      // quaternion describe the same pose, including at a full turn.
      const dot=frames[a-1]*frames[b-1]+frames[a]*frames[b]+frames[a+1]*frames[b+1]+frames[a+2]*frames[b+2]
      const twist=frames[a+2]*frames[b+1]-frames[a+1]*frames[b+2]-frames[a-1]*frames[b]+frames[a]*frames[b-1]
      return 2*rate*Math.atan2(Math.abs(twist),Math.abs(dot))
    }
    const u=frames[a],v=frames[a+2],x=frames[b],y=frames[b+2]
    return 2*rate*Math.atan2(Math.abs(v*x-u*y),Math.abs(u*x+v*y))
  }
  for(let i=first;i<frames.length/step-1;i+=2*rate){
    const n=Math.min(2*rate,frames.length/step-1-i)
    const rates=new Float32Array(n+1)
    let peak=0
    for(let k=0;k<=n;k++)peak=Math.max(peak,rates[k]=speed(i+k))
    if(peak<.31)continue
    const start=Math.max(cue.start,i/rate)
    out.push({...cue,start,duration:(i+n)/rate-start,seed:cue.seed+i,
      bearing:{rates,rate,offset:start*rate-i,teeth}})
  }
  return true
}

/** Follow the recorded car past the departure signal. Speed, duration
 * and stereo position come from the same track as the rolling wheel.
 * Keep recordings with long waits sparse and individual buffers short. */
function carriage(take:Take,p:Part,cue:Cue,out:Cue[]){
  const j=take.keys.indexOf(p.id+':0')
  if(j<0)return false
  const frames=take.samples,rate=take.fps,step=7*take.keys.length
  const r=p.kind==='lift'?liftPitch:cableway(p).r
  const at=(i:number):V3=>{
    const a=step*i+j*7
    return [frames[a],frames[a+1],frames[a+2]]
  }
  const first=Math.floor(cue.start*rate),end=frames.length/step-1
  for(let i=first;i<end;i+=2*rate){
    const n=Math.min(2*rate,end-i)
    const points=Array.from({length:n+1},(_,k)=>at(i+k))
    const rates=new Float32Array(n+1)
    let last=0
    for(let k=0;k<n;k++){
      const v=Math.hypot(...diff(points[k+1],points[k]))*rate
      if(v>.001){
        rates[k]=v/r
        last=k+1
      }
    }
    const start=Math.max(cue.start,i/rate)
    if(i!==first&&!last)continue
    out.push({...cue,start,duration:Math.min((i+n)/rate-start,(i+last)/rate-start+.126),
      seed:cue.seed+i,ride:{points,rates,rate,offset:start*rate-i,first:i===first}})
  }
  return true
}

export function sourceAt(cue:Cue,t:number):V3{
  if(!cue.ride)return cue.position
  const {rate,points,offset}=cue.ride
  const u=clamp((t-cue.start)*rate+offset,0,points.length-1)
  const i=Math.min(points.length-2,Math.floor(u))
  return between(points[i],points[i+1],u-i)
}

/** The gain curve keeps very heavy pieces from drowning out small contacts. */
export function cues(take: Take): Cue[] {
  const parts = new Map(take.machine.parts.map(p => [p.id, p]))
  const previous = new Map<string, number>()
  const wheels = new Map<string, {turn: number; hz: number}>()
  const result: Cue[] = []
  const hits = [...take.hits].sort((a, b) => a.t - b.t)
  const ticks=new Map<string,number>()
  const axles=new Set<string>()
  for (let i = 0; i < hits.length; i++) {
    const { t, a, b, pos, impulse, type } = hits[i]
    if (!(impulse > 0) || t < 0 || t >= take.duration) continue
    const partA = parts.get(a), partB = parts.get(b)
    if(type==='signal'){
      if(partA?.kind==='buzzer'||partA?.kind==='motor'||partA?.kind==='sign')continue
      const cue=partA && effect(partA,t,pos,impulse,Math.round(t*1000)+i,hits[i].note)
      if(cue&&partA&&(cue.signal==='lift'||cue.signal==='trolley')&&carriage(take,partA,cue,result))continue
      if(cue&&(cue.signal==='whisk'||cue.signal==='spinner')){
        if(axles.has(a))continue
        axles.add(a)
        if(bearing(take,a,cue,result))continue
      }
      if(cue?.signal==='escapement'){
        const count=ticks.get(a)??0
        cue.pitch*=count%2===0?.97:1.26
        ticks.set(a,count+1)
      }
      if(cue) result.push(cue)
      continue
    }
    const collisionMass = Math.min(mass(partA), mass(partB))
    if (!Number.isFinite(collisionMass)) continue
    const speed = impulse / Math.max(.001, collisionMass)
    const key = type + (a < b ? [a, b] : [b, a]).join('/')
    const timeSince = t - (previous.get(key) ?? -Infinity)
    // Reject solver chatter while retaining the individual clacks in a row.
    const musical=type==='bell' || type==='chime'
    const minGap = musical ? .105 : type === 'roll' ? .015 : .007
    if (timeSince < minGap || (!musical && speed < .012)) continue
    previous.set(key, t)
    const seed = Math.imul(i + 11, 0x45d9f3b) ^ Math.round(1000 * t)
    const variation = hash(seed)()
    let primary = partA?.material ?? floorMaterial
    let secondary = partB?.material ?? floorMaterial
    let wheel: Cue['wheel']
    if(partA?.kind==='eraser')primary='rubber'
    if(partB?.kind==='eraser')secondary='rubber'
    const size = Math.sqrt(sizePitch(partA) * sizePitch(partB))
    let start = t
    let attack = .00025
    let duration = Math.max(voices[primary].tail, voices[secondary].tail)
    let pitch = size * (1 + variation * .057)
    const energy = impulse / Math.sqrt(collisionMass)
    let gain = .51 * (1 - Math.exp(-7 * energy ** .73))
    if (musical) {
      const instrument = partA?.kind === type ? partA : partB
      if (!instrument) continue
      // Only the bar's alloy determines the decay, even with a steel striker.
      if (type==='chime' && instrument===partB) [primary,secondary]=[secondary,primary]
      const resonator=tone(instrument)
      pitch = resonator.pitch
      duration = resonator.duration
      gain = .23 + .38 * (1 - Math.exp(-14 * energy))
    } else if (type === 'roll') {
      // Overlap smooth grains at physics contact samples. No sound extrapolated
      // between two disconnected stretches of track or through long flights.
      attack = Math.min(t, timeSince < .15 ? timeSince : .008)
      start = t - attack
      duration = attack + .076
      const ball = partA && mechanisms[partA.kind].rolls ? partA : partB
      if (ball === partB) [primary, secondary] = [secondary, primary]
      const hz = clamp(speed / (Math.PI * (ball?.length ?? .036))*(ball?.kind==='pencil'?6:1), 0, 130)
      const prev = wheels.get(key)
      const turn = prev && timeSince < .15 ? (prev.turn + timeSince * (hz + prev.hz) * .5) % 1 : 0
      wheels.set(key, wheel = {turn, hz})
      gain = .39 * Math.tanh(Math.sqrt(speed) * .85)
      if (primary === 'rubber' || secondary === 'rubber') gain *= .38
      pitch = clamp(size * (.64 + .43 * Math.sqrt(speed)), .53, 1.9)
    } else if (partA?.kind === 'ramp' || partB?.kind === 'ramp') {
      // Tiny changes of normal along a curved track register as low impulses.
      // Give roughness to the roll without playing a musical note at every seam.
      gain *= .025 + .93 * Math.min(1, speed ** 2)
    } else if (partA?.kind === 'domino' && partB?.kind === 'domino') {
      gain *= 1.24
    } else if ((partA?.kind === 'domino' || partB?.kind === 'domino') && (!partA || !partB)) {
      gain *= .66
    }
    // The hollow vessel determines the ringing modes. Trigger only on
    // recorded contacts, never on a catch or crossing the rim.
    const shell = type==='impact' ? [partA,partB].find(p=>p?.kind==='mug'||p?.kind==='ladle'||p?.kind==='lid') : undefined
    const vessel=shell?.kind as Cue['vessel']
    if(shell) {
      pitch=sizePitch(shell)
      duration=.79
    }
    result.push({start,duration,gain,position:pos,kind:type,primary,secondary,pitch,speed,seed,attack,wheel,vessel})
  }
  // Match Studio's first recorded arrival within half a degree of the
  // seat. Allow a little play on older pins. A flap held off the stop
  // by a load must not click just because it has passed 168 degrees.
  for(const p of parts.values())if(p.kind==='sign'){
    const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
    for(let i=0;i<7;i++){
      const index=take.keys.indexOf(p.id+':'+i)
      if(index<0)continue
      const step=take.keys.length*7
      for(let j=index*7;j<take.samples.length;j+=step){
        const q=take.samples
        if(Math.abs(q[j+3]*c-q[j+5]*s)<.99999)continue
        const time=(j-index*7)/step/take.fps
        const sound=effect(p,time,[q[j],q[j+1],q[j+2]],1,1451+i)!
        sound.pitch=.852+.058*i
        result.push(sound)
        break
      }
    }
  }
  // Audible intervals come from the electrical trace, including later
  // switch cycles. Bound individual buffers for long sustained tones.
  for(const column of take.circuit??[]){
    const part=parts.get(column.id)!
    if(part.kind!=='buzzer' && part.kind!=='motor')continue
    const a=column.rows,buzz=part.kind==='buzzer'
    let start=-1,volume=0
    for(let i=0;i<=a.length;i+=4){
      const on=i<a.length && (buzz?a[i+3]>0:Math.abs(a[i+1])>5)
      const end=i===a.length?take.duration:a[i]/take.hz
      if(on){
        if(start<0)start=end
        volume=Math.max(volume,buzz?a[i+3]/10000:Math.min(1,Math.abs(a[i+1])/150))
      }else if(start>=0){
        while(end-start>1e-8){
          const cue=effect(part,start,part.pos,volume,1187+i)!
          cue.duration=Math.min(2,end-start)
          cue.gain*=Math.sqrt(volume)
          result.push(cue)
          start+=cue.duration
        }
        start=-1;volume=0
      }
    }
  }
  // A single real start/stop signal remains a separate metallic click.
  // Mesh noise follows the recorded shaft and dies away at a rack stop.
  for(const p of parts.values()){
    const teeth=p.kind==='clockmotor'?36:p.kind==='rack'?16:
      p.kind==='flywheel'?7:p.kind==='cam'?1:p.kind==='crank'?2:
      (p.kind==='spur'||p.kind==='bevel')&&p.tune!.engaged?p.tune!.input:0
    if(!teeth)continue
    const j=take.keys.indexOf(p.id+':0')*7
    if(j<0)continue
    const cue=effect(p,0,[take.samples[j],take.samples[j+1],take.samples[j+2]],1,173+j)!
    cue.gain=p.kind==='clockmotor'?.064:p.kind==='flywheel'?.093:teeth<=2?.113:.117
    bearing(take,p.id,cue,result,teeth)
  }
  flowSounds(take,parts,result)
  // Dense piles can produce hundreds of simultaneous taps. Keep the audible
  // foreground and reserve sufficient headroom for a true bell strike.
  const rank = (c: Cue) => c.gain + (c.kind === 'bell' || c.kind==='chime' || c.kind==='signal' ? 1 : 0)
  const duration = new Float32Array(Math.ceil(take.duration))
  const attacks = new Uint8Array(Math.ceil(take.duration * 20))
  return result.sort((a, b) => rank(b) - rank(a)).filter(c => {
    const second = Math.floor(c.start), bin = Math.floor(c.start * 20)
    if (attacks[bin] >= 7 || duration[second] + c.duration > 13) return false
    duration[second] += c.duration
    attacks[bin]++
    return true
  }).sort((a, b) => a.start - b.start)
}

/** Generate a damped sine using a two-sample recurrence instead of one sin call per sample. */
function ring(out: Float32Array, rate: number, modes: Mode[], pitch: number, gain: number) {
  for (const [frequency, amplitude, decay] of modes) {
    const step = tau * frequency * pitch / rate
    if (step > Math.PI * .94) continue
    const loss = Math.exp(-1 / (decay * rate))
    const a = 2 * loss * Math.cos(step), b = -(loss * loss)
    let prev = -Math.sin(step) * amplitude * gain, current = 0
    const n = Math.min(out.length, Math.ceil(6 * decay * rate))
    for (let i = 0; i < n; i++) {
      out[i] += current
      const next = a * current + b * prev
      prev = current
      current = next
    }
  }
}

function roll(out: Float32Array, rate: number, cue: Cue) {
  const noise = hash(cue.seed)
  const contact = voices[cue.secondary]
  const freq = clamp(contact.modes[0][0], 160, 610) * cue.pitch
  const loss = Math.exp(-493 / rate)
  const a = 2 * loss * Math.cos(tau * freq / rate)
  const b = -(loss * loss)
  const excitation = Math.sin(tau * freq / rate) * .041
  // The board itself carries a lower, slower vibration than the surface
  // texture. Excite both with the same sequence of tiny rolling contacts.
  const bodyHz = clamp(freq * .57, 78, 162)
  const damp = Math.exp(-190 / rate)
  const c = 2 * damp * Math.cos(tau * bodyHz / rate), d = -damp * damp
  const bodyForce = Math.sin(tau * bodyHz / rate) * .02
  // A second, much shorter resonance comes from the thin wooden side rails.
  const chatterHz = clamp(contact.modes[2]?.[0] ?? 715, 530, 1420) * (.8 + .32 * cue.pitch)
  const chatterLoss = Math.exp(-930 / rate)
  const railA = 2 * chatterLoss * Math.cos(tau * chatterHz / rate)
  const railB = -chatterLoss * chatterLoss
  const railForce = Math.sin(tau * chatterHz / rate) * .10
  let rim = 0, lastRim = 0
  const irregularity = Math.min(900, 62 + cue.speed * 340) / rate
  const wheel = cue.wheel ?? {turn: 0, hz: 0}
  const brightness = (contact.click + voices[cue.primary].click) * .5
  let prev = 0, current = 0, surface = 0, lastBody = 0, body = 0
  for (let i = 0; i < out.length; i++) {
    const n = noise()
    const t = i / rate
    // Surface irregularities strike the board. A subtle change in load once
    // per revolution gives the ear a way to follow the speeding marble.
    const turn = wheel.turn + (t - cue.attack) * wheel.hz
    const load = .8 + .55 * Math.max(0, Math.cos(tau * turn)) ** 8
    const spot = noise()
    const grain = n * load * (spot > 1 - irregularity * .09 ? 9 : spot > 1 - irregularity * 2 ? 3.2 : .08)
    const next = a * current + b * prev + excitation * grain
    const support = c * body + d * lastBody + bodyForce * grain
    lastBody = body
    body = support
    prev = current
    current = next
    const nextRim = railA * rim + railB * lastRim + railForce * grain
    lastRim = rim
    rim = nextRim
    surface += (grain - surface) * .219
    const u = t < cue.attack ? t / cue.attack : (cue.duration - t) / (cue.duration - cue.attack)
    const env = Math.sqrt(u * u * (3 - 2 * u))
    out[i] = env * (current + body + brightness * (rim + surface * .195 + grain * .009))
  }
}

// The recording contains separate averages over each 1/15 s interval.
// Crossfade runs of up to three intervals. A spill has a brighter spray
// and can be the only moving water, e.g. a closed stopcock overflowing.
function flowSounds(take:Take,parts:Map<string,Part>,result:Cue[]){
  for(const [index,{id,rows}] of (take.water?.levels??[]).entries()){
    const part=parts.get(id)!
    const opening=take.hits.find(h=>h.type==='signal'&&h.a===id)?.t??0
    const amount=(i:number)=>rows[i+1]+rows[i+2]
    for(let i=stride;i<rows.length;){
      if(!amount(i)){i+=stride;continue}
      const first=i,rates:number[]=[]
      let spill=0,peak=0
      while(i<rows.length&&rates.length<3&&amount(i)){
        spill+=rows[i+2]
        peak=Math.max(peak,amount(i))
        rates.push(amount(i))
        i+=stride
      }
      const begin=(first/stride-1)/waterHz
      const end=(i/stride-1)/waterHz
      const start=!spill&&opening>begin&&opening<end?opening:begin
      const pos=part.kind==='drain'||spill?localPoint(part,[0,part.height,0]):localPoint(part,port(part))
      const cue=effect(part,start,pos,peak,Math.imul(first+71,0x45d9f3b)^(index+1)*731)
      if(!cue)continue
      cue.flow={rates,offset:start-begin,spill:spill/rates.reduce((a,b)=>a+b,0)}
      cue.duration=end-start+.036
      cue.pitch*=.78+.48*rows[first]/10000
      cue.gain=.022+.166*Math.min(1,Math.sqrt(peak/820))
      result.push(cue)
    }
  }
}

// A short rising chirp from each entrained bubble, with independent
// birth times and decay constants. Only the actual mechanism signal
// plays the valve click, wheel knock or drive noise.
function playFlow(out:Float32Array,rate:number,cue:Cue,flow:NonNullable<Cue['flow']>){
  const noise=hash(cue.seed)
  const {spill,rates,offset}=flow
  const base=cue.signal==='drain'?245:cue.signal==='tank'?322:
    cue.signal==='siphon'?406:cue.signal==='gutter'?772:cue.signal==='sponge'?863:547
  const count=Math.ceil(cue.duration*(52+135*Math.min(1,cue.speed/1100)))
  for(let j=0;j<count;j++){
    const at=Math.floor((noise()+1)*.5*out.length)
    const hz=base*cue.pitch*2**(noise()*1.14+.52)
    const level=.162+.104*noise(),life=.005+.003*noise()+2/hz
    const n=Math.min(out.length-at,Math.ceil(rate*life*4))
    const scale=tau*hz/rate
    let phase=0
    for(let i=0;i<n;i++){
      const u=i/(rate*life)
      phase+=scale*(1+.133*u)
      out[at+i]+=level*Math.sin(phase)*Math.min(1,u*7)*Math.exp(-u)
    }
  }
  let fine=0,body=0
  for(let i=0;i<out.length;i++){
    const t=i/rate,x=(t+offset)*waterHz
    const k=Math.min(rates.length-1,Math.floor(x))
    const q=rates[k]+((rates[k+1]??rates[k])-rates[k])*(x-k)
    const gain=Math.sqrt(q/cue.speed)*Math.sin(Math.min(1,t/.036,(out.length-i-1)/(.036*rate))*Math.PI*.5)
    const drop=noise()
    fine+=(drop-fine)*.38
    body+=(fine-body)*.062
    out[i]=gain*(out[i]+body*.38+(fine-body)*.235+(drop-fine)*(.037+.083*spill))
  }
}

function playEffect(out:Float32Array,rate:number,cue:Cue) {
  const noise=hash(cue.seed)
  let low=0,air=0,phase=0
  if(cue.signal==='sign'){
    ring(out,rate,[[487,.71,.011],[1811,.23,.024],[3580,.34,.009]],cue.pitch,.82)
    ring(out.subarray(Math.floor(rate*.017)),rate,voices.ivory.modes,cue.pitch,.42)
  }
  if(cue.signal==='clapper'||cue.signal==='drawbridge'||cue.signal==='trapdoor'){
    const slap=cue.signal==='clapper'
    ring(out,rate,slap?voices.maple.modes:voices.walnut.modes,cue.pitch,1.08)
    ring(out.subarray(Math.floor(rate*(slap?.004:.037))),rate,slap?voices.walnut.modes:voices.brass.modes,
      cue.pitch*(slap?1.84:.961),slap?.74:.38)
  }
  if(cue.signal==='spotlight')ring(out,rate,[[1447,.43,.016],[1821,.279,.032]],cue.pitch,.625)
  if(cue.signal==='disco')ring(out,rate,[[1872,.43,.22],[2112,.33,.16],[3340,.22,.21]],1,.34)
  if(cue.signal==='lift'&&cue.ride?.first!==false||cue.signal==='stage')ring(out,rate,voices.brass.modes,cue.pitch,.33)
  if(cue.signal==='reed')ring(out,rate,[[3612,.75,.023],[1911,.24,.016]],cue.pitch,.47)
  if(cue.signal==='magnet'||cue.signal==='solenoid')ring(out,rate,voices.steel.modes,cue.pitch,.72)
  if(cue.signal==='pad')ring(out,rate,voices.ivory.modes,cue.pitch,.73)
  if(cue.signal==='ladder'||cue.signal==='horse')ring(out,rate,voices.maple.modes,cue.pitch,.87)
  if(cue.signal==='cradle')ring(out,rate,[[2182,.71,.095],[3416,.329,.06],[4472,.21,.03]],cue.pitch,.82)
  if(cue.signal==='penguin')ring(out,rate,[[914,.6,.16],[1215,.48,.128]],cue.pitch,.72)
  if(cue.signal==='jackbox')ring(out,rate,voices.walnut.modes,cue.pitch,.54)
  if(cue.signal==='cork')ring(out,rate,[[380,.49,.032],[774,.32,.053]],cue.pitch,.6)
  if(cue.signal==='stopcock')ring(out,rate,[[1333,.31,.033],[2570,.12,.034]],cue.pitch,.33)
  if(cue.signal==='waterwheel')ring(out,rate,voices.walnut.modes,cue.pitch,.54)
  if(cue.signal==='screw')ring(out,rate,voices.steel.modes,cue.pitch,.19)
  if(cue.signal==='gong'){
    ring(out,rate,[[440,.71,.99],[446,.28,.84],[644,.31,.786],[879,.18,.606],
      [1402,.29,.45],[2391,.24,.392],[3851,.143,.202],[4422,.08,.134]],cue.pitch,.65)
    ring(out.subarray(Math.floor(rate*.021)),rate,[[435,.16,.795],[910,.31,.26]],cue.pitch,.68)
  }
  if(cue.signal==='singingbowl')
    ring(out,rate,[[440,.71,.96],[444,.37,.87],[1212,.22,.71],[2327,.184,.54],[4357,.12,.227]],cue.pitch,.78)
  if(cue.signal==='triangle')
    ring(out,rate,[[440,.394,.91],[725,.42,.49],[1161,.34,.63],[1616,.32,.54],[2091,.26,.4],
      [2124,.186,.388],[2881,.19,.175],[3218,.16,.246]],cue.pitch,.65)
  if(cue.signal==='snare')ring(out,rate,[[206,.79,.087],[328,.49,.08],[572,.144,.069],[1267,.123,.052]],cue.pitch,.84)
  if(cue.signal==='castanets'){
    ring(out,rate,[[802,.64,.027],[1469,.47,.038],[2334,.356,.023],[4598,.278,.019]],cue.pitch,.85)
    ring(out.subarray(Math.floor(rate*.018)),rate,voices.walnut.modes,cue.pitch*1.98,.58)
  }
  if(cue.signal==='musicbox'||cue.signal==='kalimba'){
    const box=cue.signal==='musicbox'
    ring(out,rate,box?[[440,.77,.353],[882,.18,.208],[1217,.083,.167],[2611,.261,.048],[4502,.13,.021]]:
      [[440,.81,.207],[874,.175,.064],[2395,.26,.041],[5460,.147,.027]],cue.pitch,.936)
    ring(out,rate,voices.walnut.modes,.814,box?.093:.183)
  }
  if(cue.signal==='cymbal'||cue.signal==='tambourine'){
    const full=cue.signal==='cymbal'
    for(let i=0;i<24;i++){
      const l=full?.648:.072
      const f=full?440+i*283+noise()*119:1540+i*289+noise()*142
      ring(out,rate,[[f,.142+noise()*.047,l*(1-i*.035)]],cue.pitch,.88)
    }
  }
  if(cue.signal==='confetti') ring(out,rate,[[201,.72,.035],[340,.31,.023],[582,.22,.02]],cue.pitch,.9)
  if(cue.signal==='flag'||cue.signal==='bolt') ring(out,rate,voices.steel.modes,cue.pitch,.54)
  if(cue.signal==='stapler'||cue.signal==='pen'){
    ring(out,rate,voices.steel.modes,cue.pitch,.48)
    ring(out.subarray(Math.floor(rate*.027)),rate,voices.ivory.modes,cue.pitch,.65)
  }
  if(['ruler','clothespin','switchtrack','flap'].includes(cue.signal??'')){
    ring(out,rate,maple.modes,cue.pitch,.81)
    ring(out,rate,[[1200,.17,.028],[1850,.12,.021]],cue.pitch,.95)
  }
  if(cue.signal==='pencilcase'){
    ring(out,rate,[[178,.68,.054],[325,.46,.046],[428,.2,.031],[1087,.22,.022]],cue.pitch,.88)
    ring(out.subarray(Math.floor(rate*.038)),rate,voices.brass.modes,cue.pitch,.36)
  }
  if(cue.signal==='pingpong')ring(out,rate,[[1367,.34,.029],[2080,.45,.041],[4432,.32,.034]],1,.68)
  if(cue.signal==='vane'||cue.signal==='shutter')ring(out,rate,maple.modes,cue.pitch,.62)
  if(cue.signal==='ratchet'||cue.signal==='escapement'){
    const tooth=cue.signal==='ratchet'
    ring(out,rate,tooth?[[1431,.69,.012],[3162,.38,.023],[4174,.16,.012]]:
      [[780,.52,.021],[1827,.48,.032],[3711,.39,.014]],cue.pitch,.864)
    ring(out,rate,voices.walnut.modes,cue.pitch,.43)
  }
  if(!cue.bearing&&['spur','bevel','geneva','crank','rack','cam','clockmotor'].includes(cue.signal??'')){
    ring(out,rate,voices.brass.modes,cue.pitch*.676,.53)
    ring(out,rate,maple.modes,cue.pitch,.38)
  }
  if(cue.signal==='toaster') {
    ring(out,rate,[[384,.66,.041],[962,.35,.052],[2904,.19,.031]],cue.pitch,.82)
    ring(out,rate,maple.modes,cue.pitch,.44)
  }
  if(cue.signal==='trampoline')ring(out,rate,[[151,.72,.08],[333,.44,.066],[912,.21,.019]],cue.pitch,.82)
  if(['cord','pulley','tackle','drum'].includes(cue.signal??''))
    ring(out,rate,[[292,.54,.044],[620,.26,.024],[1320,.22,.038]],cue.pitch,.86)
  if(cue.signal==='measure'||cue.signal==='springscale')ring(out,rate,voices.steel.modes,cue.pitch,.62)
  if(cue.signal==='cup') ring(out,rate,maple.modes,cue.pitch,.68)
  for(let i=0;i<out.length;i++){
    const t=i/rate,u=t/cue.duration
    const n=noise()
    low+=(n-low)*.25
    air+=(low-air)*.052
    const hiss=low-air
    switch(cue.signal){
      case 'lift':case 'stage':case 'curtains':case 'trolley':{
        const rail=cue.signal==='trolley',fabric=cue.signal==='curtains'
        if(cue.ride){
          const {rate:fps,rates,offset}=cue.ride
          const at=t*fps+offset,k=Math.min(rates.length-2,Math.floor(at))
          const speed=rates[k]+(at-k)*(rates[k+1]-rates[k])
          const hz=rail?163+5.73*speed:87+3.26*speed
          phase+=tau/rate*hz
          const tick=Math.cos(.5*phase/(rail?12:19))**10
          const level=Math.min(1,Math.sqrt(speed/(rail?42:16)))
          out[i]+=level*((rail?.146:.113)*Math.sin(phase)+.051*Math.sin(phase*3)
            +hiss*((rail?.495:.37)+.35*tick))
          break
        }
        const flutter=Math.cos(tau*(rail?5+9*u:6.25)*t)
        phase+=tau/rate*(rail?186+366*u:fabric?119+12*flutter:94+14*flutter)
        out[i]+=(Math.sin(phase)*(fabric?.082:.266)+.057*Math.sin(phase*3)
          +hiss*(fabric?.951:.512))*(.814+.186*flutter)*Math.sqrt(Math.max(0,Math.sin(Math.PI*u)))
        break
      }
      case 'sign':case 'spotlight':case 'clapper':case 'trapdoor':case 'drawbridge':
        out[i]+=(n-low)*Math.exp(-t*(cue.signal==='clapper'?86:195))*(cue.signal==='clapper'?.718:.284)
        break
      case 'buzzer':{
        phase+=tau/rate*cue.pitch*440
        const membrane=Math.tanh(2.71*Math.sin(phase)+.47*Math.sin(2*phase))
        out[i]+=(membrane*.48+.144*Math.sin(phase*3)+.076*hiss)*(.91+.09*Math.sin(94*t))
        break
      }
      case 'motor':{
        phase+=tau/rate*(168+6.6*Math.sin(131*t))
        out[i]+=.31*Math.sin(phase)+.148*Math.sin(phase*5)+.72*hiss
        break
      }
      case 'magnet':case 'solenoid':case 'reed':case 'pad':
        out[i]+=(n-low)*Math.exp(-191*t)*.28
        break
      case 'locomotive':{
        const v=u*2%1
        out[i]+=(low+(n-air)*.22)*Math.exp(-5*v)*Math.min(1,v*37)*.87
        break
      }
      case 'cradle':case 'penguin':case 'ladder':case 'horse':
        out[i]+=(n-low)*Math.exp(-167*t)*.33
        break
      case 'top':case 'yoyo':case 'jackbox':case 'duck':{
        const f=cue.signal==='jackbox'?429+238*Math.cos(t*62)*Math.exp(-5*t):
          cue.signal==='yoyo'?481+536*u:cue.signal==='duck'?493+74*Math.sin(16*u):202-111*u
        phase+=tau/rate*cue.pitch*f
        out[i]+=(Math.sin(phase)+.33*Math.sin(phase*2)+.18*(n-air))*Math.exp(-3.2*u)*Math.min(1,u*22)*
          (cue.signal==='duck'?.32+.31*Math.cos(u*14):.41)
        break
      }
      case 'tank':case 'stopcock':case 'gutter':case 'waterwheel':case 'siphon':case 'wateringcan':
      case 'cork':case 'sponge':case 'drain':case 'screw':{
        const id=cue.signal
        const base=id==='tank'?174:id==='drain'?148:id==='gutter'?461:id==='siphon'?209:
          id==='sponge'?735:id==='wateringcan'?534:id==='cork'?316:id==='stopcock'?394:262
        // One displacement at release. The continuous noise is driven
        // separately by the recorded flow and overflow volumes.
        phase+=tau/rate*base*(.807+.62*(1-Math.exp(-23*t)))*cue.pitch
        out[i]+=(Math.sin(phase)*.224+.52*hiss+.081*(n-low))*
          Math.min(1,t*245)*Math.exp(-t*(id==='cork'?29:37))
        break
      }
      case 'snare':
        out[i]+=(n-low)*Math.exp(-u*5.2)*(.72+.38*Math.cos(614*t))
        break
      case 'maraca':case 'tambourine':{
        const grain=Math.cos((137+.4*cue.speed)*t+Math.sin(62*t))**8
        out[i]+=(n-low)*(.21+.893*grain)*Math.exp(-6*u)
        break
      }
      case 'castanets':case 'cymbal':case 'triangle':case 'gong':
        out[i]+=(n-air)*(cue.signal==='cymbal'?.44:.21)*Math.exp(-(cue.signal==='cymbal'?6:63)*t)
        break
      case 'fan':
        phase+=tau/rate*(67+39*(1-Math.exp(-8*t)))
        out[i]+=(Math.sin(phase)*.34+Math.sin(phase*3)*.131+hiss*.32)*Math.sin(Math.PI*u)**.52
        break
      case 'whistle':
        phase+=tau/rate*(818-63*Math.exp(-52*t)+Math.sin(35*t)*3.1)*cue.pitch
        out[i]+=(Math.sin(phase)*.72+.11*Math.sin(phase*2)+.087*Math.sin(phase*3)+.19*hiss)*
          Math.min(1,t*59)*Math.min(1,(1-u)*7)
        break
      case 'parachute':case 'windsock':case 'sailcart':case 'glider':
        out[i]+=hiss*(.48+.38*Math.sin(t*46+Math.sin(t*23))**8)*Math.sin(Math.PI*u)
        break
      case 'balloon':
        phase+=tau/rate*(591+251*Math.sin(t*47))
        out[i]+=Math.sin(phase)*.37*Math.sin(Math.PI*u)**4
        break
      case 'clockmotor':case 'rack':case 'bevel':case 'spur':case 'flywheel':case 'cam':case 'crank':
      case 'whisk':case 'spinner': {
        if(cue.bearing){
          const {rates,rate:fps,offset}=cue.bearing
          const at=t*fps+offset,k=Math.min(rates.length-2,Math.floor(at))
          const speed=rates[k]+(at-k)*(rates[k+1]-rates[k])
          phase+=speed/rate
          if(cue.signal==='flywheel'||cue.signal==='cam'||cue.signal==='crank'){
            const fly=cue.signal==='flywheel'
            const pulse=Math.cos(.5*phase*cue.bearing.teeth!)**12
            const spin=fly?.17*Math.sin(7*phase)+.043*Math.sin(21*phase):0
            out[i]+=(spin+(fly?hiss:low)*(.14+pulse*.57))*Math.min(1,speed/9)
            break
          }
          if(cue.bearing.teeth){
            const a=phase*cue.bearing.teeth
            const tap=Math.cos(a*.5)**14,wind=cue.signal==='clockmotor'
            const tone=Math.sin(a*2)+.4*Math.sin(a*5)
            out[i]+=(tone*(wind?.09:.046)+hiss*(.136+.56*tap)+(n-low)*tap*(wind?.049:.14))*Math.min(1,speed/7)
            break
          }
          const whisk=cue.signal==='whisk',teeth=whisk?6:32
          const pulse=Math.cos((whisk?3:2)*phase)**8
          const hum=.098*Math.sin(teeth*phase)+.029*Math.sin(2*teeth*phase)
          out[i]+=(hum+hiss*(.24+.52*pulse))*Math.min(1,speed/(whisk?11:8))
          break
        }
        if(cue.signal!=='whisk'&&cue.signal!=='spinner'){
          out[i]+=low*.72*Math.exp(-45*t)
          break
        }
        const f=cue.signal==='whisk'?25:14
        out[i]+=hiss*(.23+.46*Math.cos(f*t*(1-u*.31)*Math.PI)**12)*(1-u)
        break
      }
      case 'spring':case 'doorstop': {
        const door=cue.signal==='doorstop'
        const wobble=Math.sin(tau*t*(door?9.8:17)*cue.pitch)
        phase+=tau/rate*(door?178:377)*cue.pitch*(1+.29*wobble*Math.exp(-t*3))
        out[i]+=(Math.sin(phase)*.52+Math.sin(phase*2.091)*.24+Math.sin(phase*3.47)*.14)*
          Math.exp(-u*4.32)*(.76+.24*wobble)+hiss*.36*Math.exp(-t*76)
        break
      }
      case 'measure':case 'drum':out[i]+=hiss*(.35+.63*Math.cos(t*147)**6)*(1-u);break
      case 'blower': {
        phase+=tau/rate*(370+111*Math.sin(u*3.47)+8*Math.sin(t*56))*cue.pitch
        out[i]=(.46*Math.sin(phase)+.19*Math.sin(phase*2)+.18*Math.sin(phase*3)+.21*hiss)*Math.min(1,u*19,(1-u)*7)
        break
      }
      case 'confetti':
        out[i]+=low*1.35*Math.exp(-42*t)+hiss*(.025+.32*Math.max(0,noise())**11)*(1-u)
        break
      case 'bellows': case 'candle':
        out[i]=(air*2.7+hiss*.58)*Math.min(1,14*u)*Math.exp(-u*3.1)
        break
      case 'pinwheel':
        out[i]=hiss*(.18+.86*Math.cos(t*62)**6)*(1-u)
        break
      default:out[i]+=low*.72*Math.exp(-45*t)
    }
    out[i]*=Math.min(1,i/(.0009*rate),(1-u)*22)
  }
  return out
}

/** Deterministic mono Foley for one event. Streaming and offline rendering share this path. */
export function synthesize(cue: Cue, rate: number) {
  const out = new Float32Array(Math.ceil(cue.duration * rate))
  if(cue.signal) {
    if(cue.flow)playFlow(out,rate,cue,cue.flow)
    else playEffect(out,rate,cue)
    return out
  }
  if (cue.kind === 'roll') {
    roll(out, rate, cue)
    return out
  }
  const noise = hash(cue.seed)
  const v1 = voices[cue.primary], v2 = voices[cue.secondary]
  if(cue.vessel) {
    const modes:Mode[]=cue.vessel==='mug'?[[947,.68,.149],[1448,.41,.085],[2807,.35,.047],[5408,.21,.057]]:
      cue.vessel==='lid'?[[471,.51,.174],[727,.4,.14],[731,.3,.135],[1783,.32,.073],[3311,.17,.052]]:
        [[827,.67,.092],[1815,.54,.08],[2455,.39,.066],[5624,.21,.034]]
    ring(out,rate,modes,cue.pitch,.83)
    ring(out,rate,v2.modes,cue.pitch,.17)
  } else if (cue.kind === 'chime') {
    // A clear fundamental and quickly decaying upper bending modes. Hollow
    // out the attack compared with the beating modes of a struck shell.
    const steel=cue.primary==='steel'
    ring(out,rate,[[880,.86,steel ? .39 : .31],[2426,.34,.137],[4754,.19,.072],
      [7864,.09,.032]],cue.pitch,.82)
    ring(out,rate,maple.modes,.92,.13)
  } else if (cue.kind === 'bell') {
    ring(out, rate, bell, cue.pitch, .81)
    ring(out, rate, maple.modes, .9, .26)
  } else {
    ring(out, rate, v1.modes, cue.pitch, .44)
    ring(out, rate, v2.modes, cue.pitch * 1.047, .42)
    ring(out, rate, [[124, .34, .018], [238, .21, .012]], .9, .47)
  }
  const hardness = (v1.click + v2.click) * .5
  const contact = cue.kind === 'bell' ? .4 : cue.kind==='chime' ? .25 : hardness * 1.14
  let onset = contact * 1.58, tail = .45 * contact, low = 0, warmth = 0
  const clickLoss = Math.exp(-976 / rate), burstLoss = Math.exp(-161 / rate)
  const attack = cue.attack * rate
  const fade = .009 * rate
  for (let i = 0; i < out.length; i++) {
    if (i < rate * .055) {
      low += (noise() - low) * clamp(hardness * .99, .12, .72)
      warmth += (low - warmth) * .068
      out[i] += low * onset + (low + warmth * 4) * tail
      onset *= clickLoss
      tail *= burstLoss
    }
    out[i] *= Math.min(1, i / attack, (out.length - 1 - i) / fade)
  }
  return out
}
