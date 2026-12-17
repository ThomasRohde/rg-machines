import type { Group } from 'three/webgpu'
import { lever,pendulum,soundbox } from './fittings.ts'
import { inlaid,Plate } from './joinery.ts'
import type { BodySpec, Part, Shape } from '../model.ts'
import { rollerEdge,stockRadius } from '../props/rig.ts'
import { Build, disposeGroup } from './craft.ts'
import { marble } from './glass.ts'
import { type Surface } from './materials.ts'
import { bell, weight, dominoFaces, pips } from './profiles.ts'
import { ramp } from './track.ts'
import { registerContacts } from './contact.ts'
import { added } from '../props/registry.ts'
import { drawProp, movingDetails } from './props.ts'
import { releaseDetails } from './detail.ts'

function domino(build: Build, part: Part, body: BodySpec, shape: Shape) {
  const [l,h,d]=shape.size,bevel=Math.min(l,h,d)*.13
  const i=Number(body.key.split(':').at(-1))||0
  const {bottom,top}=dominoFaces(i)
  // Fit even short, wide custom tiles. Keep the two rows on the flat
  // patch and the same way up on each face.
  const x=d/2-bevel,y=h/2-bevel,r=Math.min(x*.182,y*.09,l*.36)
  const ink=part.material==='walnut'||part.material==='rubber'?'linen':'soot'
  const decorate=(face:Plate)=>{
    const a=x*.925,b=Math.min(r*.13,h*.005)
    face.insert([[-a,-b],[a,-b],[a,b],[-a,b]],ink)
    for(const [row,dots] of [bottom,top].entries())for(const k of pips[dots])
      face.pip(x*(k%3-1)*.576,y*((row-.5)+(Math.floor(k/3)-1)*.279),r,ink)
  }
  inlaid(build,shape.size,shape.pos,part.material,bevel,{left:decorate,right:decorate})
}

function roller(b:Build,p:Part,s:Shape) {
  const [diameter,width]=s.size
  const r=diameter*.5,half=width*.5
  const stripe=p.material==='walnut'?'maple':'walnut'
  const lip=rollerEdge(diameter,width),flat=r-lip,n=112
  b.at(s.pos,s.rot,()=>{
    b.turn([[r,-half*.596],[r,half*.596]],p.material,n)
    for (const sign of [-1,1]) {
      // The bands share edges with the drum. Do not wrap separate
      // cylinders round it, since their rims would carry the load.
      const band=(profile:[number,number][],coat:Surface)=>{
        if(sign<0)profile.reverse()
        b.turn(profile.map(([x,y])=>[x,y*sign]),coat,n)
      }
      band([[r,half*.596],[r,half*.628]],'brassRim')
      band([[r,half*.628],[r,half*.664]],p.material)
      band([[r,half*.664],[r,half*.788]],stripe)
      band([[r,half*.788],[r,half-lip],...Array.from({length:8},(_,i):[number,number]=>{
        const a=(i+1)*Math.PI/16
        return [flat+lip*Math.cos(a),half-lip+lip*Math.sin(a)]
      })],p.material)
      b.at([0,sign*half,0],[-sign*Math.SQRT1_2,0,0,Math.SQRT1_2],()=>{
        const end=new Plate(b,0,0,Array.from({length:n},(_,i)=>{
          const a=i*2*Math.PI/n
          return [flat*Math.cos(a),flat*Math.sin(a)]
        }))
        end.disk(0,0,r*.731,stripe,ring=>ring.disk(0,0,r*.639,p.material,hub=>{
          hub.disk(r*.424,0,r*.098,stripe)
          hub.disk(0,0,r*.161,'bronze',seat=>seat.disk(0,0,r*.133,'brassRim'))
        },96),96)
        end.flat(p.material)
      })
    }
  })
}

/** End shoes and flush fasteners on tall, thin rebound plates. */
function rebound(b: Build, p: Part, s: Shape) {
  const [l,h,d] = s.size
  const shoe = Math.min(l*.77,h*.062)
  const r = Math.min(.009,l*.137,shoe*.244)
  b.at(s.pos,undefined,() => {
    b.box([l,h-shoe*2,d],[0,0,0],p.material,l*.112,3)
    for (const sign of [-1,1]) {
      const y = sign*(h-shoe)*.5
      const wide=(face:Plate)=>{for(const t of [-1,1])face.screw(t*(d*.5-l*.61),0,r)}
      const end=(face:Plate)=>face.screw(0,0,r)
      inlaid(b,[l*.985,shoe,d*.989],[0,y,0],'brass',Math.min(l*.061,shoe*.13),
        {left:wide,right:wide,front:end,back:end})
      b.box([l*.994,shoe*.112,d*.994],[0,y-sign*shoe*.35,0],'bronze',shoe*.031,1)
    }
  })
}

function trimStock(b: Build, p: Part, s: Shape) {
  const [l,h,d] = s.size
  if (s.tag==='support' && d>l*2.7 && h>d*1.45) return rebound(b,p,s)
  const r=stockRadius(l,h,d)
  const face: Surface = p.material
  if(s.tag==='support' && h<l*.6 && h<d*.6){
    const c=Math.min(h*.53,l*.12,d*.12)
    const tails=(plate:Plate)=>{
      for(const sign of [-1,1]){
        const end=sign*(l*.5-r-c*.09),root=end-sign*c*.815
        plate.insert([[end,-h*.19],[root,-h*.116],[root,h*.116],[end,h*.19]],
          face==='maple'?'oak':'ebony')
      }
    }
    inlaid(b,s.size,s.pos,face,r,{front:tails,back:tails,top:plate=>{
      for(const u of [-1,1])for(const v of [-1,1])
        plate.screw(u*(l*.5-r-c*.47),v*(d*.5-r-c*.5),c*.19)
    }})
    return
  }
  b.box(s.size,s.pos,face,r)
}

function shape(b: Build, p: Part, body: BodySpec, s: Shape) {
  const [w,h] = s.size
  if(p.kind==='lever')return lever(b,p,s)
  if(p.kind==='pendulum')return pendulum(b,p,s)
  switch (s.tag) {
    case 'marble':
      if(p.material==='glass')marble(b,s.pos,w/2)
      else b.ball(w/2,s.pos,p.material,96)
      return
    case 'domino': return domino(b,p,body,s)
    case 'roller': return roller(b,p,s)
    case 'tonebar': case 'felt': case 'soundbox': return soundbox(b,p,s)
    default:
      if (s.type === 'sphere') b.ball(w/2,s.pos,p.material,64)
      else if (s.type === 'box') trimStock(b,p,s)
      else b.at(s.pos,s.rot,() => b.cylinder(w/2,h,[0,0,0],p.material))
  }
}

export function makeBody(p: Part, body: BodySpec): Group {
  const b = new Build()
  if (added(p.kind)) drawProp(b,p,body)
  else if (p.kind === 'ramp') ramp(b,p,body)
  else if (p.kind === 'bell') bell(b,p)
  else if (p.kind === 'weight') weight(b,p)
  else for (const s of body.shapes) shape(b,p,body,s)
  const group = b.finish(body.key)
  // The merged stock is rigid in body space. Layers installed below may
  // move, deform or disappear independently of the recorded rigid root.
  for (const mesh of group.children) mesh.userData.rigid=true
  if (added(p.kind)) movingDetails(group,p,body)
  registerContacts(group,body)
  return group
}

export function disposeBody(group:Group) {
  releaseDetails(group)
  disposeGroup(group)
}
