import type { Shot, Take, View } from '../model.ts'
import { blocked, obstacles, type Obstacle } from './visibility.ts'
import { mix, timeline, type Beat } from './timeline.ts'
import { stageAngle } from './showcase.ts'
import { sequences, sample, type Sequence } from './editing.ts'
import { ease, choreography, project, receivingCup, mixer, percussion, type Lens, type Keyframe } from './framing.ts'
import { add, diff as sub } from '../props/skin.ts'

interface Framing { fov: number; frames: Keyframe[] }
interface Plan { beats: Beat[]; sequences: Sequence[]; blockers: Obstacle[]; views: Map<number, CameraShot[]> }

const plans = new WeakMap<Take, Plan>()

function plan(take: Take) {
  let result = plans.get(take)
  if (!result) {
    const beats = timeline(take)
    result = {beats, sequences: sequences(beats), blockers: obstacles(take), views: new Map()}
    plans.set(take, result)
  }
  return result
}

/** Navigation keeps every chapter, including those inside a single shot. */
export function chapters(take: Take): Shot[] {
  return plan(take).beats.map(({t, label}) => ({t, label}))
}

// Existing callers used "shots" for the filmstrip.
export const shots = chapters

export function thumbnailTimes(take: Take): number[] {
  return plan(take).beats.map(c => Math.max(c.t, Math.min(c.end - .001, c.thumbnail)))
}

function lensFor(cut: Beat, room: boolean): Lens {
  if(cut.span!==undefined)switch(cut.kind){
    case 'book':return {yaw:-.34,tilt:.499,fov:32}
    case 'trapdoor':return {yaw:.546,tilt:.269,fov:33}
    case 'trolley':return {yaw:-.256,tilt:.227,fov:34}
    case 'musicbox':return {yaw:-.608,tilt:.459,fov:29}
    case 'motor':case 'spur':return {yaw:-.469,tilt:.343,fov:29}
    case 'wateringcan':return {yaw:.442,tilt:.238,fov:31}
    case 'cork':return {yaw:.695,tilt:.404,fov:28}
    case 'curtains':return {yaw:-.074,tilt:.082,fov:32}
    case 'duck':return {yaw:.333,tilt:.269,fov:33}
    case 'bellows':return {yaw:.326,tilt:.274,fov:29}
    case 'candle':return {yaw:-.372,tilt:.137,fov:26}
  }
  switch (cut.kind) {
    case 'wide': return {yaw: -.45, tilt: .55, fov: 34}
    case 'pulley':case 'tackle':return {yaw:.824,tilt:.231,fov:29}
    case 'trampoline':return {yaw:-.19,tilt:.36,fov:29}
    case 'doorstop':return {yaw:-.25,tilt:.19,fov:29}
    case 'stopcock':return {yaw:.391,tilt:.153,fov:33}
    case 'waterwheel':case 'tank':return {yaw:.23,tilt:.142,fov:33}
    case 'cork':case 'gutter':return {yaw:-.34,tilt:.336,fov:30}
    case 'reed':return {yaw:-.396,tilt:.422,fov:28}
    case 'motor':return {yaw:-.327,tilt:.231,fov:31}
    case 'buzzer':return {yaw:.516,tilt:.324,fov:32}
    case 'lamp':return {yaw:.39,tilt:.223,fov:28}
    case 'railway':return {yaw:-.254,tilt:.941,fov:33}
    case 'locomotive':case 'duck':return {yaw:.365,tilt:.266,fov:33}
    case 'penguin':case 'horse':return {yaw:-.291,tilt:.232,fov:29}
    case 'jackbox':return {yaw:-.644,tilt:.211,fov:31}
    case 'ladder':return {yaw:-.71,tilt:.294,fov:34}
    case 'musicbox':return {yaw:-.324,tilt:.645,fov:32}
    case 'kalimba':case 'snare':case 'singingbowl':return {yaw:.41,tilt:.848,fov:33}
    case 'gong':case 'triangle':return {yaw:-.917,tilt:.361,fov:31}
    case 'fan':case 'shutter':return {yaw:.814,tilt:.351,fov:33}
    case 'parachute':return {yaw:.193,tilt:.182,fov:32}
    case 'sailcart':return {yaw:-.49,tilt:.393,fov:29}
    case 'geneva':return {yaw:.44,tilt:.819,fov:33}
    case 'catch':return {yaw:-.285,tilt:1.336,fov:26}
    case 'flywheel':return {yaw:.593,tilt:.196,fov:32}
    case 'clockmotor':case 'spur':case 'bevel':return {yaw:.644,tilt:.411,fov:32}
    case 'toaster':case 'toast':case 'ladle':return {yaw:.43,tilt:.341,fov:29}
    case 'egg':case 'lid':return {yaw:.29,tilt:.395,fov:32}
    case 'mug':case 'spinner':return {yaw:.21,tilt:.98,fov:28}
    case 'loop':return {yaw:-.11,tilt:.135,fov:33}
    case 'spiral':return {yaw:-.46,tilt:.53,fov:32}
    case 'switchtrack':return {yaw:.42,tilt:.16,fov:29}
    case 'drop': return {yaw: 0, tilt: .57, fov: 35}
    case 'domino': return {yaw: -.73, tilt: .23, fov: 32}
    case 'pendulum': return {yaw: .52, tilt: room ? 1.08 : .38, fov: 29}
    case 'lever': return {yaw: -.12, tilt: .23, fov: 30}
    case 'strike':return {yaw:-.321,tilt:.616,fov:29}
    case 'chime': return {yaw:.81,tilt:.56,fov:30}
    case 'clothespin': return {yaw:-.34,tilt:.63,fov:29}
    case 'pencilcase':return {yaw:-.41,tilt:.81,fov:30}
    case 'cup': return {yaw:.44,tilt:.72,fov:30}
    case 'confetti': return {yaw:-.28,tilt:.23,fov:29}
    case 'bell': return {yaw: .43, tilt: .25, fov: 28}
    default: {
      const direction = cut.points.at(-1)!.p[0] - cut.points[0].p[0]
      const side = direction < 0 ? 1 : -1
      return {yaw: side * (room ? .69 : .43), tilt: room ? .73 : .55, fov: 32}
    }
  }
}

