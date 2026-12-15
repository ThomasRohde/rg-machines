import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { face } from '../props/rig.ts'
import { skinFor } from '../props/skin.ts'
import { Build, front } from './craft.ts'
import { age, drive, layer, ring, stock } from './detail.ts'

export function drawTurns(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,height:h}=p
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'loop':case 'spiral':case 'bank':case 'halfpipe':case 'funnel':case 'tube':
      for(const {points,indices,uv,coat} of skinFor(p).patches){
        const geometry=new T.BufferGeometry()
        geometry.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3))
        geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
        geometry.setIndex(indices)
        if(p.kind==='tube'&&coat==='clear'){
          // Keep the continuous cylindrical normal through the scale.
          const sign=points[0][1]===0?-1:1
          geometry.setAttribute('normal',new T.Float32BufferAttribute(points.flatMap(([x,,z])=>{
            const k=sign/Math.hypot(x,z)
            return [x*k,0,z*k]
          }),3))
        }else geometry.computeVertexNormals()
        b.add(geometry,coat)
      }
      stock(b,p,body,{skin:false,mast:'walnut',socket:'bronze',spoke:'brass',cap:'brassRim',plinth:'walnut'})
      break
    case 'stairs':
      stock(b,p,body,{stringer:'red'})
      for(const s of body.shapes) if(s.tag==='step') {
        b.box([s.size[0]*.15,.0012,w*.871],[s.pos[0]+s.size[0]*.425,s.size[1],0],'brass',0)
        b.screw([s.pos[0],s.size[1]*.5,w*.5],Math.min(w,s.size[0],s.size[1])*.107,front)
      }
      break
    case 'switchtrack':
      stock(b,p,body,{pin:'brass',cheek:'clear'})
      if(fixed) {
        b.screw([0,h,w*.602],w*.121,front)
        for(const x of [-.493,.493]) for(const z of [-.523,.523])
          b.box([l*.042,h*2,w*.082],[l*x,h,w*z],'brass',w*.03)
        b.box([w*.064,w*.244,.004],[l*.398,h-l*.089,w*.56],'scarlet')
      } else {
        b.at([0,0,0],body.shapes[0].rot,()=>{
          for(const x of [-.43,.43])b.box([l*.081,h*.118,w*.886],[l*x,0,0],x>0?'scarlet':'teal')
          b.box([l*.201,h*.082,.004],[l*.30,h*.028,w*.463],'brass')
        })
      }
      break
    case 'flap':
      stock(b,p,body,{pin:'steel',post:'walnut'})
      if(fixed){
        b.screw([0,h,w*.58],l*.075,front)
      }else {
        for(const a of [-1,1]) b.box([l*.088,h*.059,w*.843],[0,h*(-.45+a*.322),0],'brassRim')
        ring(b,[0,-h*.45,0],Math.min(h,w)*.209,w*.026,'ink',[0,.70710678,0,.70710678])
      }
      break
    case 'pegboard':
      stock(b,p,body,{clear:'clear',stud:'brass',edge:'maple'})
      for(const s of body.shapes)if(s.tag==='stud'){
        const [x,y]=s.pos
        b.at([x,y,w*.471],face,()=>b.cylinder(s.size[0]*.656,w*.06,[0,0,0],(x+y)*43%2>1?'scarlet':'teal'))
        b.screw([x,y,w*.503],s.size[0]*.33,front)
      }
      break
  }
}
export function playTurns(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion!=='fixed'||p.kind!=='switchtrack')return
  const w=p.width
  const pointer=layer(g,b=>{
    b.add(new T.ConeGeometry(w*.205,w*.57,3).rotateZ(-Math.PI/2).translate(w*.327,0,0),'scarlet')
    b.screw([0,0,w*.102],w*.118,front)
  })
  pointer.position.set(0,p.height,w*.64)
  drive(g,p,(part,_,take,t)=>{pointer.rotation.z=age(take,part,t)>=0?Math.PI:0})
}
