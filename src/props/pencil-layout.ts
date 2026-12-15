import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { clampJoint } from './clamp.ts'
import { box, circle, disc, face, rig, sides, turn } from './rig.ts'

export function page(p:Part) {
  const c=Math.cos(p.angle),s=Math.sin(p.angle)
  const level=(p.height*c+p.length*Math.abs(s))*.5
  const onPage=(x:number,y=0,z=0):V3=>[x*c-(p.height*.5+y)*s,
    level+x*s+(p.height*.5+y)*c,z]
  return {level,onPage}
}
/** The page block is shorter and narrower than the hard cover.
 * A bead falling just beyond the paper can land on the lower board. */
export function bookStock(p:Part){
  const {height:h,length:l,width:w}=p
  const {level,onPage}=page(p)
  const rot=turn(p.angle)
  const board=h*.19,stack=h-board
  // Equal trim all around. Calibrated against both unedited book runs
  // (coin release, travelling pencil and final curtain cue). Bound the
  // overhang by the shorter edge on an unusually narrow binding.
  const trim=Math.min(.024*w,.024*l,.0987*h)
  const pages=box('pages',[l-2*trim,stack,w-2*trim],onPage(0,-stack/2),rot)
  const cover=box('cover',[l,board,w],onPage(0,-h+board/2),rot)
  return {pages,cover,level,rot}
}

/** Hexagonal writing stock with a crimped ferrule. Longitudinal
 * stations are fractions of the overall length along local Z. */
export const nib=-.41, ferrule=.34, rubber=.446
export const hexSide=Math.sqrt(3)/2
export function pencilTip(p:Part){
  const r=p.length*.5,w=p.width,mid=(nib-.5)/2
  return new Float32Array([[1,nib],[.22,-.486],[.036,-.5]].flatMap(([scale,z])=>
    Array.from({length:6},(_,i)=>{
      const a=i*Math.PI/3
      return [Math.cos(a)*r*scale,(z-mid)*w,Math.sin(a)*r*scale]
    }).flat()))
}
export const openAngle=1.54
const folded=(tag:string,size:V3,x:number,y:number,a:number):Shape=>
  box(tag,size,[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),0],turn(a))

/** The driven end is perpendicular to the anvil at full compression.
 * Taller bodies gain a raised wooden plinth under the steel sole. */
export function pressStock(p:Part){
  const {length:l,height:h,width:w}=p
  const depth=Math.min(h,l*.46)
  // Keep the original stroke even on tall, short-bodied models.
  const axle=-l*.416
  const open=Math.atan2(h*.38,l*.9)
  const shut=-Math.atan2(h*.244,l*.85)
  const stroke=open-shut
  const head=folded('handle',[l*.96,depth*.466,w*.724],l*.436,0,open)
  // Rotate the seat in the magazine to full travel. Hang the nose
  // vertically from that point, then bring it back to the open pose.
  const reach=l*.818*Math.cos(shut)+depth*.197*Math.sin(shut)
  const seatY=l*.818*Math.sin(shut)-depth*.197*Math.cos(shut)
  const anvil=h+seatY-depth*.37,sole=anvil-depth*.055
  const nose=folded('nose',[l*.078,depth*.37,w*.61],reach,seatY-depth*.185,stroke)
  const track=folded('track',[l*.714,depth*.116,w*.542],l*.457,-depth*.291,open)
  const seat=l*.232,spring=Math.min(depth*.085,w*.1)
  return {depth,axle,sole,anvil,reach,open,stroke,head,nose,track,seat,spring}
}

/** An annulus assembled from convex sectors leaves the core open for
 * other objects. Four chords per sector hold the outer radius within
 * 13 micrometres at the largest diameter. */
export const sectors=48
export function tapeHull(p:Part){
  const r=p.length/2,inner=r*p.tune!.bore/100,a=Math.PI/sectors
  const mid=(r+inner)/2
  const vertices:number[]=[]
  for(const z of [-p.width/2,p.width/2]){
    vertices.push(inner-mid,inner*Math.tan(a),z,inner-mid,-inner*Math.tan(a),z)
    for(let i=-2;i<=2;i++){
      const v=i*a/2
      vertices.push(r*Math.cos(v)-mid,r*Math.sin(v),z)
    }
  }
  return new Float32Array(vertices)
}

