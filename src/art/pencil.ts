import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { clampJoint } from '../props/clamp.ts'
import { face, rotateX, turn, yaw, rollingLip, turnedRim } from '../props/rig.ts'
import { Build, front } from './craft.ts'
import type { Surface } from './materials.ts'
import { age, drive, layer, ring, solid, stock, strand, tube } from './detail.ts'

const pi=Math.PI
const sides=[-1,1]

function annulus(b:Build,outer:number,inner:number,width:number,material:Surface) {
  const shape=new T.Shape()
  shape.absarc(0,0,outer,0,2*pi,false)
  const hole=new T.Path()
  hole.absarc(0,0,inner,0,2*pi,true)
  shape.holes.push(hole)
  const lip=Math.min(width*.04,(outer-inner)*.085)
  b.add(new T.ExtrudeGeometry(shape,{depth:width-2*lip,bevelSegments:2,bevelSize:lip,bevelThickness:lip,
    curveSegments:32}).translate(0,0,-width*.5+lip),material)
}

function leaf(b:Build,l:number,h:number,w:number,m:Surface) {
  b.box([l,h,w],[0,0,0],m,h*.18)
  b.box([.004,h*1.018,w*1.01],[l*.5-.002,0,0],'brass')
  const steps=Math.min(80,Math.floor(l/.002))
  for(let i=1;i<steps;i++){
    const ink=i%10===0?'red':'ink'
    const size=i%10===0?.52:i%5===0?.37:.21
    b.box([Math.min(.00076,l/steps*.39),h*1.013,w*size],[(i/steps-.5)*l,0,w*(.5-size*.5)],ink,0)
    if(i%10===0)b.box([.002,.00027,w*.18],[(i/steps-.5)*l,h*.50,-w*.276],'red',0)
  }
}

