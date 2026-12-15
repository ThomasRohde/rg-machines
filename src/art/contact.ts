import {
  BufferGeometry, DataTexture, DynamicDrawUsage, Float32BufferAttribute,
  LinearFilter, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3,
  type Object3D, type Scene,
} from 'three/webgpu'
import type { BodySpec, Shape } from '../model.ts'
import { workSurfaceHeight } from '../physics/surfaces.ts'

interface Plane {
  world: Matrix4
  inverse: Matrix4
  local: Matrix4
  halfX: number
  halfZ: number
  slope: boolean
}

interface Detail { feet: Shape[], planes: Plane[] }
const profiles = new WeakMap<Object3D,Detail>()
const bottom = new Set(['domino','base','stand','pillar','foot','support','weight','marble','roller','soundbox','floor','stock','eraser','root','facet','sole','socket','bottom','leg','seat','case','ovoid','tray','ice','crumb','rim','rail','tyre','celluloid','shoe','parcel','fold','knot','bentwood','knob','gourd','bark','foam'])

export function registerContacts(group: Object3D, body: BodySpec) {
  const feet = body.shapes.filter(s => bottom.has(s.tag ?? ''))
  const planes = body.shapes.filter(s => s.tag === 'support' || s.tag === 'bed' || s.tag==='pages' || s.tag==='cover' || s.tag==='bottom').map(s => {
    const local = new Matrix4().makeRotationFromQuaternion(new Quaternion(...(s.rot ?? [0,0,0,1])))
    local.setPosition(...s.pos)
    local.multiply(new Matrix4().makeTranslation(0,s.size[1]/2,0))
    return {
      local, world:new Matrix4(), inverse:new Matrix4(),
      halfX:s.size[0]/2, halfZ:s.size[2]/2, slope:s.tag === 'bed' || s.tag==='pages' || s.tag==='cover',
    }
  })
  if (feet.length || planes.length) profiles.set(group,{feet,planes})
}

/** Fixed rectangular plinths can carry the slack of a flexible link. */
export function plinth(group:Object3D){
  return profiles.get(group)?.feet.find(s=>s.tag==='foot'&&s.type==='box'&&!s.rot)
}