export function pencilLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind) {
    case 'coin':return [free([0,l/2,0],[disc('roller',l,w,[0,0,0],face)])]
    case 'pencil': {
      // Three inscribed rectangular prisms meet exactly at the six edges.
      const r=l*.5
      return [free([0,Math.sqrt(3)*r*.5,0],[
        ...[0,1,-1].map(i=>box('facet',[r,hexSide*l,w*.91],[0,0,w*.045],turn(i*Math.PI/3))),
        disc('tip',l*hexSide,w*(nib+.5),[0,0,w*(nib-.5)/2],face,.04),
      ])]
    }
    case 'eraser':return [free([0,h*.5,0],[box('eraser',[l,h,w],[0,0,0])])]
    case 'ruler':return [base(box('root',[l*.51,h,w],[-l*.245,h*.5,0]),
      disc('pin',h*1.26,w*1.18,[0,h*1.53,0],face)),
      hinge([0,h*1.53,0],[folded('leaf',[l*.5,h,w],l*.25,0,p.angle)],[-p.angle,Math.PI-p.angle])]
    case 'clothespin': {
      const {r,wire,depth,post,shoulder,pivot,stop}=clampJoint(p)
      // The strap and wooden halves share a single mass distribution.
      return [base(box('root',[l*.407+post,h*.105,w],[(post-l*.407)/2,h*.0525,0]),
        box('neck',[post*2,shoulder-h*.105,w],[0,(shoulder+h*.105)/2,0]),
        disc('coil',(r+wire)*2,w*1.25,[0,pivot,0],face)),
        hinge([0,pivot,0],[
          box('lever',[l,depth*2,w],[0,0,0],undefined,4),
          box('jaw',[l*.068,h*.84,w],[l*.448,-h*.42,0]),
          box('grip',[l*.114,h*.09,w],[l*.422,-h*.811,0])],[0,stop])]
    }
    case 'stapler': {
      const {axle,depth:d,sole,anvil,reach,stroke,head,nose,track}=pressStock(p)
      return [base(box('sole',[l,sole,w],[0,sole*.5,0]),
        ...sides.map(a=>box('cheek',[l*.146,h-sole,w*.121],[axle,(h+sole)/2,a*w*.4395])),
        disc('pivot',d*.26,w*1.052,[axle,h,0],face),
        box('anvil',[l*.163,anvil-sole,w*.82],[axle+reach,(anvil+sole)/2,0])),
        hinge([axle,h,0],[{...head,fraction:6},{...track,fraction:2},nose],[-stroke,0])]
    }
    case 'book': {
      const {pages,cover}=bookStock(p)
      return [base(pages,cover)]
    }
    case 'tape': {
      const n=sectors,inner=l*p.tune!.bore/200,r=l*.5
      return [free([0,r,0],circle(n,a=>box('tape',[r-inner,l*Math.sin(Math.PI/n),w],
        [Math.cos(a)*(r+inner)*.5,Math.sin(a)*(r+inner)*.5,0],turn(a))))]
    }
    case 'pen':
      return [base(disc('socket',l,h*.081,[0,h*.0405,0]),
        ...sides.map(a=>disc('post',l*.054,h*.092,[a*l*.168,h*.127,0])),
        disc('guide',l*.436,h*.059,[0,h*.1695,0]),
        disc('grip',l*.65,h*.332,[0,h*.365,0]),
        disc('barrel',l*.56,h*.381,[0,h*.7215,0])),
        slide([0,h*.966,0],[0,1,0],[-h*.074,0],[
          disc('click',l*.446,h*.123,[0,-h*.0275,0]),
          disc('nib',l*.086,h*.108,[0,-h*.796,0],undefined,.25)])]
    case 'pencilcase': {
      const t=Math.min(l,w,h)*.094
      return [base(box('bottom',[l,t,w],[0,t*.5,0]),
        ...sides.map(a=>box('side',[l,h,t],[0,h*.5,a*(w-t)*.5])),
        box('left',[t,h*.39,w],[-(l-t)*.5,h*.195,0]),
        box('right',[t,h,w],[(l-t)*.5,h*.5,0]),
        disc('pivot',t*2,w*1.024,[l*.5,h+t*.5,0],face)),
        hinge([l*.5,h+t*.5,0],[folded('lid',[l,t,w],-l*.5,0,-openAngle)],[0,openAngle])]
    }
    default:throw Error('Desk geometry missing for '+p.kind)
  }
}