function preferred(take: Take, sequence: Sequence, aspect:number): Lens {
  const {beats, points} = sequence
  const room = take.machine.space === 'room'
  const first = beats[0]
  if(first.threshold){
    const {screen,side}=first.threshold
    return {yaw:screen.yaw+side*Math.PI/2,tilt:.29,fov:32}
  }
  const band=percussion(take,sequence)
  if(band){
    const {p,player}=band
    if(p.kind==='singingbowl')return {yaw:p.yaw+.4,tilt:Math.atan2(p.height,p.length*.173),fov:31}
    if(p.kind==='cymbal')return {yaw:p.yaw+.331,tilt:.48,fov:32}
    const side=player&&(player.pos[0]-p.pos[0])*Math.cos(p.yaw)-(player.pos[2]-p.pos[2])*Math.sin(p.yaw)>0?1:-1
    return {yaw:p.yaw+side*.89,tilt:.241,fov:31}
  }
  const gear=take.machine.parts.find(p=>p.kind===(first.kind==='weight'?'cam':first.kind)&&points.some(f=>f.subject===p.id))
  if(first.reframe&&gear){
    if(gear.kind==='spotlight'){
      if(points.some(p=>p.contact))return {yaw:gear.yaw+.476,tilt:.331,fov:33}
      const angle=gear.tune!.tilt*Math.PI/180
      const floor=(gear.pos[1]+gear.height-.019)/gear.length
      const low=angle>1&&floor<2.1
      return {yaw:gear.yaw+1.068,tilt:Math.max(-floor*.204,Math.min(.816,-angle*.692)),fov:low?45:28}
    }
    if(gear.kind==='pad'&&points.some(f=>f.contact)){
      const bulb=take.machine.parts.find(p=>p.kind==='lamp'&&points.some(f=>f.subject===p.id))
      if(bulb){
        const x=bulb.pos[0]-gear.pos[0],z=bulb.pos[2]-gear.pos[2]
        return {yaw:Math.atan2(-z,x)+(x<0?Math.PI:0),tilt:.53,fov:32}
      }
    }
    if(gear.kind==='disco')return {yaw:gear.yaw+.461,tilt:.241,fov:29}
    if(gear.kind==='candle')return {yaw:gear.yaw+.414,tilt:.157,fov:29}
    // Keep a printed face in view. Both film sets and the workshop
    // already remove the near wall when shooting from outside.
    if(gear.kind==='sign')return {yaw:gear.yaw+.062,tilt:.104,fov:31}
    if(gear.kind==='clapper'){
      const side=room&&gear.pos[2]<-1.42&&Math.sin(gear.yaw)<0?-1:1
      return {yaw:gear.yaw+.26*side,tilt:.181,fov:31}
    }
    if(gear.kind==='curtains'){
      // Both sides are dressed. Beyond the rear wall, use the other
      // face instead of shortening the lens until the frame is cropped.
      const angle=Math.min(.32,.061+.118*Math.max(0,gear.height-gear.length*.713))
      let yaw=gear.yaw+Math.PI-angle
      const radius=points[0].radius
      const range=1.04*Math.max(radius/.60,Math.max(radius,(first.span??0)*.5)/(.8*aspect))
      const available=(yaw:number)=>{
        const rear=room?-2.35:-.46
        const across=Math.sin(yaw),depth=Math.cos(yaw)
        return Math.min(depth<-.001?(rear-gear.pos[2])/depth:room&&depth>.001?(3.28-gear.pos[2])/depth:Infinity,
          room&&Math.abs(across)>.001?(Math.sign(across)*3.42-gear.pos[0])/across:Infinity)
      }
      const reach=range/Math.tan(16*Math.PI/180)
      if(reach>available(yaw)&&available(yaw+Math.PI)>available(yaw))yaw+=Math.PI
      const fov=Math.max(32,Math.min(105,Math.atan2(range,available(yaw)*.97)*360/Math.PI))
      return {yaw,tilt:.097,fov}
    }
    if(gear.kind==='stage'){
      if(take.machine.parts.some(p=>p.kind==='cord'&&p.ends?.some(e=>e?.part===gear.id))){
        // Stay on the load side of the turntable. Offset towards
        // the nearer wing so both ends remain distinct in profile.
        const load=points.findLast(p=>p.subject!==gear.id)
        if(load){
          const [x,,z]=sub(load.p,gear.pos)
          if(first.departure){
            // See the weight from the side it leaves. Look down on
            // the swing so the rim cannot hide the return leg.
            return {yaw:first.departure.yaw,tilt:first.t ? 1.115 : .396,fov:29}
          }
          return {yaw:Math.atan2(x,z)+(x<0?.973:-.973),tilt:.635,fov:30}
        }
      }
      const screen=take.machine.parts.find(p=>p.kind==='curtains')
      const [x,,z]=screen?sub(screen.pos,gear.pos):[0,0,0]
      const yaw=x||z?Math.atan2(x,z):gear.yaw+.42
      const wide=points.some(f=>f.contact&&f.subject===gear.id)
      return {yaw:stageAngle(points,gear.id,yaw,wide?.184:-.136),tilt:screen?wide?.271:.128:.476,fov:wide?33:29}
    }
    if(gear.kind==='musicbox')return {yaw:gear.yaw-.648,tilt:.735,fov:31}
    if(gear.kind==='drawbridge')return {yaw:gear.yaw+.087,tilt:.541,fov:33}
    if(gear.kind==='trapdoor')return {yaw:gear.yaw-.552,tilt:.262,fov:29}
    if(gear.kind==='marble'){
      // Look over the raised guide to see the rolling approach.
      if(take.machine.parts.some(p=>p.kind==='disco')&&take.machine.parts.some(p=>p.kind==='ramp'))
        return {yaw:-.279,tilt:.873,fov:28}
      return {yaw:-.628,tilt:.436,fov:28}
    }
    if(gear.kind==='bell')return {yaw:gear.yaw-.817,tilt:.161,fov:28}
    if(gear.kind==='trolley')return {yaw:gear.yaw-.284,tilt:.416,fov:32}
    if(gear.kind==='lift')return {yaw:gear.yaw+.543,tilt:.297,fov:32}
    if(gear.kind==='drum'||gear.kind==='tackle'){
      // Reversing the hoist exchanges the two strands. Either face
      // shows the action. Keep the workshop behind the falling weight.
      const drum=gear.kind==='drum',side=gear.yaw-(drum?.81:.526)
      return {yaw:Math.atan(Math.tan(side)),tilt:drum?.273:.499,fov:29}
    }
    if(gear.kind==='pulley')return {yaw:gear.yaw+.317,tilt:.161,fov:28}
    if(gear.kind==='pad'&&points.some(f=>f.contact&&f.subject!==gear.id))return {yaw:gear.yaw+.106,tilt:.312,fov:30}
    if(gear.kind==='motor'&&points.some(f=>f.contact&&take.machine.parts.some(p=>p.id===f.subject&&p.kind==='reed')))
      return {yaw:gear.yaw+.152,tilt:.412,fov:32}
    if(gear.kind==='motor')return {yaw:gear.yaw-.284,tilt:.181,fov:30}
    if(gear.kind==='solenoid')return {yaw:gear.yaw+.164,tilt:.245,fov:28}
    if(gear.kind==='buzzer')return {yaw:gear.yaw+.276,tilt:first.points[0].radius>.05?.488:.956,fov:28}
    if(gear.kind==='magnet')return {yaw:gear.yaw+.492,tilt:.284,fov:32}
    if(gear.kind==='reed')return {yaw:gear.yaw+Math.PI-.087,tilt:.147,fov:26}
    if(gear.kind==='coil')return {yaw:gear.yaw-.508,tilt:.37,fov:29}
    if(gear.kind==='pad')return {yaw:gear.yaw+2.641,tilt:.227,fov:33}
    if(gear.kind==='battery')return {yaw:gear.yaw+.197,tilt:.113,fov:30}
    if(gear.kind==='lamp')return {yaw:gear.yaw+(first.points[0].radius<first.points.at(-1)!.radius?.41:-.348),tilt:.171,fov:27}
    if(gear.kind==='wateringcan')return {yaw:gear.yaw+.254,tilt:.264,fov:32}
    if(gear.kind==='screw')return {yaw:gear.yaw+.341,tilt:.192,fov:30}
    if(gear.kind==='sponge')return {yaw:gear.yaw+.42,tilt:.54,fov:30}
    if(gear.kind==='drain')return {yaw:gear.yaw+.46,tilt:.71,fov:30}
    if(gear.kind==='siphon')return {yaw:gear.yaw+.21,tilt:.28,fov:30}
    if(gear.kind==='stopcock')return {yaw:gear.yaw+.751,tilt:.46,fov:30}
    if(gear.kind==='waterwheel')return {yaw:gear.yaw+.636,tilt:.29,fov:29}
    if(gear.kind==='gutter')return {yaw:gear.yaw+.458,tilt:.589,fov:31}
    if(gear.kind==='tank')return {yaw:gear.yaw+.546,tilt:.348,fov:31}
  }
  if(gear?.kind==='glider')return {yaw:gear.yaw-.52,tilt:.32,fov:32}
  if(gear?.kind==='ratchet')return {yaw:gear.yaw-.27,tilt:.228,fov:29}
  if(gear?.kind==='escapement')return {yaw:gear.yaw+.38,tilt:.158,fov:31}
  if(gear?.kind==='geneva')return {yaw:gear.yaw+.213,tilt:.98,fov:31}
  if(gear?.kind==='cam'||gear?.kind==='crank')return {yaw:gear.yaw-.387,tilt:.221,fov:31}
  if(gear?.kind==='flywheel'&&!take.machine.parts.some(p=>p.kind==='spur')){
    const driver=take.machine.parts.find(p=>p.id===gear.ends?.[0]?.part)
    const side=driver&&(driver.pos[0]-gear.pos[0])*Math.cos(gear.yaw)-(driver.pos[2]-gear.pos[2])*Math.sin(gear.yaw)>0?1:-1
    return {yaw:gear.yaw+side*(driver?.522:.28),tilt:.283,fov:31}
  }
  if(gear?.kind==='rack')return {yaw:gear.yaw-.27,tilt:.24,fov:31}
  if(gear?.kind==='spur')return {yaw:gear.yaw-.27,tilt:.26,fov:30}
  if(gear?.kind==='bevel')return {yaw:gear.yaw+1.09,tilt:.33,fov:32}
  const rotor=mixer(take,sequence)
  if(rotor?.kind==='spinner')return {yaw:.36+rotor.yaw,tilt:Math.atan2(rotor.height,rotor.length*.26),fov:29}
  if(rotor?.kind==='whisk')return {yaw:-.49+rotor.yaw,tilt:.24,fov:30}
  const guide = beats.find(b => b.kind === 'loop' || b.kind === 'spiral')
  if (guide) {
    const lens = lensFor(guide,room)
    const event = take.hits.find(h => h.type === 'signal' && h.t === guide.arrival)
    const rail = take.machine.parts.find(p => p.id === event?.a && p.kind === guide.kind)
    return {...lens, yaw: lens.yaw + (rail?.yaw ?? 0)}
  }
  if (first.kind === 'wide' && beats.length > 1) return lensFor(beats[1], room)
  const cup=receivingCup(take,sequence)
  if(cup){
    // Leave a clear sight line to a small ball near the inside of the lip.
    const inset=first.kind==='marble'?.19:.32
    return {yaw:cup.yaw+.21,tilt:Math.min(1.48,Math.atan2(cup.height,inset*cup.length)+.095),fov:29}
  }
  if(first.kind==='toast'){
    const oven=take.machine.parts.find(p=>p.kind==='toaster'&&points.some(f=>f.subject===p.id))
    const exchange=take.machine.parts.some(p=>p.kind==='ladle'&&points.some(f=>f.subject===p.id))
    if(oven&&!exchange)return {yaw:oven.yaw+.97,tilt:.24,fov:30}
  }
  if(first.kind==='lid'&&beats.some(b=>b.kind==='domino')){
    const row=take.machine.parts.find(p=>p.kind==='domino'&&points.some(f=>f.subject===p.id))
    if(row)return {yaw:row.yaw-.22,tilt:.51,fov:32}
  }
  if (first.kind === 'domino') {
    const row = take.machine.parts.find(p => p.kind === 'domino' && points.some(f => f.subject === p.id))
    const yaw = row?.yaw ?? 0
    return {yaw: Math.atan2(Math.sin(yaw) * Math.sign(Math.cos(yaw)), Math.abs(Math.cos(yaw))) - .35 * Math.sign(Math.cos(yaw)), tilt: room ? .94 : .4, fov: 32}
  }
  if (beats.some(b => b.kind === 'drop')) return {yaw: 0, tilt: .48, fov: 35}
  if (beats.some(b => b.kind === 'relay')) {
    return {yaw: points.at(-1)!.p[0] < points[0].p[0] ? .59 : -.59, tilt: 1.16, fov: 33}
  }
  return lensFor(first, room)
}

