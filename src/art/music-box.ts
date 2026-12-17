import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { barrel, barrelPhase, button, needle, pins, pluck, tooth } from '../props/comb.ts'
import { scale } from '../props/music.ts'
import { across,face,rotateX,sides } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { drive,layer } from './detail.ts'

const zero:V3=[0,0,0]

function casework(b:Build,p:Part){
  const {length:d,height:h,width:w}=p
  const {hub:[x,y,z],r,clamp,tip,cap}=barrel(p)
  const bevel=Math.min(h*.027,w*.017,d*.017)
  b.box([d,h*.231,w],[0,h*.1155,0],p.material,bevel,4)
  for(const s of sides){
    b.box([d+bevel*.04,h*.012,w+bevel*.04],[0,h*(.12+.053*s),0],'brass',bevel*.14)
    for(const a of sides)b.screw([s*d*.443,h*.231,a*w*.437],Math.min(d*.021,w*.034))
    const at=x+s*d*.339
    b.box([d*.071,h*.047,r*.987],[at,h*.254,z],'bronze',bevel*.36)
    const height=y-h*.272-r*.222
    b.box([d*.052,height,r*.719],[at,h*.272+height/2,z],'brass',bevel*.529,3)
    // The shaft passes through two bored bronze bushes with a small
    // running clearance. The key turns outside the right hand cheek.
    b.at([at,y,z],across,()=>{
      b.turn([[r*.154,-d*.029],[r*.384,-d*.029],[r*.413,-d*.026],[r*.413,d*.026],
        [r*.384,d*.029],[r*.154,d*.029],[r*.154,-d*.029]],'bronze',72)
      for(const a of sides)b.at([0,a*d*.029,0],undefined,()=>{
        b.turn([[r*.153,-d*.001],[r*.266,-d*.001],[r*.266,d*.001],
          [r*.153,d*.001],[r*.153,-d*.001]],'satin',56)
      })
    })
  }
  const [bx,,bz]=button(p)
  b.at([bx,0,bz],undefined,()=>{
    b.turn([[cap*.25,h*.231],[cap*.616,h*.231],[cap*.64,h*.244],[cap*.64,h*.287],
      [cap*.483,h*.301],[cap*.44,h*.313],[cap*.44,h*.463],[cap*.466,h*.475],
      [cap*.466,h*.506],[cap*.431,h*.517],[cap*.25,h*.517],[cap*.25,h*.231]],'brass',56)
    b.turn([[cap*.439,h*.438],[cap*.449,h*.438],[cap*.449,h*.451],[cap*.439,h*.451]],'bronze',56)
  })
  // Each reed slides a fraction under the clamp as the pin winds it up.
  const ledge=y-tip-h*.069
  b.box([d*.54,ledge-h*.231,w*.138],[x,(ledge+h*.231)/2,clamp+w*.072],'bronze',bevel*.63)
  b.box([d*.548,h*.069,w*.144],[x,ledge+h*.0345,clamp+w*.072],'satin',bevel*.26)
  b.box([d*.548,tip*2,w*.111],[x,y,clamp+w*.088],'steel',bevel*.19)
  b.box([d*.542,h*.067,w*.127],[x,y+tip+h*.0335,clamp+w*.066],'brass',bevel*.32,3)
  for(const a of [-1,0,1])
    b.screw([x+a*d*.227,y+tip+h*.067,clamp+w*.066],Math.min(d*.026,w*.044),undefined,'steel')
}

function plunger(b:Build,p:Part){
  const h=p.height,{cap,depth}=barrel(p),y=h*.0555
  const low=y-depth
  b.cylinder(cap*.2365,h*.315+low,[0,(low-h*.315)/2,0],'satin',48)
  b.turn([[0,low],[cap*.88,low],[cap*.974,low+depth*.034],[cap,low+depth*.134],
    [cap,y-depth*.132],[cap*.967,y-depth*.033],[cap*.9,y],[cap*.848,y]],'scarlet',72)
  b.turn([[cap*.848,y],[cap*.767,y]],'brass',72)
  b.turn([[cap*.767,y],[cap*.318,y]],'scarlet',72)
  b.turn([[cap*.318,y],[0,y]],'ivory',72)
}

