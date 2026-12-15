import { ExtrudeGeometry, Shape as Outline, type Group } from 'three/webgpu'
import { inlaid,type Plate } from './joinery.ts'
import type { BodySpec, Part, Shape } from '../model.ts'
import { Build, disposeGroup, front } from './craft.ts'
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
  b.at(s.pos,s.rot,()=>{
    b.turn([[0,-half],[r*.89,-half],[r*.964,-half*.973],[r,-half*.898],
      [r,half*.898],[r*.964,half*.973],[r*.89,half],[0,half]],p.material,72)
    for (const sign of [-1,1]) {
      // Flush banding and a single offset inlay make rotation visible.
      b.cylinder(r*1.001,width*.062,[0,sign*half*.715,0],stripe,72)
      b.cylinder(r*1.002,width*.015,[0,sign*half*.608,0],'brassRim',72)
      b.cylinder(r*.7,width*.004,[0,sign*half*.999,0],stripe,64)
      b.cylinder(r*.62,width*.005,[0,sign*half,0],p.material,64)
      b.cylinder(r*.14,width*.004,[0,sign*half*1.003,0],'brassRim',40)
      b.cylinder(r*.096,width*.004,[r*.42,sign*half*1.003,0],stripe,24)
    }
  })
}

function soundbox(b:Build,p:Part,s:Shape) {
  const [x,y,z]=s.size
  if (s.tag==='soundbox') {
    b.box(s.size,s.pos,'walnut',Math.min(x,y,z)*.14)
    b.box([x*1.003,y*.09,z*1.001],[0,y*.36,0],'maple',y*.03)
  } else if (s.tag==='felt') {
    b.box(s.size,s.pos,'rubber',Math.min(x,y,z)*.29)
    b.box([x*1.02,y*.48,z*1.02],s.pos,'red',Math.min(x,y,z)*.14)
  } else {
    b.box(s.size,s.pos,p.material,Math.min(x,y,z)*.22,3)
    const r=Math.min(x*.09,z*.018,y*.68)
    for (const sign of [-1,1]) {
      b.cylinder(r*1.25,r*.12,[0,p.height,sign*z*.276],'ebony')
      b.screw([0,p.height+r*.04,sign*z*.276],r,undefined,'brassRim')
    }
  }
}

function fulcrum(b: Build, part: Part, s: Shape) {
  const [l,h,d] = s.size, [x,,z] = s.pos
  const t = d*.081, bevel = Math.min(l*.04,t*.16,h*.04), rise = part.height
  const base = h*.20
  b.box([l,base,d], [x,base*.5,z], 'maple', bevel, 2)
  b.box([l*.95,base*.15,d*.974], [x,base*.959,z], 'brass', bevel*.28, 1)
  const half = l*.45
  for (const sign of [-1,1]) {
    const face = new Outline()
    face.moveTo(-half,base)
    face.lineTo(-l*.16,rise)
    face.bezierCurveTo(-l*.135,rise+l*.18,l*.135,rise+l*.18,l*.16,rise)
    face.lineTo(half,base)
    face.closePath()
    const cheek = new ExtrudeGeometry(face,{
      depth:t, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:2, curveSegments:8,
    })
    const uv = cheek.getAttribute('uv')
    for (let j=0; j<uv.count; j++) uv.setXY(j,.2+uv.getY(j)*2,.1+uv.getX(j)*5)
    b.add(cheek.translate(x,0,z+sign*d*.46-t/2),'maple')
  }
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
  const [x,y,z] = s.pos, [l,h,d] = s.size
  if (s.tag==='support' && d>l*2.7 && h>d*1.45) return rebound(b,p,s)
  const min = Math.min(l,h,d)
  const face: Surface = s.tag === 'support' || s.tag === 'plank' ? p.material : 'maple'
  if(s.tag==='support' && h<l*.6 && h<d*.6){
    const c=Math.min(h*.53,l*.12,d*.12),r=Math.min(min*.11,.007)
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
  b.box(s.size,s.pos,face,Math.min(min*.11,.007))
  if (s.tag === 'plank') {
    for (const a of [-1,1]) {
      b.screw([x+a*(l*.5-h*.86),y,z+d*.50],Math.min(h*.25,l*.04),front)
    }
  } else if (s.tag === 'base') {
    for (const a of [-1,1]) b.screw([x+a*l*.33,y+h*.5,z], min*.21)
  } else if (s.tag === 'post') {
    b.box([l*1.10,l*.63,d*1.10], [x,y-h*.5+l*.88,z], 'brass',min*.06)
    b.box([l*1.04,l*.44,d*1.04], [x,y+h*.5-l*.88,z], 'brass',min*.06)
  }
}

function shape(b: Build, p: Part, body: BodySpec, s: Shape) {
  const [w,h,d] = s.size
  switch (s.tag) {
    case 'marble':
      if(p.material==='glass')marble(b,s.pos,w/2)
      else b.ball(w/2,s.pos,p.material,96)
      return
    case 'domino': return domino(b,p,body,s)
    case 'roller': return roller(b,p,s)
    case 'tonebar': case 'felt': case 'soundbox': return soundbox(b,p,s)
    case 'stand': return fulcrum(b,p,s)
    case 'axis':
      b.at(s.pos,s.rot,() => {
        b.cylinder(w*.5,h,[0,0,0],'brass')
        for (const sign of [-1,1]) {
          b.cylinder(w*.66,w*.23,[0,sign*(h*.5-w*.17),0],'bronze')
          b.cylinder(w*.59,w*.23,[0,sign*(h*.5-w*.10),0],'brass')
        }
        b.screw([0,h*.5,0],w*.37,undefined,'brassRim')
      })
      return
    case 'rod':
      b.cylinder(w*.5,h,s.pos,'brass',16)
      b.cylinder(w*.92,w*2.35,[0,-h+p.width*.5,0],'bronze')
      b.cylinder(w*.99,w*.62,[0,-h+p.width*.54,0],'brassRim')
      return
    case 'bob':
      b.ball(w*.5,s.pos,p.material,48)
      return
    case 'beam': {
      const [x,y,z] = s.pos
      // Fork at the axle, with a brass cross-pin visible from the front.
      const len = d-w*.82
      b.box([w,h,len],[x,y,z-(d-len)*.5],'maple',w*.09)
      b.at([x,y,0],front,() => {
        b.cylinder(w*.24,w*1.18,[0,0,0],'brass')
        b.cylinder(w*.46,w*.17,[0,w*.45,0],'brass')
        b.screw([0,w*.55,0],w*.28,undefined,'brassRim')
      })
      return
    }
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
