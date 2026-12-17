import type { Take, V3, View } from '../model.ts'
import { rearCut } from '../physics/surfaces.ts'
import { gearing,inputPort,outputPort } from '../props/gearing.ts'
import { localPoint } from '../props/rig.ts'
import { mix, trackedFocus, type Focus } from './timeline.ts'
import { add, diff as sub, dot } from '../props/skin.ts'
import { sample, type Sequence } from './editing.ts'

export interface Lens { yaw: number; tilt: number; fov: number }
export interface Keyframe { target: V3; eye: V3 }

const clamp = (x: number) => Math.min(1, Math.max(0, x))
export function ease(u: number) {
  const x = clamp(u)
  return x*x*x*(10 + x*(6*x - 15))
}

function basis(yaw: number, tilt: number) {
  const x = Math.sin(yaw), z = Math.cos(yaw)
  const c = Math.cos(tilt), s = Math.sin(tilt)
  const back: V3 = [x*c, s, z*c]
  const right: V3 = [z, 0, -x]
  const up: V3 = [-x*s, c, -z*s]
  return {back, right, up}
}

/** Treat a pendulum strike as a duet. Looking down the swing axis
 * collapses the plate to an edge and can hide the bob behind a post. */
export function percussion(take:Take,seq:Sequence){
  const first=seq.beats[0].kind
  if(!['pendulum','marble','pingpong','gong','triangle','singingbowl','cymbal'].includes(first))return
  const p=take.machine.parts.find(p=>['gong','triangle','singingbowl','cymbal'].includes(p.kind)&&
    seq.points.some(f=>f.subject===p.id))
  if(!p)return
  const player=take.machine.parts.find(q=>q!==p&&['marble','pingpong','pendulum'].includes(q.kind)&&
    seq.points.some(f=>f.subject===q.id))
  if(seq.points.some(f=>f.subject!==player?.id&&f.subject!==p.id))return
  return {p,player}
}

/** Keep the receiver even if a rolling egg takes focus again after
 * landing. Its roll signal can follow the mug signal by several ticks. */
export function receivingCup(take:Take,seq:Sequence){
  if(!['egg','marble','coin','weight','ice','mug','catch'].includes(seq.beats[0].kind))return
  return take.machine.parts.find(p=>p.kind==='mug'&&seq.points.some(f=>f.subject===p.id)&&
    take.hits.some(h=>h.type==='signal'&&h.a===p.id&&h.t<=seq.end))
}

/** Once a load is being carried around the basket a sliding camera
 * would chase a circle and lose the part on the opposite side. */
export function mixer(take:Take,seq:Sequence){
  const first=seq.beats[0].kind
  if(!['ice','marble','drop','spinner','whisk','weight'].includes(first))return
  return take.machine.parts.find(p=>(p.kind==='spinner'||p.kind==='whisk')&&
    (seq.points.some(f=>f.subject===p.id)||take.hits.some(h=>h.t>=seq.t&&h.t<seq.end&&
      (h.a===p.id||h.b===p.id)&&seq.points.some(f=>f.subject===(h.a===p.id?h.b:h.a)))))
}

export function project({eye, target, fov}: View, p: V3, aspect: number) {
  const [x,y,z] = sub(eye, target)
  const {right, up, back} = basis(Math.atan2(x,z), Math.atan2(y, Math.hypot(x,z)))
  const v = sub(p, eye)
  const scale = 1 / (2 * Math.tan(fov * Math.PI / 360) * -dot(v, back))
  return {x: .5 + dot(v, right)*scale/aspect, y: .5 - dot(v, up)*scale, scale}
}

function centre(points: Focus[]) {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const {p} of points) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p[a])
      max[a] = Math.max(max[a], p[a])
    }
  }
  return mix(min, max, .5)
}

function dolly(demand: number[], step: number, tracking = false) {
  const count = demand.length-1
  // Spread each perspective requirement in time, then round the joins.
  // Pre-empt the landing or a large receiver without zooming at every tile.
  const spread = Math.min(count, Math.ceil(1.6/step))
  const envelope = demand.map((d,i) => {
    for (let j = Math.max(0,i-spread); j <= Math.min(count,i+spread); j++) {
      const dt = (i-j)*step
      d = Math.max(d, demand[j] * Math.exp(-(tracking?3.18:1.42)*dt*dt))
    }
    return d
  })
  return envelope.map((_,i) => {
    let sum = 0, total = 0
    const r = Math.min(count, Math.ceil((tracking?.276:.44)/step))
    for (let j = -r; j <= r; j++) {
      const weight = (1-(j/r)**2)**2
      sum += envelope[Math.min(count,Math.max(0,i+j))]*weight
      total += weight
    }
    return sum/total*1.04
  })
}