function assessment(shot: CameraShot, seq: Sequence, boxes: Obstacle[], aspect: number, before?: View) {
  const {frames, fov} = shot
  const spiral = seq.beats[0].kind === 'spiral'
  let cost = 0
  for (const [i, {eye}] of frames.entries()) {
    const prev = frames[i-1]?.eye ?? eye
    if (blocked(boxes, prev, eye)) return Infinity

    const t = shot.t + i / (frames.length - 1) * (shot.end - shot.t)
    const {p, subject} = sample(seq.path, t)
    // It is especially hard to rediscover a rider behind another turn
    // of a chute at the instant we switch lenses.
    if (blocked(boxes, p, eye, subject)) cost += spiral && (i < 3 || i >= frames.length-3) ? 5 : 1
  }
  for (const {t,p,radius,subject} of seq.points.concat(seq.beats.flatMap(b => b.companions ?? []))) {
    const view = interpolateView(shot, shot, t)
    const stage=seq.beats[0].departure?.stage
    if(stage&&subject!==stage.id){
      // A swinging weight outside the circumference can still
      // disappear behind its edge. Check the line of sight up to the
      // height of the deck, allowing for the radius of the weight.
      const [x,y,z]=sub(p,stage.pos),[u,v,w]=sub(view.eye,p)
      const reach=Math.min(1,(stage.height+.32*radius-y)/Math.max(v,1e-8))
      if(reach>0){
        const s=Math.max(0,Math.min(reach,-(u*x+w*z)/(u*u+w*w||1)))
        if(Math.hypot(x+s*u,z+s*w)<.5*stage.length+.28*radius)cost+=8
      }
    }
    if(seq.beats[0].threshold){
      // A tiny line of sight to the centre is not enough. Keep room
      // for the rolling sphere and the edges of the ramp and posts.
      const [x,,z]=sub(view.eye,p),d=Math.hypot(x,z)||1
      if(seq.beats[0].threshold.occludes(t,p,view.eye)||blocked(boxes,p,view.eye,subject))cost+=8
      for(const f of [-.8,.8]){
        const edge=add(p,[z/d,0,-x/d],radius*f)
        if(blocked(boxes,edge,view.eye,subject))cost+=.31
      }
    }
    const {x,y,scale} = project(view,p,aspect)
    if (scale <= 0 || x < .05 || x > .95 || y < .075 || y > (stage ? .925 : .80)) cost += 4
  }
  // A missed trigger matters more than a brief passage behind a post.
  for (const beat of seq.beats) for (const {t,p,subject,contact} of beat.companions ?? []) {
    if (blocked(boxes,p,interpolateView(shot,shot,t).eye,subject)) cost += contact ? frames.length+1 : 1
  }
  if (before) {
    const after = {...frames[0], fov}
    // On the cut from the rim to the full swing, match the weight,
    // which moves much farther than the midpoint of the line.
    const deck=seq.beats[0].departure?.stage
    const action=deck?seq.points.filter(f=>f.subject!==deck.id):seq.path
    const start = sample(action, seq.t), next = sample(action, seq.t+.12)
    const a = project(before, start.p, aspect), b = project(after, start.p, aspect)
    // Compare the same physical movement through both lenses. A
    // real reversal on the track must not count as an axis crossing.
    const u = project(before, next.p, aspect), v = project(after, next.p, aspect)
    const dx = u.x-a.x, dy = u.y-a.y, du = v.x-b.x, dv = v.y-b.y
    if (dx*du < -.00025 || dx*du + dy*dv < -.0005) cost += 3
    cost += Math.min(.25, Math.abs(Math.hypot(dx,dy)-Math.hypot(du,dv)))
    if (a.scale > 0 && b.scale > 0) cost += Math.hypot(a.x-b.x,a.y-b.y)*2 + Math.abs(Math.log(a.scale/b.scale))*.24
  }
  return cost
}

