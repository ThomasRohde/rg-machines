import * as T from 'three/webgpu'
import type {Turning} from '../props/turning.ts'
import type {Surface} from './materials.ts'
import {layer} from './detail.ts'

/** Partition a single skin at a moving finish boundary. Copy the original
 * position, normal and UV at uncut corners. Both sides interpolate the same
 * edge in the same direction, so the join survives a close-up and a seek. */
export function splitFinish(group:T.Group,skin:Turning,one:Surface,two:Surface){
  const vertices=skin.vertices.length/3,indices=skin.indices
  const bounds=new T.Box3().setFromArray(skin.vertices)
  const half=(coat:Surface)=>{
    // At most two new edge crossings and two faces per input triangle.
    const max=vertices+indices.length*2/3
    const attribute=(size:number)=>new T.BufferAttribute(new Float32Array(max*size),size).setUsage(T.DynamicDrawUsage)
    const geometry=new T.BufferGeometry()
    const position=attribute(3),normal=attribute(3),uv=attribute(2)
    const ids=new T.BufferAttribute(new Uint32Array(indices.length*2),1).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',position)
    geometry.setAttribute('normal',normal)
    geometry.setAttribute('uv',uv)
    geometry.setIndex(ids)
    const root=layer(group,b=>b.add(geometry,coat))
    geometry.boundingBox=bounds
    geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
    root.children[0].userData.remesh=true
    const point=new Int32Array(vertices)
    const cross=new Map<number,number>()
    let n=0,m=0
    function add(a:number,b=a,u=0){
      const blend=(v:number[],size:number,k:number)=>v[size*a+k]+u*(v[size*b+k]-v[size*a+k])
      const p=skin.vertices,h=skin.normals,t=skin.uv
      position.setXYZ(n,blend(p,3,0),blend(p,3,1),blend(p,3,2))
      const x=blend(h,3,0),y=blend(h,3,1),z=blend(h,3,2),s=1/Math.hypot(x,y,z)
      normal.setXYZ(n,x*s,y*s,z*s)
      uv.setXY(n,blend(t,2,0),blend(t,2,1))
      return n++
    }
    function at(i:number){return point[i]>=0?point[i]:point[i]=add(i)}
    function cut(a:number,b:number,u:number){
      if(u===0)return at(a)
      if(u===1)return at(b)
      if(a>b){[a,b]=[b,a];u=1-u}
      const id=a*vertices+b
      let i=cross.get(id)
      if(i===undefined)cross.set(id,i=add(a,b,u))
      return i
    }
    function face(a:number,b:number,c:number){
      if(a===b||b===c||a===c)return
      ids.array[m++]=a
      ids.array[m++]=b
      ids.array[m++]=c
    }
    return {
      start(){point.fill(-1);cross.clear();n=m=0},
      triangle(a:number,b:number,c:number){face(at(a),at(b),at(c))},
      single(a:number,b:number,c:number,u:number,v:number){
        if(u&&v)face(at(a),cut(a,b,u),cut(a,c,v))
      },
      pair(a:number,b:number,c:number,u:number,v:number){
        if(u===1&&v===1)return
        const x=cut(a,b,u),y=cut(a,c,v)
        face(x,at(b),at(c))
        face(x,at(c),y)
      },
      finish(){
        geometry.setDrawRange(0,m)
        root.visible=m>0
        if(m)position.needsUpdate=normal.needsUpdate=uv.needsUpdate=ids.needsUpdate=true
      },
    }
  }
  const low=half(one),high=half(two)
  return (value:Float32Array,level:number)=>{
    low.start()
    high.start()
    for(let i=0;i<indices.length;i+=3){
      let a=indices[i],b=indices[i+1],c=indices[i+2]
      const x=value[a]<=level,y=value[b]<=level,z=value[c]<=level
      if(x===y&&x===z){
        (x?low:high).triangle(a,b,c)
        continue
      }
      // Rotate so the single corner comes first. Preserve winding.
      if(x===y)[a,b,c]=[c,a,b]
      else if(x===z)[a,b,c]=[b,c,a]
      const u=(level-value[a])/(value[b]-value[a])
      const v=(level-value[a])/(value[c]-value[a])
      const first=value[a]<=level
      const single=first?low:high,pair=first?high:low
      single.single(a,b,c,u,v)
      pair.pair(a,b,c,u,v)
    }
    low.finish()
    high.finish()
  }
}
