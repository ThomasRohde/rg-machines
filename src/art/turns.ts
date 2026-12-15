import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { skinFor } from '../props/skin.ts'
import type { Build } from './craft.ts'
import { stock } from './detail.ts'
import { flap,indicators,junction,slalom,staircase } from './junction.ts'

export function drawTurns(b:Build,p:Part,body:BodySpec) {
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
    case 'stairs':return staircase(b,p,body)
    case 'switchtrack':return junction(b,p,body)
    case 'flap':return flap(b,p,body)
    case 'pegboard':return slalom(b,p,body)
  }
}
export function playTurns(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion==='fixed'&&p.kind==='switchtrack')indicators(g,p)
}
