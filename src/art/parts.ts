import { ExtrudeGeometry, Shape as Outline, type Group } from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { BodySpec, Part, Shape, V3 } from '../model'
import { Build, disposeGroup, front } from './craft'
import { dominoPaint, marbleGlass, type Surface } from './materials'
import { ramp } from './track'
import { registerContacts } from './contact'
import { added } from '../props/registry'
import { drawProp, movingDetails } from './props'
import { releaseDetails } from './detail'

function domino(build: Build, part: Part, body: BodySpec, shape: Shape) {
  const size = shape.size
  const i = Number(body.key.split(':').at(-1)) || 0
  const r = Math.min(...size) * .17
  const geo = new RoundedBoxGeometry(...size, 2, r)
  const uv = geo.getAttribute('uv')
  for (let k=0; k<uv.count; k++) {
    // Broad faces run along local Z, front and rear carry matching marks.
    const face = Math.floor(k * 6 / uv.count)
    const col = face > 1 ? 7 : (i*3+2) % 7, row = face > 1 ? 7 : (i*i+2*i+3) % 7
    uv.setXY(k,(col+.04+.92*uv.getX(k))/8,(row+.02+.96*uv.getY(k))/8)
  }
  build.add(geo.translate(...shape.pos),dominoPaint(part.material))
}

/** Body-local turned profiles. Sizes expressed as fractions of the envelope. */
function turned(build: Build, size: V3, path: [number,number][], coat: Surface, n = 64) {
  build.turn(path.map(([x,y]) => [x*size[0],y*size[1]]),coat,n)
}

function bell(b: Build, part: Part) {
  const d = part.length, size: V3 = [d,d,d]
  turned(b,[d*.95238,d,d*.95238],[
    [0,0],[.47,0],[.497,.006],[.516,.02],[.525,.032],[.525,.058],
    [.514,.066],[.504,.078],[.485,.09],[.45,.103],[.446,.122],[.423,.134],[0,.134],
  ],'ebony')
  turned(b,[d*.95238,d,d*.95238],[[.504,.068],[.515,.073],[.51,.082],[.49,.088]],'brassRim')
  turned(b,size,[[.37,.132],[.375,.15],[.375,.2]],'rubber')
  turned(b,size,[
    [.345,.18],[.46,.18],[.487,.19],[.497,.2],[.5,.216],[.498,.231],[.492,.238],
    [.47,.245],[.462,.251],[.455,.29],[.45,.336],[.439,.388],[.42,.438],
    [.393,.483],[.354,.521],[.304,.553],[.243,.577],[.177,.594],
    [.122,.6],[.093,.602],[.085,.61],[0,.61],
  ],part.material,96)
  turned(b,size,[[.493,.19],[.5,.198],[.5,.205],[.491,.208]],'brassRim')
  turned(b,size,[
    [.072,.597],[.091,.605],[.092,.615],[.087,.622],[.045,.626],
    [.037,.638],[.037,.67],[.048,.685],[.079,.688],[.087,.695],
    [.087,.707],[.079,.715],[.052,.719],[0,.72],
  ],part.material)
}

function weight(b: Build, shape: Shape, part: Part) {
  const {size} = shape
  b.at(shape.pos,shape.rot,() => {
    turned(b,size,[
      [0,-.5],[.45,-.5],[.485,-.49],[.5,-.46],[.5,-.4],[.482,-.394],
      [.482,.225],[.5,.238],[.5,.286],[.49,.3],[.458,.315],[.19,.315],
      [.118,.327],[.106,.36],[.125,.39],[.178,.432],[.174,.467],[.155,.486],[0,.5],
    ],part.material)
    turned(b,size,[[.484,-.421],[.5,-.4],[.487,-.367],[.48,-.359]],'brassRim')
    turned(b,size,[[.478,.184],[.487,.207],[.487,.22],[.47,.238]],'bronze')
  })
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
  const r = Math.min(.009,l*.137)
  b.at(s.pos,undefined,() => {
    b.box([l,h-shoe*2,d],[0,0,0],p.material,l*.112,3)
    for (const sign of [-1,1]) {
      const y = sign*(h-shoe)*.5
      b.box([l*.985,shoe,d*.989],[0,y,0],'brass',l*.074)
      b.box([l,shoe*.13,d*.99],[0,y-sign*shoe*.385,0],'bronze',shoe*.031,1)
      for (const side of [-1,1]) {
        b.screw([0,y,side*(d*.495-r*.17)],r,[Math.SQRT1_2*side,0,0,Math.SQRT1_2])
        for (const end of [-1,1]) {
          b.screw([side*(l*.49-r*.19),y,end*(d*.5-l*.61)],r,[0,0,-Math.SQRT1_2*side,Math.SQRT1_2])
        }
      }
    }
  })
}

function trimStock(b: Build, p: Part, s: Shape) {
  const [x,y,z] = s.pos, [l,h,d] = s.size
  if (s.tag==='support' && d>l*2.7 && h>d*1.45) return rebound(b,p,s)
  const min = Math.min(l,h,d)
  const face: Surface = s.tag === 'support' || s.tag === 'plank' ? p.material : 'maple'
  b.box(s.size,s.pos,face,Math.min(min*.11,.007))
  if (s.tag === 'plank') {
    for (const a of [-1,1]) {
      b.screw([x+a*(l*.5-h*.86),y,z+d*.50],Math.min(h*.25,l*.04),front)
    }
  } else if (s.tag === 'base') {
    for (const a of [-1,1]) b.screw([x+a*l*.33,y+h*.5,z], min*.21)
  } else if (s.tag === 'support' && h < l*.6 && h < d*.6) {
    // Small hand-cut dovetails at the board ends and inset fasteners.
    const corner = Math.min(h*.53,l*.12,d*.12)
    for (const a of [-1,1]) {
      for (const v of [-1,1]) {
        const edge = z + v*d*.5
        b.box([corner,h*.28,h*.024],[x+a*(l-corner)*.499,y,edge], face === 'maple' ? 'oak' : 'ebony',h*.009,1)
        b.screw([x+a*(l*.5-corner*.5),y+h*.50,edge-v*corner*.57],corner*.16)
      }
    }
  } else if (s.tag === 'post') {
    b.box([l*1.10,l*.63,d*1.10], [x,y-h*.5+l*.88,z], 'brass',min*.06)
    b.box([l*1.04,l*.44,d*1.04], [x,y+h*.5-l*.88,z], 'brass',min*.06)
  }
}

function shape(b: Build, p: Part, body: BodySpec, s: Shape) {
  const [w,h,d] = s.size
  switch (s.tag) {
    case 'marble':
      b.ball(w/2,s.pos,p.material==='glass' ? marbleGlass() : p.material,64)
      return
    case 'domino': return domino(b,p,body,s)
    case 'weight': return weight(b,s,p)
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
  else for (const s of body.shapes) shape(b,p,body,s)
  const group = b.finish(body.key)
  if (added(p.kind)) movingDetails(group,p,body)
  registerContacts(group,body)
  return group
}

export function disposeBody(group:Group) {
  releaseDetails(group)
  disposeGroup(group)
}
