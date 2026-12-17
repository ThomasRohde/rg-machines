import * as T from 'three/webgpu'
import type { BodySpec, Part, Q4, Shape, Take, V3 } from '../model.ts'
import { Build, disposeGroup } from './craft.ts'
import { surface, type Surface } from './materials.ts'

type Loop=(p:Part,groups:Map<string,T.Group>,take:Take|undefined,t:number)=>void
const loops=new WeakMap<T.Group,Loop>()
const owned=new WeakMap<T.Group,(()=>void)[]>()

export function own(group:T.Group,drop:()=>void) {
  if(!owned.has(group)) owned.set(group,[])
  owned.get(group)!.push(drop)
}
export function layer(group:T.Group,paint:(b:Build)=>void,fx=false) {
  const b=new Build()
  paint(b)
  const g=b.finish('detail',!fx,!fx)
  if(fx) for(const mesh of g.children) {mesh.userData.effect=true;mesh.raycast=()=>{}}
  group.add(g)
  own(group,()=>disposeGroup(g))
  return g
}
/** Constant stock with a separate moving frame (a wheel on a trolley,
 * for example). Stream its transform once per finish and exposure.
 * Deforming, retessellated or changing-colour geometry uses layer(). */
export function movingLayer(group:T.Group,paint:(b:Build)=>void) {
  const part=layer(group,paint)
  for(const mesh of part.children)mesh.userData.affine=true
  return part
}
/** The same practical light drives a visible filament and illuminates
 * its surroundings. Keep one physical wire in place at every power level. */
export function filament(group:T.Group,geometry:T.BufferGeometry,light:T.PointLight|T.SpotLight,gain:number,finish:'filament'|'reflector'='filament'){
  const material=new T.MeshStandardMaterial({name:finish,color:0x584431,roughness:.38,metalness:1})
  const wire=new T.Mesh(geometry,material)
  wire.userData.rigid=true
  // Spotlight range compensation can make the beam many times
  // brighter than the glass. Store reflector gains in 1/1024 units,
  // and use the exact same quantized value for live playback.
  const scale=finish==='reflector'?1024:1
  const units=finish==='reflector'?Math.round(gain*scale):gain
  wire.userData.emitter={key:light.uuid,gain:units}
  group.add(wire)
  own(group,()=>{geometry.dispose();material.dispose()})
  return ()=>{
    material.emissive.copy(light.color)
    material.emissiveIntensity=light.visible?light.intensity*units/scale:0
    // The light sits inside the wire. Avoid lighting its own surface twice.
    material.color.setHex(material.emissiveIntensity?0:0x584431)
    material.metalness=material.emissiveIntensity?0:1
  }
}

