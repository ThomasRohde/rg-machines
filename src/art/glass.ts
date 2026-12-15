import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three/webgpu'
import type { Build } from './craft.ts'
import type { V3 } from '../model.ts'
import { marbleGlass } from './materials.ts'

// One closed ribbon. The coloured bands meet along shared boundaries, so
// neither refraction nor a view along the cut edge hits overlapping sheets.
export function marble(b:Build,pos:V3,r:number) {
  b.ball(r,pos,marbleGlass(),144)
  const lines=[-.324,-.297,-.244,-.221,-.165,-.09,0,.09,.16,.201,.248,.291,.323]
  const colours=['cobalt','aqua','milk'] as const
  const bands=[1,2,1,0,0,0,0,0,1,1,2,1]
  const steps=96,w=lines.length
  const points:Vector3[]=[],normals:Vector3[]=[]
  for(let i=0;i<=steps;i++){
    const t=(2*i/steps-1)*.953,twist=t*2.39+.44,c=Math.cos(twist),s=Math.sin(twist)
    for(const u of lines){
      const v=u*Math.sqrt(1-t*t)*(1+.065*Math.sin(8*t))
      const y=.095*Math.sin(t*4.8)-.25*v*v+.036*Math.sin(t*5+u*5)
      points.push(new Vector3(t,c*v-s*y,s*v+c*y).multiplyScalar(r))
    }
  }
  const count=points.length
  const faces=colours.map(()=>[] as number[])
  const quad=(band:number,a:number,b:number,c:number,d:number)=>faces[band].push(a,b,c,a,c,d)
  // Give the narrow cut edges their own normals instead of interpolating
  // between opposite normals from the front and back faces.
  const sides:number[][]=[]
  for(let j=0;j<count;j++){
    const i=Math.floor(j/w),k=j%w
    const du=points[j+Number(k<w-1)].clone().sub(points[j-Number(k>0)])
    const dv=points[j+(i<steps?w:0)].clone().sub(points[j-(i?w:0)])
    const n=du.cross(dv).normalize()
    normals.push(n)
    const back=j+count
    points.push(points[j].clone().addScaledVector(n,-r*.014))
    if(i>0 && k>0){
      quad(bands[k-1],j-w-1,j-w,j,j-1)
      quad(bands[k-1],back-1,back,back-w,back-w-1)
    }
    if(i && k===0)sides.push([j-w,j,back,back-w])
    if(i && k===w-1)sides.push([j,j-w,back-w,back])
    if(k && i===0)sides.push([j,j-1,back-1,back])
    if(k && i===steps)sides.push([j-1,j,back,back-1])
  }
  normals.push(...normals.map(n=>n.clone().negate()))
  for(const [a,b,c,d] of sides){
    const j=points.length
    const n=points[b].clone().sub(points[a]).cross(points[d].clone().sub(points[a])).normalize()
    normals.push(n,n,n,n)
    points.push(points[a],points[b],points[c],points[d])
    quad(1,j,j+1,j+2,j+3)
  }
  for(const [band,list] of faces.entries()){
    const geometry=new BufferGeometry()
    const ids=new Map<number,number>()
    const v:number[]=[],n:number[]=[],ix:number[]=[]
    for(const j of list){
      if(!ids.has(j)){
        ids.set(j,ids.size)
        v.push(...points[j].toArray())
        n.push(...normals[j].toArray())
      }
      ix.push(ids.get(j)!)
    }
    geometry.setAttribute('position',new Float32BufferAttribute(v,3))
    geometry.setAttribute('normal',new Float32BufferAttribute(n,3))
    geometry.setIndex(ix)
    b.add(geometry.translate(...pos),colours[band])
  }
}
