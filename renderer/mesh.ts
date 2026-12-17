import { Color, DataTexture, InstancedMesh, Matrix3, Matrix4, Mesh, MeshPhysicalNodeMaterial, MeshStandardMaterial, type Object3D, PointLight, SpotLight, Vector3 } from 'three/webgpu'
import type { Take } from '../src/model.ts'
import { Sculpture } from '../src/viewport/sculpture.ts'

// The workshop uses partial opacity or a screen-space approximation.
// The offline workers refract at both faces of each closed volume.
// These are the through-colours of the whole volume, in sRGB.
const liquid = new Map([
  ['water',0x91ddf2],['cascade',0xc7effe],['shallows',0x9eddeb],['current',0x89d7eb],
])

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
  instances?:number
  /** Light slot and gain. Reflector units are 1/1024 of filament units. */
  emitter?:[number,number]
  porous?:boolean
  /** Live vertex and triangle counts for each exposure, including dry frames. */
  topology?:[number,number][]
}
export type Sink=(stream:'mesh'|'flex'|'lights'|'grain',data:Float32Array|Uint32Array)=>void

function visible(mesh:Object3D){
  let active=mesh.visible
  mesh.traverseAncestors(parent=>{if(!parent.visible)active=false})
  return active
}

/** Scene light positions and targets are evaluated together with the
 * moving geometry. Zero intensity is an unlit but still mounted lamp. */
function lightFrame(lights:(PointLight|SpotLight)[]){
  const data=new Float32Array(12*lights.length)
  const pos=new Vector3(),dir=new Vector3()
  for(const [i,lamp] of lights.entries()){
    if(lamp.decay!==2)throw Error('Unsupported workshop light falloff')
    const {r,g,b}=lamp.color,power=visible(lamp)?lamp.intensity:0
    pos.setFromMatrixPosition(lamp.matrixWorld)
    const offset=i*12
    data.set([pos.x,pos.y,pos.z,lamp.distance,power*r,power*g,power*b],offset)
    if(lamp instanceof SpotLight){
      dir.setFromMatrixPosition(lamp.target.matrixWorld).sub(pos).normalize()
      data.set([lamp.angle,dir.x,dir.y,dir.z,lamp.penumbra],offset+7)
    }
  }
  if(!data.every(Number.isFinite))throw Error('Nonfinite workshop light')
  return data
}

/** Keep one prototype per fixed tint and stream only world-space
 * affine transforms. Untinted instances keep their original finish.
 * Collapse hidden particles so a seek cannot retain an earlier burst. */
function batches(mesh:Mesh,m:MeshStandardMaterial|MeshPhysicalNodeMaterial){
  const copies=mesh instanceof InstancedMesh?mesh:undefined
  const colours=new Map<number,number[]>(),tint=new Color()
  for(let i=0;i<(copies?.instanceMatrix.count??1);i++){
    tint.copy(m.color)
    if(copies?.instanceColor){copies.getColorAt(i,tint);tint.multiply(m.color)}
    const rgb=tint.getHex()
    if(!colours.has(rgb))colours.set(rgb,[])
    colours.get(rgb)!.push(i)
  }
  const matrix=new Matrix4()
  return Array.from(colours,([color,ids])=>({
    color,instances:ids.length,
    sample:()=>{
      const data=new Float32Array(ids.length*12)
      if(!visible(mesh))return data
      for(const [index,id] of ids.entries()){
        if(copies){
          if(id>=copies.count)continue
          copies.getMatrixAt(id,matrix)
          matrix.premultiply(copies.matrixWorld)
        }else matrix.copy(mesh.matrixWorld)
        const e=matrix.elements
        // Zero scale is how the workshop hides individual particles.
        if(e[0]===0&&e[1]===0&&e[2]===0)continue
        for(let j=0;j<12;j++)data[index*12+j]=e[j+Math.floor(j/3)]
      }
      if(!data.every(Number.isFinite))throw Error('Nonfinite workshop transform')
      return data
    },
  }))
}

const identity=new Matrix4()
/** A fitted detail may be assembled after the attachment positions
 * are known. Bake its local matrices once, excluding the moving root. */
