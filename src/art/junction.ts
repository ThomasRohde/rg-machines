import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { face,rotateX,sides,yaw } from '../props/rig.ts'
import { gateStock,forkStock,tilt } from '../props/turns-layout.ts'
import type { Build } from './craft.ts'
import { drive,layer } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'

/** Inset nosings leave the tread at the exact collision height. Fit the
 * fastener to each riser, including the last one on a shallow flight. */
export function staircase(b:Build,p:Part,body:BodySpec){
  const guard=p.material==='red'?'walnut':'red'
  for(const s of body.shapes){
    const [d,h,w]=s.size
    const radius=Math.min(d,h,w)*.051
    if(s.tag==='step'){
      const pin=(plate:Plate)=>plate.screw(0,0,Math.min(w,d,h)*.123,'bronze')
      inlaid(b,s.size,s.pos,p.material,radius,{
        top:plate=>{
          plate.line(d*.367,0,d*.09,w*.832,'brass')
          plate.line(d*.289,0,d*.017,w*.832,'bronze')
        },front:pin,back:pin,
      })
    }else{
      const line=(plate:Plate)=>plate.line(0,h*.309,d*.79,h*.035,'brassRim')
      inlaid(b,s.size,s.pos,guard,radius,s.pos[2]>0?{front:line}:{back:line})
    }
  }
}

export function slalom(b:Build,p:Part,body:BodySpec){
  const {height:h,width:w}=p
  const studs=body.shapes.filter(s=>s.tag==='stud')
  const holes=(plate:Plate,side:number)=>{
    for(const s of studs)plate.circle(side*s.pos[0],s.pos[1]-h*.5,s.size[0]*.5,48)
  }
  for(const s of body.shapes){
    const bevel=Math.min(...s.size)*.093
    if(s.tag==='clear'){
      inlaid(b,s.size,s.pos,'clear',bevel,{
        front:plate=>holes(plate,1),back:plate=>holes(plate,-1),
      })
    }else if(s.tag==='backboard'){
      inlaid(b,s.size,s.pos,p.material,bevel,{
        back:plate=>{
          for(const peg of studs)plate.screw(-peg.pos[0],peg.pos[1]-h*.5,peg.size[0]*.409,'bronze')
        },
      })
    }else if(s.tag==='edge'){
      const pins=(plate:Plate)=>{
        for(const y of [-.421,.421])plate.screw(0,h*y,Math.min(s.size[0],s.size[2])*.246)
      }
      inlaid(b,s.size,s.pos,p.material==='maple'?'walnut':'maple',bevel,
        s.pos[0]>0?{right:pins}:{left:pins})
    }else{
      // The shaft enters the backboard and passes through the acrylic.
      // An enamel washer and a low head hold the front of the assembly.
      const [x,y]=s.pos,r=s.size[0]*.5
      const color=studs.indexOf(s)%2?'scarlet':'teal'
      b.at([x,y,w*.53],face,()=>{
        b.cylinder(r,w*1.014,[0,-w*.507,0],'brass',48)
        b.turn([[r,0],[r*1.218,0],[r*1.28,r*.036],[r*1.28,r*.148],
          [r*1.218,r*.211],[0,r*.211]],color,48)
        b.screw([0,r*.212,0],r*.72,undefined,'brassRim')
      })
    }
  }
}

/** Bearing sleeves and fixed stop blocks flank the flap. The emblem
 * and edge bands sit in the leaf, even at the thinnest setting. */
export function flap(b:Build,p:Part,body:BodySpec){
  const {height:h,width:w}=p
  const {radius:r,span,top}=gateStock(p)
  if(body.motion==='fixed'){
    for(const s of body.shapes){
      if(s.tag==='post'){
        const socket=(plate:Plate)=>{plate.circle(0,h-top*.5,r*.52,48)}
        inlaid(b,s.size,s.pos,'walnut',Math.min(...s.size)*.104,{front:socket,back:socket})
      }else if(s.tag==='stop'){
        b.box(s.size,s.pos,'bronze',Math.min(...s.size)*.08)
      }else b.at(s.pos,face,()=>b.cylinder(r*.52,s.size[1]-w*.019,[0,0,0],'steel',48))
    }
    for(const sign of sides){
      b.at([0,h,w*.5475*sign],rotateX(sign*Math.PI/2),()=>{
        b.cylinder(r*.938,w*.0325,[0,w*.01625,0],'bronze',56)
        b.screw([0,w*.0325,0],r*.84)
      })
    }
    return
  }
  const blade=body.shapes[0],[,length]=blade.size
  const mark=(plate:Plate,entry:boolean)=>{
    for(const sign of sides)plate.line(0,sign*length*.334,span*.925,length*.043,'brassRim')
    const a=Math.min(length,span)*.242
    plate.disk(0,0,a,'brassRim',ring=>{
      ring.disk(0,0,a*.904,entry?'teal':'scarlet',face=>{
        if(entry)face.insert([[-.443*a,-.517*a],[-.443*a,.517*a],[.576*a,0]],'ivory')
        else face.line(0,0,a*1.237,a*.314,'ivory')
      })
    })
  }
  inlaid(b,blade.size,blade.pos,p.material,Math.min(...blade.size)*.102,{
    left:plate=>mark(plate,true),right:plate=>mark(plate,false),
  })
  b.at([0,0,0],face,()=>{
    const a=span*.5
    b.turn([[r*.56,-a],[r*.934,-a],[r,-a+r*.066],[r,a-r*.066],
      [r*.934,a],[r*.56,a],[r*.56,-a]],'brassRim',56)
  })
}