/** Match a shared subject in the image plane of the new lens. Return
 * a correction in the new setup, never a blend between cameras. */
function matchAction(before: View, shared: V3, target: V3, distance: number,
                     {back, right, up}: ReturnType<typeof basis>, h: number, aspect: number, maxPull: number) {
  const prev = project(before, shared, aspect)
  if (prev.scale <= 0 || Math.abs(prev.x-.5) >= .46 || Math.abs(prev.y-.5) >= .4) return
  const delta = sub(shared,target)
  const depth = 1/(2*h*prev.scale)
  const d = Math.max(distance*.89, Math.min(distance*maxPull, depth + dot(delta,back)))
  const pull = Math.log(d/distance)
  const z = d-dot(delta,back)
  const x = dot(delta,right) - (prev.x-.5)*2*z*h*aspect
  const y = dot(delta,up) - (.5-prev.y)*2*z*h + .12*d*h
  return {pull, correction: add(add([0,0,0],right,x),up,y)}
}

/** A smooth move planned from the complete action. The receiver pulls
 * the composition forward before it takes over as the active subject. */
export function choreography(take: Take, list: Sequence[], index: number, aspect: number) {
  const {t, end, beats, points, path: action} = list[index]
  const first = beats[0], last = beats.at(-1)!
  const room = take.machine.space === 'room'
  const relay = beats.find(b => b.kind === 'relay')
  const drop = beats.some(b => b.kind === 'drop')
  const row = first.kind === 'domino'
  const loop = beats.find(b => b.kind === 'loop')
  const guide = loop ?? beats.find(b => b.kind === 'spiral')
  const riders = guide?.companions ?? (first.kind==='switchtrack' ? beats.flatMap(b=>b.companions??[]) : [])
  // A tab can be a long way from its fixed case. When a scale takes
  // the pull, retain both instruments instead of following just the hook.
  const cases:Focus[]=[]
  // Keep the entire drum in the frame when a second instrument is
  // stacked on the moving head. The last signal can be near the top pin.
  const drum=take.machine.parts.find(p=>p.kind==='snare'&&points.some(f=>f.subject===p.id))
  if(drum&&points.some(f=>take.machine.parts.some(p=>p.id===f.subject&&p.kind==='tambourine'))){
    cases.push({t,p:localPoint(drum,[0,drum.height/2,0]),subject:drum.id,radius:Math.hypot(drum.height/2,drum.length*.536)})
  }
  const band=percussion(take,list[index])
  const duet=band?.player?.kind==='pendulum'&&(band.p.kind==='gong'||band.p.kind==='triangle')
  if(band?.p.kind==='cymbal'){
    const {p}=band
    for(const x of [-.47,.47])for(const z of [-.33,.33])
      cases.push({t,p:localPoint(p,[p.length*x,p.height+p.length*.012,p.length*z]),radius:p.length*.137,subject:p.id})
    cases.push({t,p:localPoint(p,[0,p.length*.034,0]),radius:p.length*.089,subject:p.id})
  }
  if(band&&duet){
    const {p,player}=band
    for(const z of [-.69,.69])for(const y of [.04*p.length,p.height+.07*p.length])
      cases.push({t,p:localPoint(p,[0,y,z*p.length]),radius:p.length*.093,subject:p.id})
    if(player)for(const y of [.01,player.height])
      cases.push({t,p:localPoint(player,[0,y,-player.width*.85]),radius:player.width*.49,subject:player.id})
  }
  for(const p of take.machine.parts)if(p.kind==='measure'&&points.some(f=>f.subject===p.id)){
    cases.push({t,p:[p.pos[0],p.pos[1]+p.height*.5,p.pos[2]],radius:Math.max(p.height*.62,p.width*.55),subject:p.id})
  }
  const balance=cases.length>0&&take.machine.parts.some(p=>p.kind==='springscale'&&points.some(f=>f.subject===p.id))
  if(first.kind==='toast'||first.kind==='toaster'){
    for(const p of take.machine.parts)if(p.kind==='toaster'&&points.some(f=>f.subject===p.id)){
      cases.push({t,p:[p.pos[0],p.pos[1]+p.height*.5,p.pos[2]],radius:Math.max(p.height*.59,p.width*.5),subject:p.id})
    }
  }
  const soloFlight=first.kind==='toast'&&cases.length>0&&
    !take.machine.parts.some(p=>p.kind==='ladle'&&points.some(f=>f.subject===p.id))
  if(first.kind==='toaster'){
    // The second swing can extend well outside the first strike.
    // A cut back to the carrier must still frame the moving bowl.
    for(const p of take.machine.parts)if(p.kind==='ladle'&&points.some(f=>f.subject===p.id)){
      const j=take.keys.indexOf(p.id+':0')
      if(j<0)continue
      for(let f=Math.round(t*take.fps);f<=Math.round(end*take.fps);f+=Math.max(1,Math.floor(take.fps/24))){
        cases.push(trackedFocus(take,p,j,f/take.fps))
      }
    }
  }
  // The driver, follower and sliding bar are separate recorded bodies.
  // Leave room for both shafts and the actual excursion of the rack,
  // even when a weight takes over as the subject of the shot.
  const indexing=first.kind==='geneva'||first.kind==='marble'&&
    take.machine.parts.some(p=>p.kind==='geneva'&&points.some(f=>f.subject===p.id))
  const rotary=indexing||first.kind==='ratchet'||first.kind==='escapement'||first.kind==='cam'||first.kind==='crank'||
    first.kind==='weight'&&take.machine.parts.some(p=>p.kind==='cam'&&points.some(f=>f.subject===p.id))||
    first.kind==='flywheel'&&
    !take.machine.parts.some(p=>p.kind==='spur'&&points.some(f=>f.subject===p.ends?.[0]?.part))
  const deflection=first.kind==='flywheel'&&take.machine.parts.some(p=>p.kind==='marble'&&points.some(f=>f.subject===p.id))
  const transmission=rotary||['clockmotor','rack','spur','bevel'].includes(first.kind)
  if(transmission){
    for(const p of take.machine.parts){
      if(!points.some(f=>f.subject===p.id))continue
      const d=p.length,subject=p.id
      const cover=(q:V3,radius:number)=>cases.push({t,p:localPoint(p,q),subject,radius})
      if(p.kind==='ratchet'){
        cover([0,p.height,0],.51*d)
        cover([-.5*d,p.height+(p.tune!.engaged?.67:.783)*d,.1*d],.15*d)
      }
      if(p.kind==='escapement'){
        const rod=p.tune!.swing*.001,pivot=p.height+.799*d
        cover([0,pivot,0],.126*d)
        cover(inputPort(p),.51*d)
        for(const a of [-1,1])cover([a*.286*rod,pivot-rod,.313*d],.20*d)
      }
      if(p.kind==='geneva'&&indexing){
        cover([1.565*d,p.height+1.21*d,0],.22*d)
        for(let i=0;i<16;i++){
          const a=i*Math.PI/8
          cover([(.5+1.256*Math.cos(a))*d,p.height,1.256*d*Math.sin(a)],d*.164)
        }
        cover([-.5*d,p.height+.49*d,-1.23*d],.104*d)
      }
      if(p.kind==='cam'){
        const j=take.keys.indexOf(p.id+':1')
        let peak=p.height+.574*d
        if(j>=0)for(let f=Math.round(t*take.fps);f<=Math.round(end*take.fps);f++)
          peak=Math.max(peak,take.samples[7*(f*take.keys.length+j)+1]-p.pos[1])
        cover([0,p.height,0],(.51+p.tune!.lift*.005)*d)
        for(const a of [-1,1])cover([a*.3*d,peak+.824*d,0],.156*d)
      }
      if(p.kind==='crank'){
        cover([0,p.height,.148*d],d*.61)
        for(const a of [-1,1])cover([d*(p.tune!.rod+.76),p.height+a*.145*d,.185*d],.18*d)
      }
      if(p.kind==='flywheel'&&!deflection)cover(inputPort(p),d*.553)
      if(p.kind==='clockmotor')cover([0,p.height,-.17*d],d*.584)
      if(p.kind==='spur'||p.kind==='bevel'){
        const {a,b}=gearing(p)
        cover(inputPort(p),a*1.17)
        if(p.kind==='spur')cover(outputPort(p),b*1.17)
        else{
          for(let i=0;i<16;i++){
            const angle=i*Math.PI/8
            cover([b*Math.cos(angle),p.height-a,b*Math.sin(angle)],d*.105)
          }
          cover([0,p.height+.64*d,0],d*.09)
        }
      }
      if(p.kind==='rack'){
        cover(inputPort(p),.57*d)
        const j=take.keys.indexOf(p.id+':1')
        if(j<0)continue
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        let lo=0,hi=0
        for(let i=Math.round(t*take.fps);i<=Math.round(end*take.fps);i++){
          const k=(i*take.keys.length+j)*7
          const x=(take.samples[k]-p.pos[0])*c-(take.samples[k+2]-p.pos[2])*s
          lo=Math.min(lo,x)
          hi=Math.max(hi,x)
        }
        const len=p.tune!.run*.0005+d*.415
        for(const x of [lo-len,hi+len])cover([x,p.height-d*.645,0],d*.198)
      }
    }
  }
  const rotation=mixer(take,list[index])
  if(rotation){
    const p=rotation,[x,y,z]=p.pos
    const cover=(dx:number,dy:number,dz:number,radius:number)=>
      cases.push({t,p:[x+dx,y+dy,z+dz],subject:p.id,radius})
    if(p.kind==='spinner'){
      for(const h of [p.height*.12,p.height])for(let i=0;i<16;i++){
        const a=i*Math.PI/8
        cover(.5*p.length*Math.cos(a),h,.5*p.length*Math.sin(a),p.length*.022)
      }
    }else{
      cover(0,p.height+.51*p.length,0,.135*p.width)
      cover(0,p.height-.52*p.length,0,.5*p.width)
      cover(0,p.height-p.length,0,.043*p.width)
      cover(-p.width*.884*Math.sin(p.yaw),.04*p.length,-p.width*.884*Math.cos(p.yaw),p.width*.21)
    }
  }
  const cup=receivingCup(take,list[index])
  const tipping=first.kind==='lid'&&beats.some(b=>b.kind==='domino')
  if(cup){
    const j=take.keys.indexOf(cup.id+':0')
    // Sample the vessel itself. It may skid or rock under the load.
    if(j>=0)for(const {t} of points){
      const offset=7*(Math.round(t*take.fps)*take.keys.length+j)
      const p=take.samples.slice(offset,offset+3)
      cases.push({t,p:[p[0],p[1],p[2]],radius:Math.hypot(cup.length,cup.height)*.51,subject:cup.id})
    }
  }
  // A captive balloon only reads as tethered when the other end of
  // its line remains in frame. The anchor may itself be moving.
  for(const cord of take.machine.parts)if(cord.kind==='cord'&&cord.ends){
    const i=cord.ends.findIndex(e=>e&&points.some(f=>f.subject===e.part)&&
      take.machine.parts.some(p=>p.id===e.part&&p.kind==='balloon'))
    if(i<0)continue
    const eye=cord.ends[1-i]
    if(!eye)continue
    const anchor=take.machine.parts.find(p=>p.id===eye.part)
    if(!anchor)continue
    const key=take.keys.indexOf(anchor.id+':'+eye.body)
    if(key<0)cases.push({subject:anchor.id,t,p:localPoint(anchor,eye.local),radius:.018})
    else for(let at=t;at<end+.1;at+=.1)cases.push(trackedFocus(take,anchor,key,Math.min(at,end)))
  }
  const coverage = duet?cases.concat(points.filter(f=>f.subject===band?.player?.id)):points.concat(riders,cases)
  const guidePoints = guide?.points.concat(riders)
  const guideCentre = guidePoints && centre(guidePoints)
  const exchange = beats.length >= 3 && end - t < 2.1 &&
    beats.some((b,i) => i>1 && b.points[0].subject === beats[i-2].points[0].subject)
  // A cord can go slack twice in one turn. Hold the full sweep
  // so its moving attachment doesn't drive a repeated zoom.
  const winding=first.kind==='stage'&&take.machine.parts.some(p=>p.kind==='cord')
  const light=first.reframe&&(first.kind==='disco'||first.kind==='spotlight')
  const board=first.reframe&&(first.kind==='sign'||first.kind==='clapper')
  const reading=board&&first.kind==='clapper'&&first.destination
  const rest=reading?centre(reading):undefined
  const locked = !guide && (board || duet || winding || rotation?.kind==='spinner' || tipping || balance || exchange || (rotary||first.kind==='flywheel')&&!deflection || first.kind === 'switchtrack' && beats.length > 1 ||
    (first.kind==='wide'||first.kind==='pulley'||first.kind==='tackle'&&!first.reframe) && beats.length === 1)
  const opener = room && first.kind === 'wide' && points.at(-1)!.t > 0
  const still = first.kind === 'wide' && !opener
  const previous = list[index-1], next = list[index+1]
  const continuous = previous?.points.at(-1)?.subject === points[0].subject
  const leaving = next?.points[0].subject === points.at(-1)!.subject
  const subject = take.machine.parts.find(p => p.id === points[0].subject)
  const roll = subject?.kind === 'marble' || subject?.kind === 'pingpong' || subject?.kind === 'roller'
  const centrePoint = centre(coverage)
  const length = end - t
  const count = still ? 1 : Math.max(2, Math.ceil(length * 30))
  const step = length / count
  const track=first.reframe&&['trolley','lift','drawbridge','trapdoor','marble','bell','drum','tackle'].includes(first.kind)
  const gate=first.threshold
  const flight = first.kind==='glider'||track
  const window = flight ? .13 : drop ? .66 : row ? .54 : first.kind === 'spiral' ? .34 : .48
  const lead = gate?0:(flight ? .022 : row ? .115 : drop ? .042 : .094) * Math.min(aspect, 1)
  const radius = Math.min(60, Math.ceil((window + lead) / step))
  // Pad both sides of a match with the actual trajectory. This avoids
  // a brake and a restart at every edit on a rolling object.
  const path = Array.from({length: count+1+2*radius}, (_, i) => {
    const at = t + (i-radius)*step
    if (at < t && continuous) return sample(previous.path, at)
    if (at > end && leaving) return sample(next.path, at)
    return sample(action, at)
  })
  const times = Array.from({length: count+1}, (_, i) => t + i*step)
  const targets = times.map((at, i) => {
    if (locked) return centrePoint
    let mean: V3 = [0,0,0], total = 0
    for (let j = -radius; j <= radius; j++) {
      const u = (j*step - lead)/window
      if (Math.abs(u) >= 1) continue
      const weight = (1-u*u)**3
      mean = add(mean, path[radius+i+j].p, weight)
      total += weight
    }
    const p = mix([0,0,0], mean, 1/total)
    if(band?.p.kind==='cymbal'){
      const plate=band.p
      return mix(p,localPoint(plate,[0,plate.height*.64,0]),.41)
    }
    // Keep both ends of a quick local exchange in view. Let a longer
    // mechanical journey do the travelling, without centring each jolt.
    if (guide && guideCentre) {
      // Arrive just before the first turn and let the riders trace the curve.
      const settle = Math.max(.25, guide.t-t+.15)
      // Once both riders are committed, lead the eye to the exit.
      // Keep the frame still when there is no onward transfer.
      const anchored = first === guide ? guideCentre : mix(p, guideCentre, ease((at-t)/settle))
      if (leaving) {
        const span = Math.min(.95,(end-guide.t)*.68)
        return mix(anchored, guide.points.at(-1)!.p, .8 * ease((at-end+span)/span))
      }
      return anchored
    }
    if(cases.length)return mix(p,centrePoint,.72)
    if (!flight && !roll && !drop && length < 1.65) return mix(p, centrePoint, first.kind === 'stopcock' ? .18 : .58)
    if (row && last.kind === 'bell') {
      const strike = last.arrival ?? last.t
      const contact = take.hits.find(h => h.type === 'bell' && Math.abs(h.t - strike) < .02)
      if (contact) return mix(p, contact.pos, .54 * ease((at - strike + .15) / .55))
    }
    if (relay) {
      const open = ease((at-relay.t+.5)/2.75)
      const to = relay.points.at(-1)!.p
      const look = mix(p, to, Math.min(.13, .08 / Math.max(.01, Math.hypot(...sub(to,p))))*open*Math.min(1, aspect))
      look[1] += .037*open
      return look
    }
    return p
  })

  const span = beats.reduce((m,b) => Math.max(m,b.span ?? 0), 0)
  // Slide once through the ordered action, sharing each window across lenses.
  const behind = flight ? .03 : drop ? .16 : relay ? .048 : .09
  const ahead = (flight ? .046 : row ? .235 : .155) * Math.min(1, Math.max(.55, aspect))
  let left = 0, right = 0
  const intervals = times.map((at, i) => {
    if (locked) return coverage
    if (guide && guidePoints && at >= guide.t) {
      // As the guide clears, allow a push towards its outlet while
      // still fitting the second rider at the back of the group.
      if (!leaving || at < end-1.1) return guidePoints
      return guidePoints.filter(f=>f.t>at-.25)
    }
    while (left < points.length && points[left].t < at - behind) left++
    while (right < points.length && points[right].t <= at + ahead) right++
    const fit = points.slice(left, right).concat(cases)
    fit.push(path[radius+i])
    return fit
  })
  const reveal = relay?.destination?.at(-1)
  return (lens: Lens, match?: View, clearance?: number) => {
    const h = Math.tan(lens.fov * Math.PI / 360), w = h * aspect
    const travel = relay && sub(relay.points.at(-1)!.p, relay.points[0].p)
    const endYaw = travel ? Math.max(-1.43,Math.min(1.43, Math.atan2(-travel[0], Math.abs(travel[2])*.5))) : 0
    const axes = times.map((at,i) => {
      if(gate&&clearance===undefined){
        // Look along the curtain from the inside of the opening. As
        // the rider approaches, descend from above the ramp cheeks and
        // follow its signed distance from the plane through the posts.
        const {screen}=gate
        const [x,,z]=sub(targets[i],screen.pos)
        const depth=x*Math.sin(screen.yaw)+z*Math.cos(screen.yaw)
        const far=ease(Math.abs(depth)/.246)
        const side=Math.sin(lens.yaw-screen.yaw)
        const across=(x*Math.cos(screen.yaw)-z*Math.sin(screen.yaw))*side/screen.length
        const flank=ease((across+.24)/.545)
        // A rebound can run the length of the sill. Open the
        // angle before the nearer post cuts across the marble.
        const post=ease((across-.156)/.195)
        const sweep=gate.under?gate.under*.307+.225*Math.tanh(depth/.054):
          (.266+.697*flank)*Math.tanh(depth/.083)+post*.485*Math.tanh(depth/.024)
        const rise=gate.under?.039+.72*far:lens.tilt+.534*far
        return basis(lens.yaw-side*sweep,Math.min(1.38,rise))
      }
      // Arc along the line of travel to show the far end of a long run.
      // Keep the eye on this side of the axis throughout the move.
      const arc = relay ? ease((at - relay.t + 2.45) / 3.13) : 0
      const lower = relay ? ease((at - relay.t + .92) / 3.2) : 0
      const turn = row && room ? ease((at - t) / 1.98) : 0
      return basis(lens.yaw + (endYaw-lens.yaw)*arc, lens.tilt + (.305-lens.tilt)*lower + (.34-lens.tilt)*turn)
    })
    let fixedDistance: number | undefined
    let readingDistance=.094
    const demand = times.map((at,i) => {
      if (locked && fixedDistance !== undefined) return fixedDistance
      const {right, up, back} = axes[i]
      const target = targets[i]
      const focus = path[i+radius]
      // A sealed reed is only 14 mm across. Its silver contacts are
      // visible through the glass even on a close approach.
      let d = first.reframe&&first.kind==='reed' ? .058 : light ? .132 : board ? .094 : room ? .29 : .15
      if(gate&&subject)d=Math.max(.086,subject.length*7.44)
      else if (roll && !locked && first !== guide) {
        const tracking = row ? 1 - ease((at - t) / .75) : 1
        d = Math.max(d, subject.length * (room ? 22 : 12.5) * tracking)
      }
      if (leaving && next.beats[0].kind === 'drop') d = Math.max(d, .55 + .52*ease((at-end+1.2)/1.2))
      if (opener) d = Math.max(d, .55 + 1.16*(1 - ease((at-t)/(first.end-t+.65))))
      const fit = (p: V3, r: number, vertical: number, horizontal: number, aim=target) => {
        const delta = sub(p, aim)
        const x = (Math.abs(dot(delta, right)) + Math.max(r,span*.5))/(horizontal*w)
        const y = (Math.abs(dot(delta, up)) + r)/(vertical*h)
        return dot(delta, back) + Math.max(x,y)
      }
      const vertical = board ? .795 : first.departure ? .885 : track||band||transmission||rotation||cup||tipping||soloFlight ? .78 : balance ? .75 : first.kind === 'trampoline' ? .82 : winding || guide || first.kind === 'pulley' || first.kind === 'tackle' ? .71 : .60
      for (const f of intervals[i]) d = Math.max(d, fit(f.p, f.radius, vertical, board?.866:.80))
      if(reading&&rest)for(const f of reading)
        readingDistance=Math.max(readingDistance,fit(f.p,f.radius,vertical,.866,rest))
      if (row) d = Math.max(d, focus.radius * 8.5, (room ? .64 : .43))
      if (relay && reveal) {
        const before = relay.end - at
        const reach = ease((2.1-before)/1.1) * ease((before+.4)/.8)
        d = Math.max(d, Math.min(.975, reach * fit(reveal.p, reveal.radius*.42, .78, .92)))
      }
      if (locked) fixedDistance = d
      return d
    })
    const distances = dolly(demand,step,track)

    const targetsForLens = targets.slice()
    if (match && continuous && (!locked || first.kind === 'switchtrack')) {
      const shared = mix(sample(previous.path,t).p, sample(action,t).p, .5)
      // Keep a locked receiver close enough to clear the posts on
      // approach, especially with a narrow viewport.
      const maxPull = !roll ? 1.42 : locked ? 2.1 : 2.55
      const fix = matchAction(match,shared,targets[0],distances[0],axes[0],h,aspect,maxPull)
      if (fix) {
        const settleTime = Math.min(length, Math.max(.96, Math.abs(fix.pull)*1.95))
        for (const [i,at] of times.entries()) {
          const weight = (1 - ease((at-t)/settleTime)) * (guide ? Math.min(1,aspect*2) : 1)
          targetsForLens[i] = add(targets[i],fix.correction,weight)
          distances[i] *= Math.exp(fix.pull * weight)
        }
      }
    }
    // Never push through the back of a cabinet while reading a slate.
    // If the opening view needs an outside lens, keep the same near
    // wall out of sight until the end of the move.
    const facing=axes[0].back[2]
    const rear=room?rearCut:-.46
    const outside=board&&facing<-.12&&centrePoint[2]+facing*distances[0]<rear
    const setback=(p:V3)=>outside?Math.max(0,(rear-.01-p[2])/facing):0
    return times.map((_,i) => {
      const {back, up} = axes[i]
      const settle = row && last.kind === 'bell' ? ease((times[i] - (last.arrival ?? last.t)) / 1.88) : 0
      let d = Math.max(setback(centrePoint),distances[i] * (1 - .198 * settle))
      if(rest&&clearance===undefined){
        const arrive=first.arrival!+.08
        const u=ease((times[i]-arrive)/Math.min(1.71,end-arrive))
        targetsForLens[i]=mix(targetsForLens[i],rest,u)
        const finish=Math.max(setback(rest),Math.min(d,readingDistance*1.04))
        d+=(finish-d)*u
      }
      // In an enclosed setup the final overhead candidate can clear the
      // tallest fixed object for the entire shot, including between keys.
      const distance = clearance === undefined ? d : Math.max(d, (clearance-targetsForLens[i][1])/(back[1]-.12*up[1]*h))
      const target = add(targetsForLens[i], up, (board||light?0:rotation||track||first.departure?-.034:-.12)*distance*h)
      const eye = add(target, back, distance)
      // Round the approach to a side wall. A hard clamp changes the
      // direction abruptly when a portrait view needs extra distance.
      if (!board && room && Math.abs(eye[0]) > 3.52) {
        const ground = Math.hypot(eye[0]-target[0], eye[2]-target[2])
        eye[0] = Math.sign(eye[0])*(3.52+.6*Math.tanh((Math.abs(eye[0])-3.52)/.6))
        eye[2] = target[2] + Math.sqrt(Math.max(.01, ground**2 - (eye[0]-target[0])**2))
      }
      eye[1] = Math.max(.012, eye[1])
      if(!board)eye[2] = Math.max(room ? -2.35 : -.46, eye[2])
      return {eye, target}
    })
  }
}
