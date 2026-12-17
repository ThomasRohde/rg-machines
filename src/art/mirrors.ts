import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { bedding,bracket,mirrorSkin } from '../props/mirrors.ts'
import { face,yaw } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { ring,solid } from './detail.ts'

function stand(b:Build,p:Part,body:BodySpec){
  const {d,post,pad,z,arm}=bracket(p),h=p.height,m=p.material
  const r=.443*d
  b.turn([[0,0],[r-.002,0],[r,.0015],[r,.014],[r-.001,.016],
    [r-.003,.0176],[r-.004,.018],[0,.018]],'ebony',96)
  ring(b,[0,.004,0],r-.00032,.00089,m,face,96)
  for(const u of [.86,.69])ring(b,[0,.018,0],u*r,.00046,m,face,96)
  // Index the turn on the stationary foot. The twelve flush brass
  // marks remain readable even when the light catches the mirrors.
  for(let i=0;i<12;i++){
    const long=i%3===0,span=(long?.115:.064)*r
    b.at([0,0,0],yaw(i*Math.PI/6),()=>
      b.box([r*(long?.028:.014),.00042,span],[0,.01796,.78*r],m,.00012,1))
  }
  for(const s of body.shapes)if(s.tag==='tang'||s.tag==='arm')solid(b,s,m)
  b.at([0,0,z],undefined,()=>{
    b.turn([[0,0],[pad*.86,0],[pad,.001],[pad,.018],[pad*.91,.02],
      [post,.02]],'green',48)
    b.cylinder(post,arm-.02,[0,(arm+.02)*.5,0],m,48)
    ring(b,[0,.0193,0],pad*.918,pad*.058,'brassRim',face)
    b.turn([[post,.02],[pad*.9,.02],[post*1.12,.02+post],
      [post,.02+post]],'bronze')
  })
  for(const at of [0,z]){
    b.cylinder(1.2*post,post*2.1,[0,arm,at],'green',48)
    b.screw([0,arm+post*1.05,at],post*.76,undefined,m)
    for(const s of [-1,1])ring(b,[0,arm+s*.896*post,at],1.175*post,.055*post,m,face)
  }
  b.cylinder(.0225*d,.1525*d,[0,h+.59175*d,0],'steel')
  b.at([0,h,0],undefined,()=>{
    b.turn([[.0195,.5155],[.037,.5155],[.0435,.52],[.0435,.554],
      [.026,.5645],[.0225,.5645]].map(([x,y])=>[x*d,y*d]),m)
    ring(b,[0,d*.534,0],d*.043,d*.0024,'bronze',face)
    b.cylinder(.0195*d,.014*d,[0,d*.512,0],'bronze')
  })
}

export function globe(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')return stand(b,p,body)
  const d=p.length,m=p.material
  b.ball(bedding(p),[0,0,0],'midnight',96)
  const {vertices,indices}=mirrorSkin(p)
  const cut=new T.BufferGeometry()
  cut.setAttribute('position',new T.BufferAttribute(vertices,3))
  cut.setIndex(new T.BufferAttribute(indices,1))
  // Optical normals are constant across each pane, with a sharp break
  // at the bevel. Never smooth all the way around the ball.
  const mirrors=cut.toNonIndexed()
  mirrors.computeVertexNormals()
  b.add(mirrors,m==='brass'?'mirrorGold':'mirror')
  b.turn([[.073,.485],[.073,.497],[.068,.501],[.042,.504],
    [.042,.51],[.038,.512],[0,.512]].map(([x,y])=>[x*d,y*d]),m,64)
  b.turn([[0,-.5035],[.033,-.5035],[.057,-.501],[.0715,-.496],
    [.0715,-.485]].map(([x,y])=>[x*d,y*d]),m,64)
  for(const s of [-1,1])ring(b,[0,d*.494*s,0],d*(s>0?.073:.0715),.0014*d,'bronze',face)
}
