import type R from '@dimforge/rapier3d-deterministic-compat'
import type { Part } from '../model'
import { magneticLoad } from '../props/magnetic'
import { traveller } from '../props/power-layout'
import { contact,gauge,move,unit,type Surface } from './contacts'

/** A magnetic load can exert many times its own weight after it has
 * settled. Remove residual compression between the active bodies,
 * sharing it by inverse mass. Keep spin, tangential motion and rebound.
 * Include the bench in each pass so a corner can't move through it. */
export function seatMagnets(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const bars=all.filter(r=>r.part?.kind==='magnet')
  const coils=all.filter(r=>r.part?.kind==='coil')
  if(!bars.length&&!coils.length)return
  const loads=all.filter(r=>r.part&&magneticLoad(r.part)&&r.part.kind!=='bolt'&&Number.isFinite(r.mass))
  // Rapier drives the bolt along its guide. Seat the free object
  // against its current pose, leaving the joint and limit to the solver.
  const guides=all.filter(r=>r.part?.kind==='bolt').map(r=>({...r,mass:Infinity}))
  const floor=all.filter(r=>!r.part||r.part.kind==='support')
  const stops=[...guides,...coils,...floor]
  const stock=new Map([...bars,...loads,...stops].map(r=>[r,gauge(r)]))
  const pairs:[Surface,Surface][]=[]
  for(const [i,a] of bars.entries()){
    for(const b of bars.slice(0,i))pairs.push([a,b])
    for(const b of loads)pairs.push([a,b])
  }
  for(const a of [...bars,...loads])for(const b of stops)pairs.push([a,b])
  if(!pairs.length)return
  return (attracted:Set<Part>)=>{
    if(!bars.length&&!attracted.size)return
    world.propagateModifiedBodyPositionsToColliders()
    for(let i=0;i<5;i++){
      let moved=false
      for(const [a,b] of pairs){
        if(a.part!.kind!=='magnet'&&!attracted.has(a.part!))continue
        const h=contact(a,b,stock)
        if(!h||h.distance>=-.027)continue
        const share=1/a.mass+1/b.mass,d=(-.006-h.distance)/(unit*share)
        move(a,h.normal1,-d/a.mass)
        if(Number.isFinite(b.mass))move(b,h.normal1,d/b.mass)
        moved=true
        world.propagateModifiedBodyPositionsToColliders()
      }
      if(!moved)return
    }
  }
}

/** A driven face can meet a much heavier ball before the guide stop.
 * Share any residual compression along the load normal and the one
 * permitted plunger direction. Never move a fixed obstruction or let
 * the correction take the armature through either end of its slide. */
export function seatArmatures(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const arms=all.filter(r=>r.part?.kind==='solenoid'&&Number.isFinite(r.mass))
  if(!arms.length)return
  const loads=all.filter(r=>r.part&&['marble','pingpong','weight','roller','coin','rollingpin','spool','magnet','domino','support'].includes(r.part.kind))
  if(!loads.length)return
  const stock=new Map([...arms,...loads].map(r=>[r,gauge(r)]))
  const axes=arms.map(a=>{
    const p=a.part!
    const axis={x:Math.cos(p.yaw),y:0,z:-Math.sin(p.yaw)}
    return {a,axis,origin:a.body.translation(),stop:traveller(p)}
  })
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const {a,axis,origin,stop} of axes)for(const b of loads){
      const h=contact(a,b,stock)
      if(!h||h.distance>=-.027)continue
      const n=h.normal1,k=n.x*axis.x+n.z*axis.z
      const amount=(-.006-h.distance)/unit
      const share=k*k/a.mass+1/b.mass
      if(share<1e-8)continue
      const p=a.body.translation()
      const at=(p.x-origin.x)*axis.x+(p.z-origin.z)*axis.z
      const d=Math.min(stop-at,Math.max(-at,-amount*k/(a.mass*share)))
      if(d)move(a,axis,d)
      if(Number.isFinite(b.mass))move(b,n,amount+d*k)
      world.propagateModifiedBodyPositionsToColliders()
    }
  }
}

/** The guide can bottom out three millimetres above Rapier's contact
 * estimate in a hard landing. Rest rolling stock on the corrected key
 * without cancelling its spin or prescribing the electrical state. */
export function seatSwitches(world:R.World,refs:Map<number,Surface>){
  const all=[...refs.values()]
  const pads=all.filter(r=>r.part?.kind==='pad'&&Number.isFinite(r.mass))
  if(!pads.length)return
  const loads=all.filter(r=>r.part&&['roller','coin','rollingpin','spool'].includes(r.part.kind))
  if(!loads.length)return
  const stock=new Map([...pads,...loads].map(r=>[r,gauge(r)]))
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const a of pads)for(const b of loads){
      const h=contact(a,b,stock)
      if(!h||h.distance>=-.027||h.normal1.y<=0)continue
      move(b,h.normal1,(-.006-h.distance)/unit)
      world.propagateModifiedBodyPositionsToColliders()
    }
  }
}
