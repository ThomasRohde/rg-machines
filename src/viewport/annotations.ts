import * as T from 'three/webgpu'
import type { V3 } from '../model'

export interface Marks {
  segments:[V3,V3][]
  pins:V3[]
  color:number
  label:string
}

export function edges(box:T.Box3):[V3,V3][] {
  const corner=(n:number):V3=>[n&1?box.max.x:box.min.x,n&2?box.max.y:box.min.y,n&4?box.max.z:box.min.z]
  const pairs:[V3,V3][]=[]
  for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit))pairs.push([corner(i),corner(i|bit)])
  return pairs
}

/** Independent of the machine meshes, shadow maps and pointer picking. */
export class Annotations {
  readonly root=new T.Group()
  private current?:Marks
  private shafts?:T.InstancedMesh
  private ends?:T.InstancedMesh
  private clearers:(()=>void)[]=[]
  private width=0
  set(mark?:Marks) {
    if(this.current===mark)return
    this.dispose()
    this.current=mark
    if(!mark)return
    const make=(shape:T.BufferGeometry,count:number,color:number)=>{
      const ink=new T.MeshBasicMaterial({color,toneMapped:false,depthTest:false,depthWrite:false,transparent:true,opacity:.91})
      const mesh=new T.InstancedMesh(shape,ink,count)
      mesh.frustumCulled=false
      mesh.renderOrder=50
      this.root.add(mesh)
      this.clearers.push(()=>{mesh.dispose();shape.dispose();ink.dispose()})
      return mesh
    }
    if(mark.segments.length)this.shafts=make(new T.CylinderGeometry(1,1,1,8),mark.segments.length,mark.color)
    if(mark.pins.length){
      this.ends=make(new T.SphereGeometry(1,14,9),mark.pins.length,0xffdb77)
      this.ends.renderOrder=51
    }
  }
  scale(pixel:number){
    const mark=this.current
    if(!mark||Math.abs(this.width-pixel)<this.width*.05)return
    this.width=pixel
    const obj=new T.Object3D(),up=new T.Vector3(0,1,0),delta=new T.Vector3()
    const shafts=this.shafts,ends=this.ends
    if(shafts){
      mark.segments.forEach(([a,b],i)=>{
        obj.position.set(...a)
        delta.set(...b).sub(obj.position)
        const length=delta.length()
        obj.position.addScaledVector(delta,.5)
        obj.quaternion.setFromUnitVectors(up,delta.normalize())
        obj.scale.set(pixel*1.35,length,pixel*1.35)
        obj.updateMatrix()
        shafts.setMatrixAt(i,obj.matrix)
      })
      shafts.instanceMatrix.needsUpdate=true
    }
    if(ends){
      obj.scale.setScalar(pixel*5)
      mark.pins.forEach((v,i)=>{
        obj.position.set(...v)
        obj.updateMatrix()
        ends.setMatrixAt(i,obj.matrix)
      })
      ends.instanceMatrix.needsUpdate=true
    }
  }
  dispose(){
    this.root.clear()
    for(const clear of this.clearers)clear()
    this.clearers=[]
    this.current=this.shafts=this.ends=undefined
    this.width=0
  }
}
