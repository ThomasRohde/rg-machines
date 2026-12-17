import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { eraser,hardback,pencil } from './stationery.ts'
import { clampJoint } from '../props/clamp.ts'
import { face, rotateX, yaw, rollingLip, turnedRim } from '../props/rig.ts'
import { Build,right } from './craft.ts'
import { clothespin,pencilcase,ruler } from './desk.ts'
import type { Surface } from './materials.ts'
import { pen,pressSpring,stapler,tape } from './office.ts'
import { age, drive, layer, strand } from './detail.ts'

const pi=Math.PI
const sides=[-1,1]

export function drawPencil(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,material:m}=p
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
    case 'stapler':return stapler(b,p,body)
    case 'book':return hardback(b,p)
    case 'tape':return tape(b,p)
    case 'pen':return pen(b,p,body)
    case 'pencilcase':return pencilcase(b,p,body)
  }
}

export function playPencil(g:T.Group,p:Part,body:BodySpec) {
  if(p.kind==='stapler' && body.motion==='fixed')pressSpring(g,p)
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