function dialFace(b:Build,r:number,side:number){
  // Turned bezel, enamel face, graduated arc, and a fixed centre stud.
  b.at([0,0,0],face,()=>{
    b.turn([[0,0],[r*.961,0],[r,r*.034],[r,r*.121],[r*.971,r*.146],
      [r*.922,r*.146],[r*.896,r*.119],[r*.896,r*.11]],'brass',72)
    b.cylinder(r*.082,r*.159,[0,r*.18,0],'bronze',48)
    b.screw([0,r*.256,0],r*.165,undefined,'brassRim')
  })
  b.at([0,0,r*.11],undefined,()=>{
    const outline:[number,number][]=Array.from({length:72},(_,i)=>
      [r*.896*Math.cos(Math.PI*i/36),r*.896*Math.sin(Math.PI*i/36)])
    const face=new Plate(b,0,0,outline)
    face.circle(0,0,r*.082,48)
    face.disk(r*.758*side,0,r*.101,'scarlet')
    face.disk(-r*.758*side,0,r*.101,'teal')
    for(let i=1;i<12;i++){
      const a=i*Math.PI/12
      face.disk(r*.77*Math.cos(a),r*.77*Math.sin(a),r*(i%3?.023:.048),'ink',undefined,20)
    }
    face.flat('ivory')
  })
}

export function junction(b:Build,p:Part,body:BodySpec){
  const {height:h,width:w,length:l}=p
  if(body.motion!=='fixed'){
    const s=body.shapes[0],[,thickness,d]=s.size
    const bands=(plate:Plate)=>{
      for(const sign of sides){
        plate.line(sign*l*.4,0,l*.092,d*.891,sign>0?'scarlet':'teal')
        plate.line(sign*l*.328,0,l*.016,d*.891,'brassRim')
      }
    }
    const edge=(plate:Plate)=>{
      for(const sign of sides)plate.line(sign*l*.326,0,l*.203,thickness*.263,'brass')
    }
    b.at(s.pos,s.rot,()=>inlaid(b,s.size,[0,0,0],p.material,Math.min(...s.size)*.084,{
      top:bands,bottom:bands,front:edge,back:edge,
    }))
    return
  }
  const {dial:r,shaft}=forkStock(p)
  for(const s of body.shapes){
    const sign=Math.sign(s.pos[2])
    if(s.tag==='cheek'){
      const socket=(plate:Plate)=>{plate.circle(0,0,shaft,48)}
      inlaid(b,s.size,s.pos,'clear',Math.min(...s.size)*.059,{front:socket,back:socket})
    }else if(s.tag==='pin'){
      b.at(s.pos,face,()=>b.cylinder(shaft,s.size[1]+w*.009,[0,0,0],'bronze',48))
    }else if(s.tag==='pillar'){
      const pins=(plate:Plate)=>{
        for(const y of [-.897,.897])plate.screw(0,y*h,Math.min(s.size[0],h*.25)*.221,'bronze')
      }
      inlaid(b,s.size,s.pos,'brass',Math.min(...s.size)*.136,sign>0?{front:pins}:{back:pins})
    }else if(s.tag==='dial'){
      b.at([0,h,w*.555*sign],sign>0?undefined:yaw(Math.PI),()=>dialFace(b,r,sign))
    }
  }
}

/** Gear each pointer to the recorded throw. A signal can arrive several
 * frames after the first movement and cannot describe a stalled switch. */
export function indicators(g:T.Group,p:Part){
  const {dial:r}=forkStock(p)
  const pointer=layer(g,b=>{
    for(const sign of sides){
      const shape=new T.Shape()
      const outline=[[-.29,-.081],[-.18,-.171],[.18,-.171],[.249,-.081],[.393,-.081],
        [.393,-.192],[.687,0],[.393,.192],[.393,.081],[.249,.081],[.18,.171],
        [-.18,.171],[-.29,.081]]
      for(const [i,[x,y]] of outline.entries()){
        if(i===0)shape.moveTo(x*r,y*r)
        else shape.lineTo(x*r,y*r)
      }
      shape.closePath()
      const bore=new T.Path()
      bore.absarc(0,0,.098*r,0,Math.PI*2,true)
      shape.holes.push(bore)
      const needle=new T.ExtrudeGeometry(shape,{depth:.052*r,bevelSize:.009*r,bevelThickness:.009*r,
        bevelSegments:2,curveSegments:24})
      b.add(needle.translate(0,0,sign*(p.width*.555+r*.185)-.026*r),'ink')
    }
  })
  pointer.position.y=p.height
  drive(g,p,(part,groups)=>{
    const arm=groups.get(part.id+':0')
    const q=arm&&g.quaternion.clone().invert().multiply(arm.quaternion)
    const rotation=q?2*Math.atan2(q.z,q.w):0
    const angle=Math.atan2(Math.sin(rotation),Math.cos(rotation))
    pointer.rotation.z=Math.PI*Math.max(0,Math.min(1,angle/(2*tilt)))
  })
}
