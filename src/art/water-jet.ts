import type { Part, Take } from '../model.ts'
import { canPipe, nozzle, ml, outlet, seatedSource, stride, waterHz, wet } from '../props/water-layout.ts'
import { reading } from '../props/water-recording.ts'

const pi=Math.PI,g=9.81

// The volume trace counts water as soon as it meets the rotor. Allow
// the leading edge to traverse the paddles before wetting the tray.
// Use the first non-empty interval, including a stalled wheel.
export function trayArrival(take:Take,wheel:Part){
  const rows=take.water?.levels.find(l=>l.id===wheel.id)?.rows
  const i=rows?.findIndex((n,k)=>k%stride!==2 && n>0)??-1
  if(i<0)return Infinity
  return (Math.floor(i/stride)-.5)/waterHz+1.14*Math.sqrt(wheel.length/g)
}

function jetStart(take:Take,part:Part){
  if(part.kind==='waterwheel')return trayArrival(take,part)+.44*Math.sqrt(part.length/g)
  return take.hits.find(h=>h.type==='signal' && h.a===part.id)?.t??0
}

// Flow is recorded as 15 Hz interval averages. Respect the exact start
// of the outlet between those samples. Fade the wet edge in over a few
// millimetres rather than turning a whole column on at once.
export function jet(take:Take,part:Part,at=jetStart(take,part)){
  return (time:number)=>time<=at?0:reading(take,part.id,time,1)*Math.min(1,(time-at)*56)
}

// Resolve the vertical routes once per saved take. The falling jet,
// paddle collisions and flow along a gutter must all see the same
// receiver, lateral offset and opening time, even after an edit.
function routes(take:Take){
  const parts=take.machine.parts.filter(wet)
  return new Map(parts.filter(p=>p.kind!=='drain').map(source=>{
    const start=jetStart(take,source)
    const seated=seatedSource(source,take)
    return [source.id,{source,...outlet(parts,seated),rate:jet(take,source,start),start}] as const
  }))
}

const networks=new WeakMap<Take,ReturnType<typeof routes>>()
export function jets(take:Take){
  let network=networks.get(take)
  if(!network){
    network=routes(take)
    networks.set(take,network)
  }
  return network
}

// Match the width of the free jet to the hole in the actual nozzle.
export function aperture(p:Part){
  switch(p.kind){
    case 'screw':return .072*p.width
    case 'wateringcan':return .772*canPipe(p)
    case 'tank':return nozzle(p).bore*.948
    case 'siphon':return p.tune!.bore*.00045
    case 'sponge':return Math.min(.009,p.width*.118)
    case 'stopcock':return p.length*.101
    case 'waterwheel':return Math.min(.046*p.length,.18*p.width)
    case 'gutter':return Math.min(.012,p.width*.155)
    default:return .009
  }
}

export function jetRadius(bore:number,rate:number,fall:number){
  const q=rate*ml
  const speed=q/(pi*bore*bore)
  // At low pressure only part of the opening is wetted. The stream
  // contracts as it gains speed, keeping cross-section × velocity = Q.
  const exit=Math.max(.57,speed,Math.sqrt(speed*3.86))
  return Math.sqrt(q/(pi*Math.sqrt(exit*exit+2*g*fall)))
}

// Above this plane the stream is in free fall. Below it the paddles
// can split the jet, carry a film and fling drops off the trailing edge.
export const freeFall=(drop:number,mill:Part,arm:number)=>
  Math.max(0,drop+Math.sqrt((mill.length*.5)**2-arm*arm)-mill.length*.55)
