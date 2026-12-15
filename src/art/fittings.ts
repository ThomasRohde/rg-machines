import {ExtrudeGeometry,Shape as Outline} from 'three/webgpu'
import type {Part,Shape} from '../model.ts'
import {cheekOutline,leverStock,pendulumStock} from '../physics/fittings.ts'
import {Build,front} from './craft.ts'
import {inlaid,type Plate} from './joinery.ts'

export function soundbox(b:Build,p:Part,s:Shape) {
  const [x,y,z]=s.size
  if(s.tag==='soundbox'){
    const band=(plate:Plate)=>{
      const w=z*.435
      plate.insert([[-w,-y*.214],[w,-y*.214],[w,-y*.139],[-w,-y*.139]],'maple')
    }
    inlaid(b,s.size,s.pos,'walnut',Math.min(x,y,z)*.105,{left:band,right:band})
  }else if(s.tag==='felt'){
    // Two rubber pads sandwich a red felt layer at each vibration node.
    const cap=y*.224
    for(const sign of [-1,1])b.box([x,cap,z],[0,s.pos[1]+sign*(y-cap)*.5,s.pos[2]],'rubber',
      Math.min(x,z,cap)*.185,3)
    b.box([x*.964,y-cap*2,z*.964],s.pos,'red',Math.min(x,y,z)*.105,3)
  }else{
    const r=Math.min(x*.135,z*.028,y*1.04)
    // The top plane is also the contact surface, including both screws.
    inlaid(b,s.size,s.pos,p.material,Math.min(x,y,z)*.16,{top:plate=>{
      for(const sign of [-1,1])plate.screw(0,sign*z*.276,r,'ebony')
    }})
  }
}

export function lever(b:Build,p:Part,s:Shape){
  const [l,h,d]=s.size
  const {thickness:t,span,plate}=leverStock(p)
  if(s.tag==='stand'){
    const stripe=(plate:Plate)=>{
      const w=l*.387
      plate.insert([[-w,h*.117],[w,h*.117],[w,h*.225],[-w,h*.225]],'brass')
    }
    inlaid(b,s.size,s.pos,'maple',Math.min(l,h,d)*.11,{front:stripe,back:stripe})
  }else if(s.tag==='cheek'){
    const edge=cheekOutline(p,s),outline=new Outline()
    outline.moveTo(...edge[0])
    for(const point of edge.slice(1))outline.lineTo(...point)
    outline.closePath()
    const bevel=Math.min(d*.1,t*.052)
    const cheek=new ExtrudeGeometry(outline,{depth:d-2*bevel,bevelEnabled:true,
      bevelSize:bevel,bevelThickness:bevel,bevelSegments:3})
    const uv=cheek.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setXY(i,.2+uv.getY(i)*2,.1+uv.getX(i)*5)
    b.add(cheek.translate(s.pos[0],s.pos[1],s.pos[2]-d/2+bevel),'maple')
  }else if(s.tag==='axis'){
    b.at(s.pos,front,()=>{
      b.cylinder(l*.5,h-t*.28,[0,0,0],'brass',64)
      for(const sign of [-1,1]){
        const face=sign*(span*.5-t*.285)
        const seat=plate*(1-.785)/2
        b.cylinder(t*.46,t*.105+seat,[0,face+sign*(t*.05-seat/2),0],'bronze',80)
        b.cylinder(t*.392,t*.079,[0,face+sign*t*.139,0],'brass',80)
        b.screw([0,face+sign*t*.177,0],t*.255,sign<0?[1,0,0,0]:undefined,'brassRim')
      }
    })
  }else{
    const pins=(plate:Plate)=>{
      for(const sign of [-1,1]){
        const end=l*.5-t*.84
        if(Math.abs(sign*end+s.pos[0])>t*.76)plate.screw(sign*end,0,t*.197,'bronze')
      }
    }
    inlaid(b,s.size,s.pos,p.material,Math.min(l,h,d)*.113,{front:pins,back:pins})
    // At an extreme pivot a round brass eye extends past the end grain.
    if(Math.min(p.pivot,1-p.pivot)*l<t*.45)
      b.at([0,0,0],front,()=>b.cylinder(t*.447,d*.992,[0,0,0],'bronze',80))
  }
}

export function pendulum(b:Build,p:Part,s:Shape){
  const [x,y,z]=s.pos,[l,h,d]=s.size,w=p.width
  const {r,post,face,pinEnd}=pendulumStock(p)
  if(s.tag==='pin'){
    b.at([0,p.height,0],front,()=>{
      b.cylinder(r,h-r*.72,[0,z-r*.36,0],'brass',56)
      b.cylinder(post*.317,w*.068,[0,face+w*.033,0],'bronze',72)
      b.cylinder(post*.24,w*.028,[0,face+w*.08,0],'brass',72)
      b.cylinder(post*.307,w*.043,[0,pinEnd-w*.071,0],'bronze',72)
      b.screw([0,pinEnd-w*.05,0],post*.241,undefined,'brassRim')
    })
  }else if(s.tag==='beam'){
    b.box(s.size,s.pos,'maple',post*.079,3)
    b.screw([0,y+h/2,-w*1.55],post*.219,undefined,'brassRim')
  }else if(s.tag==='post'){
    b.box(s.size,s.pos,'maple',post*.074)
    for(const sign of [-1,1]){
      const sleeve=Math.min(h*.26,post*.485)
      b.box([l*1.062,sleeve,d*1.062],[x,y+sign*(h-sleeve)*.5,z],'brass',sleeve*.083,3)
    }
  }else if(s.tag==='base'){
    inlaid(b,s.size,s.pos,'maple',Math.min(l,h,d)*.114,{top:plate=>{
      for(const sign of [-1,1])plate.screw(sign*l*.336,0,post*.146,'bronze')
    }})
  }else if(s.tag==='rod'){
    // The sleeve turns with the rod. Leave a thrust gap at both stops.
    b.at([0,0,0],front,()=>{
      b.turn([[r,-w*.104],[post*.295,-w*.104],[post*.32,-w*.099],[post*.339,-w*.085],
        [post*.339,w*.085],[post*.32,w*.099],[post*.295,w*.104],[r,w*.104]],'brass',80)
      for(const sign of [-1,1])b.cylinder(post*.344,w*.017,[0,sign*w*.069,0],'bronze',80)
    })
    const shaft=h-post*.24-w*.47
    if(shaft>0)b.cylinder(l*.5,shaft,[0,-post*.24-shaft*.5,0],'brass',48)
    const length=Math.min(Math.max(0,h-w*.5-post*.339),w*.15)
    if(length>0){
      const base=-h+w*.49
      b.at([0,base,0],undefined,()=>b.turn([[w*.088,0],[w*.088,length*.52],
        [w*.083,length*.61],[w*.064,length*.69],[w*.059,length*.83],
        [w*.052,length*.92],[w*.035,length]],'bronze',64))
      b.cylinder(w*.089,length*.128,[0,base+length*.26,0],'brassRim',64)
    }
  }else if(s.tag==='bob') b.ball(w*.5,s.pos,p.material,96)
}
