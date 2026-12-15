import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { eraser,hardback,pencil } from './stationery.ts'
import { clampJoint } from '../props/clamp.ts'
import { face, rotateX, turn, yaw, rollingLip, turnedRim } from '../props/rig.ts'
import { Build,right } from './craft.ts'
import { clothespin,pencilcase,ruler } from './desk.ts'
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
    case 'pencil':return pencil(b,p)
    case 'eraser':return eraser(b,p)
    case 'ruler':return ruler(b,p,body)
    case 'clothespin':return clothespin(b,p,body)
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
    case 'book':return hardback(b,p)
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
    case 'pencilcase':return pencilcase(b,p,body)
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
    // The lower gate stays clear while the pencil passes through.
    // The lock tumbler turns in its escutcheon when the lid seats.
    const d=Math.min(l,w,h)*.094
    const latch=layer(g,b=>{
      b.at([0,0,0],right,()=>b.cylinder(d*.77,d*.36,[0,0,0],'bronze',40))
      b.box([d*.16,d*1.162,d*.373],[-d*.241,0,0],'brassRim',d*.056)
    })
    latch.position.set(-l*.5-d*.305,h*.211,0)
    drive(g,p,(part,_,take,t)=>{
      const time=age(take,part,t)
      latch.rotation.x=time<0?pi/2:Math.max(0,pi/2-time*21)
    })
  }
}