export function particles(g:T.Group,geometry:T.BufferGeometry,count:number,colours:Surface[]) {
  const mesh=new T.InstancedMesh(geometry,surface('ivory'),count)
  for(let i=0;i<count;i++) mesh.setColorAt(i,(surface(colours[i%colours.length]) as T.MeshStandardMaterial).color)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.userData.effect=true
  mesh.raycast=()=>{}
  g.add(mesh)
  own(g,()=>{geometry.dispose();mesh.dispose()})
  return mesh
}
export function releaseDetails(group:T.Group) {
  for(const drop of owned.get(group)??[]) drop()
  owned.delete(group)
  loops.delete(group)
}
export function animate(group:T.Group,p:Part,groups:Map<string,T.Group>,take?:Take,t=0) {
  loops.get(group)?.(p,groups,take,t)
}
export const animated=(g:T.Group)=>loops.has(g)
export function drive(group:T.Group,p:Part,render:Loop) {
  loops.set(group,render)
  // The standalone studio also has to see the released pose.
  render(p,new Map(),undefined,0)
}
export const age=(take:Take|undefined,p:Part,t:number)=>{
  const signal=take?.hits.find(h=>h.type==='signal' && h.a===p.id)
  return signal?t-signal.t:-Infinity
}
/** One cut panel with a consistent warp and weft, even around a curved edge. */
export function panel(b:Build,m:Surface,fn:(u:number,v:number)=>V3,n=12,rows=6){
  const vertices:number[]=[],indices:number[]=[],uv:number[]=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/rows
    vertices.push(...fn(u,v))
    uv.push(u,v)
    if(i<n&&j<rows){
      const k=j*(n+1)+i
      indices.push(k,k+1,k+n+1,k+n+1,k+1,k+n+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  b.add(geo,m)
}

export function solid(b:Build,s:Shape,m:Surface,bevel=.12) {
  b.at(s.pos,s.rot,()=>{
    const [x,y]=s.size
    if(s.type==='box') b.box(s.size,[0,0,0],m,Math.min(...s.size)*bevel,1)
    else if(s.type==='cylinder') b.cylinder(x/2,y,[0,0,0],m,36)
    else b.ball(x/2,[0,0,0],m)
  })
}
export function stock(b:Build,p:Part,body:BodySpec,coats:Record<string,Surface|false>={}) {
  for(const s of body.shapes) {
    const shade=coats[s.tag??'']??p.material
    if(shade) solid(b,s,shade)
  }
}
export function ring(b:Build,pos:V3,r:number,t:number,m:Surface,rot?:Q4,n=48) {
  b.at(pos,rot,()=>b.add(new T.TorusGeometry(r,t,8,n),m))
}
export function tube(b:Build,path:V3[],radius:number,m:Surface,n=36) {
  const line=new T.CatmullRomCurve3(path.map(a=>new T.Vector3(...a)))
  b.add(new T.TubeGeometry(line,n,radius,7,false),m)
}

/** Reusable tube with a fixed topology. Both normals and picking follow the
 * instantaneous curve. No geometry allocations or GPU buffers per frame. */
export function strand(group:T.Group,m:Surface,steps=16,sides=7,closed=false) {
  const rows=closed?steps:steps+1
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(rows*sides*3),3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  const uv=new T.BufferAttribute(new Float32Array(rows*sides*2),2)
  for(let i=0;i<rows;i++)for(let j=0;j<sides;j++)uv.setXY(i*sides+j,j/sides,i/steps)
  geometry.setAttribute('uv',uv)
  const faces:number[]=[]
  for(let i=0;i<steps;i++) for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides
    const c=(a+sides)%(rows*sides),d=(b+sides)%(rows*sides)
    faces.push(a,b,c,b,d,c)
  }
  geometry.setIndex(faces)
  const mesh=new T.Mesh(geometry,surface(m))
  mesh.castShadow=true
  mesh.receiveShadow=true
  group.add(mesh)
  own(group,()=>geometry.dispose())
  const path=Array.from({length:rows},()=>new T.Vector3())
  const side=new T.Vector3(),up=new T.Vector3(),tangent=new T.Vector3()
  return (radius:number|((u:number)=>number),curve:(v:T.Vector3,u:number)=>void)=>{
    path.forEach((v,i)=>curve(v,i/steps))
    for(let i=0;i<rows;i++){
      const v=path[i]
      const prev=closed?(i+steps-1)%steps:Math.max(0,i-1)
      const next=closed?(i+1)%steps:Math.min(i+1,steps)
      tangent.subVectors(path[next],path[prev]).normalize()
      if(!i) up.set(0,Math.abs(tangent.y)>.9?0:1,Math.abs(tangent.y)>.9?1:0)
      side.crossVectors(up,tangent).normalize()
      up.crossVectors(tangent,side).normalize()
      const r=typeof radius==='number'?radius:radius(i/steps)
      for(let j=0;j<sides;j++){
        const a=2*Math.PI*j/sides,x=r*Math.cos(a),y=r*Math.sin(a)
        position.setXYZ(i*sides+j,v.x+side.x*x+up.x*y,v.y+side.y*x+up.y*y,v.z+side.z*x+up.z*y)
      }
    }
    position.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }
}