function relative(mesh:Mesh,root:Object3D){
  if(mesh.parent===root&&mesh.matrix.equals(identity))return
  const matrix=mesh.matrix.clone()
  let parent=mesh.parent
  while(parent!==root){
    if(!parent)throw Error('Missing workshop parent')
    matrix.premultiply(parent.matrix)
    parent=parent.parent
  }
  return matrix
}

function vertices(mesh:Mesh,frame?:Matrix4,prototype=false,limit?:number,tail=0) {
  const geo=mesh.geometry
  const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),uv=geo.getAttribute('uv')
  if(!p)throw Error('Missing workshop vertices for '+mesh.name)
  const count=limit??p.count
  const data=new Float32Array(count*8+tail)
  // Hidden effects have topology before the first active sample supplies
  // normals. Keep the same vertex range throughout the shot.
  if(!prototype&&!visible(mesh))return data
  if(!n || n.count!==p.count) throw Error('Missing workshop normals for '+mesh.name)
  const point=new Vector3(),normal=new Vector3()
  const transform=frame&&new Matrix3().getNormalMatrix(frame)
  for(let i=0;i<count;i++){
    point.fromBufferAttribute(p,i)
    normal.fromBufferAttribute(n,i)
    if(frame&&transform){
      point.applyMatrix4(frame)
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

/** Surface nets can split and rejoin at every exposure. Stream only the
 * referenced vertices and indices, leaving the staging mesh empty for
 * this section. Reserve a stable range even if a seek omits the busiest frame. */
function remesh(mesh:Mesh,section:Section){
  const {drawRange,index}=mesh.geometry
  const n=visible(mesh)?drawRange.count:0
  if(!index||drawRange.start!==0||!Number.isInteger(n)||n<0||n%3||n>index.count)
    throw Error('Invalid live surface range')
  const ids=index.array.subarray(0,n)
  let count=0
  for(const id of ids)count=Math.max(count,id+1)
  if(count>mesh.geometry.getAttribute('position').count||count>n)
    throw Error('Invalid live surface indices')
  const data=vertices(mesh,mesh.matrixWorld,false,count,n)
  new Uint32Array(data.buffer,count*32).set(ids)
  section.topology!.push([count,n/3])
  if(n>section.vertices)throw Error('Live surface exceeded its corner budget')
  return data
}

// The CLI can shorten a job before sampling a single animated vertex.
// Unscheduled callers retain the exact requested frames and hard limit.
export type FitExposures=(capacity:number)=>number[]
const animationBudget=4*1024**3

export function workshopMeshes(take:Take, include:Set<string>, times:number[], write:Sink, fit?:FitExposures) {
  const sculpture=new Sculpture()
  const sections=new Map<string,Section[]>()
  const lights:(PointLight|SpotLight)[]=[]
  const slots=new Map<string,number>()
  const moving:Array<()=>Float32Array>=[]
  let total=0,bytes=0,dynamic=0,variable=0,maxVariable=0
  const budget=()=>{
    if(total>6_000_000||bytes>512*1024**2)throw Error('Workshop meshes exceed the render memory budget.')
  }
  const checkAnimation=()=>{
    if(dynamic*times.length+variable>animationBudget)throw Error('Animated mesh cache exceeds 4 GiB. Render shorter frame ranges.')
  }
  let grain=false
  try {
    sculpture.update(take.machine.parts,[])
    sculpture.sample(take,times[0]??0)
    sculpture.root.updateMatrixWorld(true)
    const roots=sculpture.root.children.filter(root=>include.has(root.userData.part))
    for(const root of roots)root.traverse(node=>{
      if(node instanceof PointLight||node instanceof SpotLight){
        slots.set(node.uuid,lights.length)
        lights.push(node)
      }
    })
    for(const root of roots){
      const list:Section[]=[]
      sections.set(root.userData.key,list)
      root.traverse(node=>{
        if(!(node instanceof Mesh))return
        if(!(node.material instanceof MeshStandardMaterial ||
          node.material instanceof MeshPhysicalNodeMaterial && (node.material.name==='Marble glass'||node.material.name==='cascade'||node.material.name==='tubeGlass')))
          throw Error('Unsupported workshop layer on '+root.name)
        const m=node.material
        const instances=node instanceof InstancedMesh||node.userData.affine===true
        const flex=instances||!node.userData.rigid
        const finish=m.name==='Marble glass'?'glass':m.name==='tubeGlass'?'clear':m.name
        let emitter:Section['emitter']
        if(finish==='filament'||finish==='reflector'){
          const {key,gain}=node.userData.emitter??{}
          const light=slots.get(key)
          if(light===undefined||light>=512||flex||!Number.isInteger(gain)||gain<1||gain>32767)
            throw Error('Invalid filament source on '+root.name)
          emitter=[light,gain]
        }
        const porous=!instances&&m.map?.name==='Workshop grain'
        if(porous&&!grain){
          // All porous coatings use the same seeded tile. Take the actual
          // texture bytes from the palette, retaining the workshop UV origin.
          if(!(m.map instanceof DataTexture))throw Error('Missing workshop grain')
          const {width,height,data}=m.map.image
          if(width!==256||height!==256||!(data instanceof Uint8Array)||data.length!==256*256*4)
            throw Error('Invalid workshop grain')
          write('grain',new Uint32Array(data.buffer,data.byteOffset,256*256))
          grain=true
        }
        if(node.userData.remesh){
          const color=liquid.get(m.name)
          if(instances||!flex||(!color&&!porous))throw Error('Unsupported changing surface on '+root.name)
          // A partial range must build the same acceleration structure as
          // the full movie. An observed maximum depends on the selected
          // frames and changes primitive IDs and the order of tied hits.
          const triangles=Math.floor((node.geometry.index?.count??0)/3)
          if(!triangles)throw Error('Missing changing surface capacity')
          const layer:Section={finish:porous?m.name:'liquid',color:color??m.color.getHex(),
            roughness:porous?m.roughness:.026,metalness:0,...porous?{porous}: {},
            flex:true,topology:[],vertices:3*triangles,triangles}
          list.push(layer)
          total+=triangles
          bytes+=108*triangles
          // At most three independent vertices and three indices per face.
          maxVariable+=108*triangles
          moving.push(()=>{
            const data=remesh(node,layer)
            variable+=data.byteLength
            checkAnimation()
            return data
          })
          return
        }
        const frame=instances?undefined:flex?node.matrixWorld:relative(node,root)
        const data=vertices(node,frame,instances)
        const count=data.length/8
        const indices=node.geometry.index?new Uint32Array(node.geometry.index.array):
          Uint32Array.from({length:count},(_,i)=>i)
        if(indices.length%3 || !indices.length || indices.some(i=>i>=count))
          throw Error('Invalid triangle indices on '+root.name)
        const triangles=indices.length/3
        const through=liquid.get(finish)
        const layers=instances?batches(node,m):[{color:m.color.getHex(),instances:0,sample:()=>vertices(node,node.matrixWorld)}]
        for(const layer of layers){
          const copies=layer.instances||1
          total+=triangles*copies
          bytes+=(data.byteLength+indices.byteLength)*copies
          budget()
          list.push({finish:through?'liquid':node instanceof InstancedMesh&&node.instanceColor?'particle':finish,
            color:through??(emitter?0x584431:layer.color),roughness:through ? .026 : m.roughness,
            ...emitter?{emitter}:{},metalness:emitter?1:m.metalness,vertices:count,triangles,flex,...porous?{porous}: {},...instances?{instances:copies}:{}})
          write('mesh',data)
          write('mesh',indices)
          if(flex){
            moving.push(layer.sample)
            dynamic+=instances?48*copies:data.byteLength
          }
        }
      })
    }
    dynamic+=48*lights.length
    budget()
    if(fit&&times.length*(dynamic+maxVariable)>animationBudget){
      const capacity=Math.floor(animationBudget/(dynamic+maxVariable))
      times=fit(capacity)
      if(!times.length||times.length>capacity)throw Error('Invalid exposure selection.')
    }
    checkAnimation()
    if(moving.length||lights.length)for(const time of times){
      sculpture.sample(take,time)
      sculpture.root.updateMatrixWorld(true)
      for(const sample of moving)write('flex',sample())
      if(lights.length)write('lights',lightFrame(lights))
    }
    return Object.assign(sections,{lights:lights.length})
  } finally { sculpture.dispose() }
}
