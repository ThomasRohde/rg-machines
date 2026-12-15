import { InstancedMesh, Matrix3, Mesh, MeshPhysicalNodeMaterial, MeshStandardMaterial, Vector3 } from 'three/webgpu'
import type { Take } from '../src/model.ts'
import { Sculpture } from '../src/viewport/sculpture.ts'

/** Geometry is generated here, never supplied by a film. In body order, each
 * section stores interleaved local xyz, normal, uv (8 floats), then indices.
 * Deforming sections use world coordinates and repeat just the vertex block
 * in exposure order, so a partial render or seek can start at any frame. */
export interface Section {
  finish:string
  color:number
  roughness:number
  metalness:number
  vertices:number
  triangles:number
  flex:boolean
}
export type Sink=(stream:'mesh'|'flex',data:Float32Array|Uint32Array)=>void

function vertices(mesh:Mesh, flex:boolean) {
  const geo=mesh.geometry
  const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),uv=geo.getAttribute('uv')
  if(!p || !n || n.count!==p.count) throw Error('Missing workshop normals for '+mesh.name)
  const data=new Float32Array(p.count*8)
  const point=new Vector3(),normal=new Vector3()
  const transform=new Matrix3().getNormalMatrix(mesh.matrixWorld)
  let visible=true
  mesh.traverseAncestors(parent=>{if(!parent.visible)visible=false})
  if(!visible || !mesh.visible) return data
  for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i)
    normal.fromBufferAttribute(n,i)
    if(flex){
      point.applyMatrix4(mesh.matrixWorld)
      normal.applyNormalMatrix(transform)
    }
    point.toArray(data,i*8)
    normal.toArray(data,i*8+3)
    if(uv){
      data[i*8+6]=uv.getX(i)
      data[i*8+7]=uv.getY(i)
    }
  }
  if(!data.every(Number.isFinite))throw Error('Nonfinite workshop vertices for '+mesh.name)
  return data
}

export function workshopMeshes(take:Take, include:Set<string>, times:number[], write:Sink) {
  const sculpture=new Sculpture()
  const sections=new Map<string,Section[]>()
  const moving:Mesh[]=[]
  let total=0,bytes=0,dynamic=0
  try {
    sculpture.update(take.machine.parts,[])
    sculpture.sample(take,times[0]??0)
    sculpture.root.updateMatrixWorld(true)
    for(const root of sculpture.root.children){
      if(!include.has(root.userData.part)) continue
      const list:Section[]=[]
      sections.set(root.userData.key,list)
      root.traverse(node=>{
        if(!(node instanceof Mesh))return
        if(node instanceof InstancedMesh || !(node.material instanceof MeshStandardMaterial ||
          node.material instanceof MeshPhysicalNodeMaterial && node.material.name==='Marble glass'))
          throw Error('Unsupported workshop layer on '+root.name)
        const m=node.material
        const flex=!node.userData.rigid
        const data=vertices(node,flex)
        const count=data.length/8
        const indices=node.geometry.index?new Uint32Array(node.geometry.index.array):
          Uint32Array.from({length:count},(_,i)=>i)
        if(indices.length%3 || !indices.length || indices.some(i=>i>=count))
          throw Error('Invalid triangle indices on '+root.name)
        const triangles=indices.length/3
        total+=triangles
        bytes+=data.byteLength+indices.byteLength
        if(total>6_000_000 || bytes>512*1024**2)throw Error('Workshop meshes exceed the render memory budget.')
        list.push({finish:m.name==='Marble glass'?'glass':m.name,color:m.color.getHex(),roughness:m.roughness,metalness:m.metalness,vertices:count,triangles,flex})
        write('mesh',data)
        write('mesh',indices)
        if(flex){
          moving.push(node)
          dynamic+=data.byteLength
        }
      })
    }
    if(dynamic*times.length>4*1024**3)throw Error('Animated mesh cache exceeds 4 GiB. Render shorter frame ranges.')
    if(moving.length)for(const time of times){
      sculpture.sample(take,time)
      sculpture.root.updateMatrixWorld(true)
      for(const mesh of moving)write('flex',vertices(mesh,true))
    }
    return sections
  } finally { sculpture.dispose() }
}