function penumbra() {
  const data = new Uint8Array(256*128*4)
  for (let j=0; j<128; j++) for (let i=0; i<256; i++) {
    const x = Math.abs((i%128+.5)/64-1), y = Math.abs((j+.5)/64-1)
    const d = i < 128 ? Math.pow(x**5+y**5,.2) : Math.sqrt(x*x+y*y)
    const f = Math.max(0,Math.min(1,(d-.36)/.64))
    data[(j*256+i)*4+3] = 255 * (1-f)**2 * (1+2*f)
  }
  const tex = new DataTexture(data,256,128)
  tex.minFilter = tex.magFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

const corners = [[-1,-1],[-1,1],[1,1],[1,-1]]
const maxContacts = 1024

/**
 * Soft local ambient occlusion under load-bearing surfaces, including objects
 * on elevated supports. A single projected batch updates with the displayed poses.
 * This only darkens the shadow's contact point. Actual shadows come from the sun.
 */
export function contactLayer(scene: Scene, room: boolean) {
  const tex = penumbra()
  const mat = new MeshBasicMaterial({
    map:tex, vertexColors:true, depthWrite:false, transparent:true, toneMapped:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
  })
  const g = new BufferGeometry()
  const pos = new Float32BufferAttribute(new Float32Array(maxContacts*12),3).setUsage(DynamicDrawUsage)
  const uv = new Float32BufferAttribute(new Float32Array(maxContacts*8),2).setUsage(DynamicDrawUsage)
  const color = new Float32BufferAttribute(new Float32Array(maxContacts*16),4).setUsage(DynamicDrawUsage)
  const indices: number[] = []
  for (let k=0; k<maxContacts*4; k+=4) indices.push(k,k+1,k+2,k,k+2,k+3)
  g.setIndex(indices)
  g.setAttribute('position',pos)
  g.setAttribute('uv',uv)
  g.setAttribute('color',color)
  const mesh = new Mesh(g,mat)
  mesh.frustumCulled = false
  mesh.name = 'Contact shading'
  mesh.raycast = () => {}
  mesh.renderOrder = -10
  scene.add(mesh)

  const center = new Vector3(), q = new Vector3(), contact = new Vector3()
  const previous = scene.onBeforeRender
  const offsets = new Vector3()
  const x = new Vector3(), z = new Vector3()
  const receivers: Plane[] = []
  const casters: Object3D[] = []
  const collect = (obj: Object3D) => {
    const profile = profiles.get(obj)
    if (!profile) return
    casters.push(obj)
    for (const plane of profile.planes) {
      plane.world.multiplyMatrices(obj.matrixWorld,plane.local)
      plane.inverse.copy(plane.world).invert()
      receivers.push(plane)
    }
  }
  scene.onBeforeRender = function (...args) {
    previous.apply(this,args)
    casters.length = receivers.length = 0
    scene.traverseVisible(collect)
    let k = 0
    for (const obj of casters) for (const s of profiles.get(obj)!.feet) {
      if (k >= maxContacts*4) break
      const matrix = obj.matrixWorld
      const e = matrix.elements
      const [l,h,d] = s.size, ball = s.type==='sphere'
      const roller=s.tag==='roller'
      const dy = roller ? (Math.hypot(e[1],e[5])*l+Math.abs(e[9])*h)/2 : ball ? l/2 : (Math.abs(e[1])*l+Math.abs(e[5])*h+Math.abs(e[9])*d)/2
      center.set(...s.pos).applyMatrix4(matrix)
      const floor = workSurfaceHeight(room ? 'room' : 'table',center.x,center.z)
      let gap = floor===undefined ? Infinity : center.y - dy - floor
      contact.set(center.x,(floor ?? 0)+.00002,center.z)
      x.set(e[10],0,-e[8]).normalize()
      z.set(e[8],0,e[10]).normalize()
      let slope = false
      for (const plane of receivers) {
        if (plane.slope && !ball && !roller) continue
        // A shelf on narrow legs does not project the entire shelf onto one leg.
        if (!plane.slope && s.size[0]*s.size[2] > 4.1*plane.halfX*plane.halfZ) continue
        q.copy(center).applyMatrix4(plane.inverse)
        const height = q.y - dy
        if (height < -.004 || height > gap || Math.abs(q.x)>plane.halfX || Math.abs(q.z)>plane.halfZ) continue
        gap = height
        contact.set(q.x,plane.slope ? .00024 : .00002,q.z).applyMatrix4(plane.world)
        slope = plane.slope
        if (slope) {
          x.setFromMatrixColumn(plane.world,0)
          z.setFromMatrixColumn(plane.world,2)
        }
      }
      const fade = Math.max(0, 1-Math.max(0,gap)/(Math.min(l,d)*.58))
      if (fade <= 0) continue
      const tile = s.tag === 'domino'
      const width = tile ? l*Math.abs(e[5]) + h*Math.abs(e[1]) : l
      const spread = slope ? .68 : ball ? .79 : tile ? 1.15 : .84
      x.multiplyScalar(width*spread*(roller?.62:1))
      z.multiplyScalar((roller?h:d)*(tile?.85:spread))
      const alpha = (ball?.72:.49)*fade
      for (const [u,v] of corners) {
        offsets.copy(contact).addScaledVector(x,u).addScaledVector(z,v)
        pos.setXYZ(k,offsets.x,offsets.y,offsets.z)
        color.setXYZW(k,1,1,1,alpha)
        uv.setXY(k,(s.type==='box' ? 0 : .5)+.25+.245*u,.5-.49*v)
        k++
      }
    }
    g.setDrawRange(0,k/4*6)
    pos.needsUpdate = uv.needsUpdate = color.needsUpdate = true
  }
  return () => {
    scene.onBeforeRender = previous
    mesh.removeFromParent()
    g.dispose()
    mat.dispose()
    tex.dispose()
  }
}