export interface CameraShot extends Framing, Shot { end: number }

/** If the next setup needs more space (often on a phone), start
 * opening out on the approach. Hold the same subject in the same part
 * of the frame at the join and re-check the full route before using it. */
function prepareCut(before: CameraShot, after: CameraShot, seq: Sequence, boxes: Obstacle[], aspect: number, room: boolean) {
  const end = before.frames.at(-1)!
  const p = seq.path.at(-1)!.p
  const a = project({...end,fov:before.fov}, p, aspect)
  const b = project({...after.frames[0],fov:after.fov}, p, aspect)
  if (a.scale <= 0 || b.scale <= 0 || a.scale/b.scale <= 1.24) return
  const opening = Math.log(a.scale / b.scale / 1.16)
  const length = before.end-before.t
  const span = Math.min(length, Math.max(.92, opening*1.95))
  const offset = sub(end.target,p)
  const frames = before.frames.map(({eye,target},i) => {
    const remaining = length*(1-i/(before.frames.length-1))
    const pull = Math.exp(opening*ease(1-remaining/span))-1
    const aim = add(target,offset,pull)
    return {eye: add(aim,sub(eye,target),1+pull), target: aim}
  })
  if (frames.some(f => f.eye[1]<.012 || room && Math.abs(f.eye[0])>4.12 || f.eye[2]< (room ? -2.35 : -.46))) return
  const cost = assessment({...before, frames}, seq, boxes, aspect)
  if (Number.isFinite(cost) && cost <= assessment(before,seq,boxes,aspect)) before.frames = frames
}

