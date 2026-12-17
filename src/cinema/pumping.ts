import type {Part,Take,V3} from '../model.ts'
import {localPoint} from '../props/rig.ts'
import {between} from '../props/skin.ts'
import {auger,inlet,outlet,port,seatedSource,stride,waterHz} from '../props/water-layout.ts'
import type {Beat} from './timeline.ts'

/** In a simple pumping line the saved tracks are a hinge and a
 * spindle. Neither moves with the water. Use the actual fill and
 * discharge to follow the charge, including a stalled lift. */
export function pumping(take:Take):Beat[]|undefined{
  const {water,duration}=take
  if(!water||duration<.9||take.circuit||!take.keys.length)return
  const parts=take.machine.parts
  const can=parts.find(p=>p.kind==='wateringcan')
  const screw=parts.find(p=>p.kind==='screw')
  if(!can&&!screw)return
  if(take.keys.some(k=>!(can&&k===can.id+':0'||screw&&k===screw.id+':0')))return
  const source=screw&&inlet(parts,screw)
  if(can&&screw&&(!source||outlet(parts,can).to!==source))return
  const last=screw??can!
  const seated=seatedSource(last,take)
  const {to,fall}=outlet(parts,seated)
  if(to&&!['tank','drain','sponge'].includes(to.kind))return
  const signals=take.hits.filter(h=>h.type==='signal')
  if(signals.some(h=>h.a!==last.id&&h.a!==can?.id&&h.a!==to?.id))return
  const release=signals.find(h=>h.a===last.id)?.t
  const beats:Beat[]=[]
  let t=0
  function follow(part:Part,end:number,from:V3,r:number,target=from,close=r){
    end=end+.42<duration?end:duration
    if(end<=t)return
    const n=Math.ceil((end-t)*16)
    const points=Array.from({length:n+1},(_,i)=>{
      const u=i/n
      return {t:t+u*(end-t),subject:part.id,p:between(from,target,u),radius:r+u*(close-r)}
    })
    beats.push({t,end,kind:part.kind,label:part.name,reframe:true,points,thumbnail:t+.56*(end-t)})
    t=end
  }
  if(can){
    const d=can.length,h=can.height,w=can.width
    const start=signals.find(s=>s.a===can.id)?.t
    const end=screw?Math.min((release??duration)*.56,Math.max(.7,(start??0)+.64)):
      start!==undefined&&to?Math.max(.81,start+.41):duration
    // Include the swept space above and behind the stationary nozzle.
    follow(can,Math.max(.51,end),localPoint(can,[-.094*d,h+.06*d,0]),Math.max(h*.674,d*.46+w*.478))
  }
  const mouth=localPoint(seated,port(last))
  if(screw){
    const {s,sleeve,head,base}=auger(screw),w=screw.width
    const rows=water.levels.find(l=>l.id===screw.id)!.rows
    const wet=rows.findIndex((v,i)=>i%stride===0&&v>0)/stride/waterHz
    const load=localPoint(seated,sleeve(base+s*.207))
    const crest=localPoint(seated,sleeve(head-s*.143))
    const reach=Math.max(w*.96,s*.182)
    if(wet>t+.667)follow(screw,wet,localPoint(seated,sleeve(base)),reach)
    const change=release===undefined?duration:Math.max(t+.73,release+.361)
    follow(screw,change,load,reach*1.35,crest,reach)
  }
  if(to&&release!==undefined&&t<duration){
    const at:V3=[mouth[0],mouth[1]-fall,mouth[2]]
    const centre=localPoint(to,[0,to.height*.56,0])
    const r=Math.max(to.length*.299,to.width*.292,to.height*.333)
    const rows=water.levels.find(l=>l.id===last.id)!.rows
    const end=last===screw?Math.floor(rows.findLastIndex((n,i)=>i%stride===1&&n>0)/stride)/waterHz:duration
    const tail=end-.71>t+.6&&end<duration-.53?end-.71:duration
    follow(to,tail,between(mouth,at,.59),Math.max(fall*.356,r),between(at,centre,.618),r)
    if(t<duration){
      follow(last,end+.105,mouth,Math.max(.039,last.width*.664))
      follow(to,duration,at,r,centre,r*1.12)
    }
  }
  beats.at(-1)!.end=duration
  return beats
}