export function drawPencil(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,height:h,material:m}=p
  const fixed=body.motion==='fixed'
  switch(p.kind) {
    case 'coin':{
      const gold=m==='brass',shine=gold?'brassRim':'satin',dark=gold?'bronze':'ink'
      b.at([0,0,0],face,()=>{
        const lip=rollingLip(l,w),edge=l*.5-lip,relief=Math.min(w*.178,l*.011)
        const faceY=w*.5-relief,land=edge*.94
        // Burnished rim and reeded edge stay inside the nominal cylinder.
        b.turn(turnedRim(l*.99,w,0,relief),m,112)
        const side=w-2*lip,inset=Math.min(.00008,l*.003,side*.09)
        for(let i=0;i<56;i++)b.at([0,0,0],yaw(i*pi/28),()=>
          b.box([l*.022,side*.98,l*.008],[0,0,l*.4958],shine,inset,2))
        for(const a of sides)b.at([0,faceY*a,0],rotateX(a<0?pi:0),()=>{
          // Flat-bottomed inlays read on even the thinnest token. Keep
          // their width radial and their relief in the axial budget.
          const inlay=(r:number,half:number,coat:Surface)=>{
            b.turn([[land*(r-half),-relief*.1],[land*(r+half),-relief*.1],
              [land*(r+half),relief*.52],[land*(r+.76*half),relief*.74],
              [land*(r-.76*half),relief*.74],[land*(r-half),relief*.52],
              [land*(r-half),-relief*.1]],coat,96)
          }
          inlay(.952,.018,shine)
          inlay(.715,.017,dark)
          for(let i=0;i<16;i++)b.at([0,0,0],yaw(i*pi/8),()=>{
            b.cylinder(land*(i===0?.066:.044),relief*.72,[0,relief*.23,land*.834],shine,20)
            if(!(i%2))b.box([land*.086,relief*.83,land*.188],[0,relief*.28,land*.502],shine,relief*.21)
          })
          inlay(.298,.047,dark)
          b.cylinder(land*.256,relief*1.04,[0,relief*.4,0],shine,72)
        })
      })
      break
    }
    case 'pencil':{
      b.at([0,0,0],face,()=>{
        const colour=m==='red'?'scarlet':'sunflower'
        b.at([0,w*.045,0],yaw(pi/6),()=>{
          b.add(new T.CylinderGeometry(l/2,l/2,w*.91,6),colour)
        })
        b.add(new T.CylinderGeometry(l*.486,l*.11,w*.076,6).rotateY(pi/6).translate(0,-w*.448,0),'birch')
        b.add(new T.CylinderGeometry(l*.108,l*.017,w*.015,12).translate(0,-w*.493,0),'soot')
        b.cylinder(l*.488,w*.105,[0,w*.394,0],'brass')
        for(const z of [.35,.362,.424,.436]) b.cylinder(l*.501,w*.006,[0,w*z,0],'brassRim')
        b.cylinder(l*.452,w*.056,[0,w*.472,0],'persimmon')
        for(let i=0;i<3;i++)b.at([0,0,0],yaw(i*2*pi/3),()=>{
          b.box([l*.094,w*.57,l*.026],[0,-w*.063,l*.433],'parchment',0)
          for(let j=0;j<3;j++)b.box([l*.16,w*.011,l*.026],[0,(.255+j*.028)*w,l*.433],'brassRim',0)
        })
      })
      break
    }
    case 'eraser':{
      b.box([l,h,w],[0,0,0],m==='ivory'?'wax':'rubber',Math.min(h,l,w)*.168,4)
      b.box([l*.54,h*1.018,w*1.014],[l*.058,0,0],'cerulean',h*.054,2)
      for(const x of [-.173,.29])b.box([l*.038,h*1.032,w*1.025],[l*x,0,0],'parchment',.00021)
      for(let j=0;j<3;j++)b.at([l*(-.047+j*.108),h*.516,0],yaw(-.34),()=>{
        b.box([l*.05,h*.016,w*.625],[0,0,0],j===1?'sunflower':'parchment',0)
      })
      b.box([l*.283,h*.16,w*.017],[l*.056,0,w*.508],'parchment',0)
      break
    }
    case 'ruler':{
      const blade=body.shapes[0]
      b.at(blade.pos,blade.rot,()=>leaf(b,blade.size[0],h,w,m))
      if(fixed){
        solid(b,body.shapes[1],'brass')
        b.screw([0,h*1.53,w*.59],h*.59,front)
      }
      break
    }
    case 'clothespin':{
      const {r,wire,span,gap,depth,post,toe,pivot,shoulder}=clampJoint(p)
      if(fixed) {
        b.box([l*.407+post,h*.105,w],[(post-l*.407)/2,h*.0525,0],m,h*.012)
        b.box([post*2,shoulder-h*.105,w],[0,(shoulder+h*.105)/2,0],m,r*.088)
        b.at([0,pivot,0],face,()=>{
          b.cylinder(r*.52,w*1.22,[0,0,0],'bronze')
          b.cylinder(r*.31,w*1.258,[0,0,0],'brassRim')
        })
        for(const a of sides){
          const z=a*w*.428
          b.box([r*.86,pivot-shoulder,w*.103],[0,(pivot+shoulder)/2,z],'bronze',r*.064)
          b.at([0,pivot,z],face,()=>b.cylinder(r*.65,w*.106,[0,0,0],'brass'))
          b.screw([0,pivot,a*w*.621],r*.414,a>0?front:rotateX(-pi/2),'steel')
        }
        // Fixed tail terminates in a brass shoe on the post.
        b.cylinder(wire,2.24*r,[-r,pivot-1.12*r,-span/2],'steel')
        b.ball(wire,[-r,pivot,-span/2],'steel',16)
        b.box([r*1.22-post,r*.51,wire*3.1],[-(post+r*1.22)/2,pivot-r*2.15,-span/2],'brass',wire*.54)
      } else {
        for(const a of sides){
          const beam=l*.5-gap
          b.box([beam,depth*2,w],[a*(gap+beam/2),0,0],m,depth*.23)
          const z=a*w*.552
          b.box([2*gap+2.03*r,depth*1.51,w*.095],[0,0,z],'brass',r*.11)
          b.at([0,0,z],face,()=>b.cylinder(.73*r,w*.101,[0,0,0],'brass'))
          for(const k of sides)b.screw([k*(gap+r*.52),0,a*w*.596],Math.min(.24*r,depth*.56),a>0?front:rotateX(-pi/2))
        }
        // The free leg bears on the upper surface and travels with the jaw.
        b.ball(wire,[0,r,span/2],'steel',16)
        tube(b,[[0,r,span/2],[gap,r,span/2],[gap+r*.49,r,span/2],[toe,depth+wire,span/2],
          [toe+.45*r,depth+wire,span/2]],wire,'steel',26)
        b.box([r*.48,2.62*wire,wire*3.36],[toe+r*.28,depth+1.31*wire,span/2],'brass',wire*.59)
        solid(b,body.shapes[1],m)
        solid(b,body.shapes[2],m)
        for(let i=0;i<7;i++) b.box([l*.012,.0006,w*.95],[(-.47+i*.032)*l,depth,0],'walnut',0)
        b.box([l*.112,h*.036,w*1.015],[l*.422,-h*.847,0],'rubber')
      }
      break
    }
    case 'stapler':{
      if(fixed){
        stock(b,p,body,{sole:'ebony',back:'steel',pivot:'brass'})
        b.box([l*.24,h*.055,w*.88],[l*.344,h*.165,0],'steel')
        for(const side of sides)b.box([l*.027,.0005,w*.416],[l*.364,h*.195,w*.166*side],'soot',0)
      } else {
        const cap=body.shapes[0]
        b.at(cap.pos,cap.rot,()=>{
          b.box(cap.size,[0,0,0],m==='red'?'scarlet':m,h*.185,4)
          b.box([l*.893,h*.129,w*.62],[0,-h*.247,0],'steel')
          b.box([l*.81,h*.032,w*.63],[0,-h*.224,0],'ink',0)
          b.box([l*.328,.001,w*.34],[l*.145,h*.23,0],'ebony')
        })
        solid(b,body.shapes[1],'steel')
      }
      break
    }
    case 'book':{
      const cover=body.shapes[0]
      b.at(cover.pos,cover.rot,()=>{
        b.box([l,h*.19,w],[0,-h*.405,0],m,h*.062)
        b.box([l*.985,h*.778,w*.079],[0,h*.02,0],m)
        for(const a of sides){
          b.box([l*.977,h*.796,w*.46],[0,h*.093,a*w*.242],'linen',h*.065)
          b.box([l*.974,h*.054,w*.47],[0,h*.476,a*w*.239],'parchment',h*.019)
          for(let j=0;j<4;j++) b.box([l*.976,h*.024,w*.461],[0,h*(-.2+j*.158),a*w*.242],'cord',0)
          for(let j=0;j<9;j++){
            const wide=l*(.24+.104*Math.abs(Math.sin(j*3.76)))
            b.box([wide,.00053,w*.008],[-l*.439+wide*.5,h*.505,w*(.106+j*.036)*a],'cord',0)
          }
          b.box([l*.282,.00053,w*.014],[-l*.299,h*.505,w*.061*a],'red',0)
          // A pair of little orbital diagrams on the open atlas.
          for(const j of [1,2,3])ring(b,[l*.185,h*.505,a*w*.236],w*.043*j,.00032,'teal',rotateX(pi/2),30)
          for(let i=0;i<3;i++)b.cylinder(.0024,.00032,[l*.185+w*(i*.061-.045),h*.505,a*w*(.215+i*.034)],'red')
        }
        b.box([l*.55,h*.036,w*.031],[l*.202,h*.45,0],'scarlet')
        b.box([l*.018,h*.26,w*.04],[l*.494,h*.35,0],'red')
      })
      break
    }
    case 'tape':{
      const d=l*p.tune!.bore/200,c=m==='red'?'scarlet':'ivory'
      annulus(b,l*.496,d+l*.025,w,c)
      annulus(b,d+l*.026,d,w,'cord')
      for(const a of sides){
        for(let i=1;i<=5;i++) ring(b,[0,0,w*.5*a],d+l*.025+(l*.474-d)*i/6,l*.0022,m==='red'?'red':'linen')
        ring(b,[0,0,w*.50*a],d+l*.014,l*.01,'parchment')
      }
      b.at([0,0,0],turn(-.48),()=>b.box([l*.105,l*.017,w*1.03],[0,l*.499,0],'teal'))
      break
    }
    case 'pen':{
      stock(b,p,body,{socket:'walnut',click:'red',nib:'soot'})
      if(fixed) {
        b.cylinder(l*.319,h*.33,[0,h*.368,0],'ink',24)
        for(let i=0;i<12;i++)b.cylinder(l*.33,h*.006,[0,h*(.226+i*.026),0],'rubber')
        for(const y of [.083,.192,.526,.878])b.cylinder(l*.316,h*.024,[0,h*y,0],'brassRim')
        tube(b,[[0,h*.885,l*.21],[0,h*.888,l*.38],[0,h*.81,l*.369],[0,h*.632,l*.32]],l*.041,'steel')
        b.ball(l*.068,[0,h*.632,l*.327],'steel')
        b.add(new T.CylinderGeometry(l*.272,l*.084,h*.098,20).translate(0,h*.143,0),m)
      } else {
        b.cylinder(l*.25,h*.029,[0,h*.014,0],m)
      }
      break
    }
    case 'pencilcase':{
      const t=Math.min(l,w,h)*.094
      if(fixed) {
        stock(b,p,body,{bottom:'teal',pivot:'brass'})
        for(const sign of sides) {
          b.box([l,t*.48,t],[0,h,w*.5*sign-sign*t*.5],'brass',t*.095)
          for(const x of [-.426,.426]) b.screw([l*x,h*.266,w*.5*sign],t*.65,front)
        }
        for(const z of [-.41,0,.41])b.at([l*.5,h+t*.5,z*w],front,()=>b.cylinder(t*1.21,w*.089,[0,0,0],'brassRim'))
        b.box([l*.81,t*.085,w*.78],[0,t,0],'teal',0)
      } else {
        const lid=body.shapes[0]
        // Raised enamel and a real paper label need a little separation
        // from the lacquer, especially in the portrait camera's wide view.
        const relief=t+.00085
        b.at(lid.pos,lid.rot,()=>{
          b.box(lid.size,[0,0,0],m==='red'?'scarlet':m,t*.31,2)
          for(const sign of sides){
            b.box([l*.878,relief,t*.43],[0,0,w*.424*sign],'brassRim')
            b.box([t*.43,relief,w*.858],[l*.44*sign,0,0],'brassRim')
          }
          b.box([l*.09,t*1.45,w*.16],[-l*.45,0,0],'brass')
          b.box([l*.48,relief,w*.286],[0,0,0],'parchment')
          for(let i=0;i<3;i++) b.box([l*(.25+.06*i),relief+.0007,w*.015],[-l*(.058-.03*i),0,w*(i-1)*.059],i===0?'red':'cord',0)
        })
      }
      break
    }
  }
}

export function playPencil(g:T.Group,p:Part,body:BodySpec) {
  if(p.kind==='clothespin' && body.motion==='fixed'){
    const {wire,pivot,coil}=clampJoint(p)
    const spring=strand(g,'steel',136,12)
    const relative=new T.Quaternion()
    drive(g,p,(part,groups)=>{
      const arm=groups.get(part.id+':0')
      if(arm)relative.copy(g.quaternion).invert().multiply(arm.quaternion)
      const angle=arm?Math.atan2(2*relative.z*relative.w,1-2*relative.z*relative.z):0
      spring(wire,(v,u)=>{
        const [x,y,z]=coil(u,angle)
        v.set(x,y+pivot,z)
      })
    })
  }
  if(p.kind==='pencilcase' && body.motion==='fixed'){
    const {length:l,height:h,width:w}=p
    const latch=layer(g,b=>b.box([.004,h*.31,w*.132],[0,h*.124,0],'brass'))
    latch.position.set(-l*.505,h*.157,0)
    drive(g,p,(part,_,take,t)=>{
      const time=age(take,part,t)
      latch.rotation.z=time<0?.65:Math.max(0,.65-time*13)
    })
  }
}