export function drawBox(b:Build,p:Part,body:BodySpec){
  const {length:d}=p
  const {r,lane,stud,pin,bow}=barrel(p)
  if(body.motion==='fixed')return casework(b,p)
  if(body.motion==='slide')return plunger(b,p)
  b.at(zero,across,()=>{
    b.cylinder(r*.143,d*.804,[0,d*.031,0],'steel',48)
    b.cylinder(r,d*.578,zero,'spunGold',112)
    for(const s of sides){
      b.at([0,s*d*.296,0],undefined,()=>{
        b.turn([[r*.704,-d*.0085],[r*1.029,-d*.0085],[r*1.0435,-d*.006],
          [r*1.0435,d*.006],[r*1.029,d*.0085],[r*.704,d*.0085]],'bronze',112)
      })
      b.cylinder(r*.903,d*.016,[0,s*d*.298,0],'brassRim',112)
      for(const a of [.841,.785,.497]){
        const y=s*d*.306
        b.turn([[r*(a-.014),y-d*.0004],[r*a,y-d*.0004],[r*a,y+d*.0004],
          [r*(a-.014),y+d*.0004],[r*(a-.014),y-d*.0004]],'brass',96)
      }
    }
    for(let i=1;i<scale.length;i++){
      const y=lane(i-.5)
      b.turn([[r*.999,y-d*.0022],[r*1.004,y-d*.0016],[r*1.004,y+d*.0016],
        [r*.999,y+d*.0022]],'brassRim',112)
    }

    const x=d*.436,t=bow/2
    b.box([r*.607,2*t,r*.185],[0,x,0],'brass',Math.min(r*.037,t*.31),3)
    b.cylinder(r*.167,t*2.08,[0,x,0],'bronze',56)
    b.screw([0,x+t*1.04,0],Math.min(r*.124,d*.033),undefined,'steel')
    for(const s of sides)b.at([s*r*.603,x,0],undefined,()=>{
      b.turn([[r*.197,-t*.86],[r*.212,-t],[r*.339,-t],[r*.3565,-t*.77],
        [r*.3565,t*.77],[r*.339,t],[r*.212,t],[r*.197,t*.86],[r*.197,-t*.86]],'brass',72)
    })
  })
  for(const p of pins)b.at([lane(p.key),0,0],rotateX(needle(p.turn)),()=>{
    const start=r*.984
    b.at([0,0,(start+pin)/2],face,()=>b.cylinder(stud,pin-start,zero,'steel',24))
    b.ball(stud,[0,0,pin],'satin',24)
  })
}

export function playBox(g:T.Group,p:Part){
  const b=barrel(p),{tip:t,width,span}=b
  const lip=Math.min(t*.18,width*.077)
  const length=span*1.019
  const pieces=scale.map((_,i)=>layer(g,b=>{
    // Extrude the rounded striking edge and the cantilever as one blade.
    // The local origin stays at the centre of curvature of the nose.
    const tooth=new T.Shape()
    tooth.moveTo(-length,-t+lip)
    tooth.lineTo(0,-t+lip)
    tooth.absarc(0,0,t-lip,-Math.PI/2,Math.PI/2,false)
    tooth.lineTo(-length,t-lip)
    tooth.closePath()
    b.add(new T.ExtrudeGeometry(tooth,{depth:width-2*lip,bevelSegments:2,bevelSize:lip,
      bevelThickness:lip,curveSegments:12}).rotateY(Math.PI/2).translate(lip-width/2,0,0),'satin')
    const stripe=Math.min(.027*span,t*.97)
    b.box([width*.72,t*.069,stripe],[0,t,2.4*t],'brassRim',0)
    b.box([width*.61,t*.061,stripe],[0,t,span*(.804-i*.063)],'bronze',0)
  }))
  // A take can contain 80,000 impacts. Index only this instrument's
  // notes once, then look up each tooth independently on any seek.
  const strikes=new WeakMap<Take,number[][]>()
  function score(take:Take){
    let events=strikes.get(take)
    if(!events){
      events=scale.map(()=>[])
      for(const h of take.hits)if(h.a===p.id&&h.type==='signal'&&h.note!==undefined)
        events[h.note].push(h.t)
      strikes.set(take,events)
    }
    return events
  }
  drive(g,p,(part,groups,take,t)=>{
    const notes=take&&score(take),end=take?t+1/take.hz:t
    const shaft=groups.get(part.id+':0')
    const angle=shaft?barrelPhase(part,shaft.quaternion):0
    pieces.forEach((piece,i)=>{
      const hit=notes?.[i].findLast(time=>time<=end)
      const state=tooth(b,i,pluck(b,i,angle,hit===undefined?Infinity:t-hit))
      piece.position.set(...state.pos)
      piece.rotation.x=state.angle
    })
  })
}
