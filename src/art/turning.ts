import { BufferGeometry,Float32BufferAttribute } from 'three/webgpu'
import type { Turning } from '../props/turning.ts'
import type { Build } from './craft.ts'

/** Smooth the entire skin before splitting finishes. Adjacent patches
 * agree exactly on shading and positions, even at a glaze boundary. */
export function finishTurning(b:Build,s:Turning){
  const skin=new BufferGeometry()
  const pos=new Float32BufferAttribute(s.vertices,3)
  skin.setAttribute('position',pos)
  skin.setIndex(s.indices)
  skin.computeVertexNormals()
  const normal=skin.getAttribute('normal')
  for(let i=0;i<normal.count;i++){
    const j=i*3
    if(s.normals[j]||s.normals[j+1]||s.normals[j+2])normal.setXYZ(i,s.normals[j],s.normals[j+1],s.normals[j+2])
  }
  for(const [coat,indices] of s.finishes){
    const patches=new BufferGeometry()
    const vertices:number[]=[],normals:number[]=[],uv:number[]=[],map=new Map<number,number>()
    patches.setIndex(indices.map(i=>{
      if(!map.has(i)){
        map.set(i,map.size)
        vertices.push(pos.getX(i),pos.getY(i),pos.getZ(i))
        normals.push(normal.getX(i),normal.getY(i),normal.getZ(i))
        uv.push(s.uv[2*i],s.uv[2*i+1])
      }
      return map.get(i)!
    }))
    patches.setAttribute('position',new Float32BufferAttribute(vertices,3))
    patches.setAttribute('normal',new Float32BufferAttribute(normals,3))
    patches.setAttribute('uv',new Float32BufferAttribute(uv,2))
    b.add(patches,coat)
  }
  skin.dispose()
}