function compose(take: Take, plan: Plan, aspect: number) {
  const shots: CameraShot[] = []
  for (const [i, seq] of plan.sequences.entries()) {
    const {t,end,beats} = seq
    const previous = shots.at(-1)
    // The pool and the lens share a part ID, but lie at opposite
    // ends of the beam. A match here can point behind the lamp.
    const change=beats[0].reframe&&beats[0].kind==='spotlight'
    const match = previous && !change && plan.sequences[i-1].points.at(-1)!.subject === seq.points[0].subject
      ? interpolateView(previous, previous, t) : undefined
    const nominal = preferred(take,seq,aspect)
    const {yaw,tilt,fov} = nominal
    // A view down through a moving bowl hides the slice that lifts
    // it. Prefer seeing the transfer across the lip from the side.
    const serving=beats[0].kind==='toast'&&take.machine.parts.some(p=>
      p.kind==='toaster'&&seq.points.some(f=>f.subject===p.id))
    const frame = choreography(take, plan.sequences, i, aspect)
    let best: CameraShot | undefined, min = Infinity
    const angles = [[yaw,tilt],[yaw,.68],[0,.54],[-yaw,tilt],[.42,.84],[-.42,.84],[yaw,1.12],[-yaw,1.12],[0,1.12],[-1.12,.62],[1.12,.68],[0,1.33]]
    if(beats[0].departure){
      for(const pan of [yaw,yaw+Math.PI,yaw+Math.PI/2,yaw-Math.PI/2])angles.push([pan,1.28],[pan,1.435])
    }
    if(beats[0].threshold){
      // A stage opening is narrow enough that the usual front views
      // can look straight into the velvet. Work in the stage frame.
      angles.length=0
      for(const pan of [yaw,yaw+Math.PI])for(const offset of [0,.148,-.148,.278,-.278]){
        angles.push([pan+offset,tilt],[pan+offset,.537],[pan+offset,.113])
      }
    }
    if(beats[0].reframe&&['trapdoor','bell'].includes(beats[0].kind)){
      for(const pan of [-.35,.35,-.67,.67,-.948,.948])angles.push([pan,.175],[pan,.327])
      if(beats[0].kind==='trapdoor')angles.push([1.274,.515],[1.381,.293])
    }
    if(beats[0].reframe&&['sign','clapper'].includes(beats[0].kind)){
      angles.length=0
      for(const pan of [yaw,yaw-.29,yaw+.21,yaw-.535,yaw+.46])angles.push([pan,tilt],[pan,.326])
    }
    if(serving)angles.unshift([yaw,.16],[-yaw,.16],[yaw,.26],[-yaw,.26])
    if (beats[0].kind === 'spiral') angles.push([yaw,.16],[0,.12],[-yaw,.16],[-1.14,.24],[1.14,.24])
    if (beats[0].kind === 'switchtrack') {
      // Look along either face of a fork. A pillar or the helical run
      // above the junction can block a strike from the front.
      const fork=take.machine.parts.find(p=>p.kind==='switchtrack'&&seq.points.some(f=>f.subject===p.id))
      for(const pan of [0,-.94,.94,-.44,.44,Math.PI,Math.PI-.46,Math.PI+.46]){
        angles.push([pan+(fork?.yaw??0),.11],[pan+(fork?.yaw??0),.29])
      }
    }
    for (const [pan, elevation] of angles) {
      const frames = frame({yaw:pan,tilt:elevation,fov}, match)
      const candidate = {t, end, label: beats[0].label, frames, fov}
      const cost = assessment(candidate,seq,plan.blockers,aspect,match) +
        Math.abs(yaw-pan)*.16 + Math.abs(tilt-elevation)*.42 +
        (serving ? Math.max(0,elevation-.21)*frames.length*4 : 0)
      if (!best || cost < min) {
        best = candidate
        min = cost
        if (min < .09) break
      }
    }
    if (!best || !Number.isFinite(min)) {
      // Every normal eye route was obstructed. The open top of the
      // workshop is preferable to a collision or a cut inside an object.
      const clearance = plan.blockers.reduce((m,b) => Math.max(m,b.max[1]+.04),.04)
      const frames = frame({yaw:0,tilt:1.41,fov},undefined,clearance)
      best = {t,end,label:beats[0].label,frames,fov}
    }
    if (previous && match && !beats[0].departure) prepareCut(previous,best,plan.sequences[i-1],plan.blockers,aspect,take.machine.space === 'room')
    shots.push(best)
  }
  return shots
}

/** Preserve both sides of each cut, including its otherwise unreachable final key. */
export function directorTrack(take: Take, aspect: number): CameraShot[] {
  const p = plan(take)
  const ratio = Number.isFinite(aspect) ? Math.max(.25, Math.min(5, aspect)) : 16/9
  let track = p.views.get(ratio)
  if (!track) {
    if (p.views.size >= 4) p.views.delete(p.views.keys().next().value!)
    track = compose(take, p, ratio)
    p.views.set(ratio, track)
  }
  return track
}

export function interpolateView(cut: {t:number, end:number}, {frames,fov}: Framing, t:number): View {
  const u = Math.max(0, Math.min(1, (t - cut.t) / (cut.end - cut.t || 1))) * (frames.length - 1)
  const i = Math.floor(u)
  const a = frames[i], b = frames[i + 1] ?? a
  return {target: mix(a.target, b.target, u - i), eye: mix(a.eye, b.eye, u - i), fov}
}

/** Stateless seeking, with the same shot ownership and keys as the exported film. */
export function direct(take: Take, t: number, aspect: number): View {
  const track = directorTrack(take, aspect)
  const shot = track.findLast(s => t >= s.t) ?? track[0]
  return interpolateView(shot, shot, t)
}
