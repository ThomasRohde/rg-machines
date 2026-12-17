import {
  BoxGeometry, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, Quaternion,
  SphereGeometry, Vector2, Vector3, type BufferGeometry, type Material,
} from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Q4, V3 } from '../model.ts'
import { retainPalette, surface, type Surface } from './materials.ts'

type Coat = Material | Surface
export const front: Q4 = [Math.SQRT1_2, 0, 0, Math.SQRT1_2] // rotate Y onto +Z
export const right: Q4 = [0, 0, -Math.SQRT1_2, Math.SQRT1_2] // rotate Y onto +X
const one = new Vector3(1,1,1)
const releases = new WeakMap<Group, () => void>()

export function disposeGroup(group: Group) {
  releases.get(group)?.()
  releases.delete(group)
}

/** Reorient stock texture coordinates along the longest side of cut lumber. */
export function finishBox(g: BufferGeometry, [w,h,d]: V3, shift: number) {
  const uv = g.getAttribute('uv')
  const vertical = h >= Math.max(w,d), depth = d > Math.max(w,h)
  const faces = [
    [d,h,vertical], [d,h,vertical], [w,d,depth], [w,d,depth], [w,h,vertical], [w,h,vertical],
  ]
  for (let k=0; k<uv.count; k++) {
    const [du,dv,swap] = faces[Math.floor(k * 6 / uv.count)]
    const u = uv.getX(k) * Number(du), v = uv.getY(k) * Number(dv)
    uv.setXY(k, shift + (swap ? v : u) / .64, shift * 3.8 + (swap ? u : v) / .16)
  }
  return g
}

/**
 * Each batch becomes one draw per finish in a rigid body's local frame.
 * Press-fit details, fasteners and planks share the body's transform.
 */
export class Build {
  private batches = new Map<Material, BufferGeometry[]>()
  private matrix = new Matrix4()

  at(pos: V3, rot: Q4 | undefined, fn: () => void) {
    const parent = this.matrix
    this.matrix = new Matrix4().compose(
      new Vector3(...pos), rot ? new Quaternion(...rot) : new Quaternion(), one,
    ).premultiply(parent)
    fn()
    this.matrix = parent
  }

  add(geometry: BufferGeometry, coat: Coat) {
    const material = typeof coat === 'string' ? surface(coat) : coat
    const list = this.batches.get(material) ?? []
    list.push(geometry.applyMatrix4(this.matrix))
    this.batches.set(material, list)
  }

  box(size: V3, pos: V3, coat: Coat, radius = .001, segments = 2) {
    const g = radius > 0 ? new RoundedBoxGeometry(...size, segments, radius) : new BoxGeometry(...size)
    if (typeof coat === 'string' && ['maple','walnut','oak','ebony','parquet','bureau','birch','red'].includes(coat)) {
      finishBox(g, size, pos[0] * 8.29 + pos[1] * 2.45 + pos[2] * 4.12)
    }
    this.add(g.translate(...pos), coat)
  }

  cylinder(radius: number, height: number, pos: V3, coat: Coat, steps = 28) {
    this.add(new CylinderGeometry(radius, radius, height, steps).translate(...pos), coat)
  }

  turn(profile: [number,number][], coat: Coat, steps = 48) {
    const outline = profile.map(([x,y]) => new Vector2(x,y))
    const turned=new LatheGeometry(outline,steps)
    // Each angular sample on the axis lands in the same spot. Repeated
    // profile knots also split the normals at hard corners. Keep the
    // separate normals and UVs, but omit triangles joining two copies
    // of one point. They corrupt the adjacent split normals in Cycles.
    const index=turned.getIndex()!,p=turned.getAttribute('position')
    const same=(a:number,b:number)=>
      p.getX(a)===p.getX(b)&&p.getY(a)===p.getY(b)&&p.getZ(a)===p.getZ(b)
    const faces:number[]=[]
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
      if(!same(a,b)&&!same(a,c)&&!same(b,c))faces.push(a,b,c)
    }
    if(faces.length!==index.count)turned.setIndex(faces)
    this.add(turned,coat)
  }

  ball(radius: number, pos: V3, coat: Coat, steps = 40) {
    this.add(new SphereGeometry(radius, steps, steps / 2).translate(...pos), coat)
  }

  /** Low round slotted screw and inset washer. The local head faces +Y. */
  screw(pos: V3, r: number, rot?: Q4, shiny: Surface = 'brass') {
    this.at(pos, rot, () => {
      this.cylinder(r, r*.15, [0,r*.045,0], 'bronze', 16)
      this.turn([[r*.9,r*.11],[r*.89,r*.19],[r*.8,r*.32],[r*.61,r*.386],[0,r*.4]],shiny,20)
      const slot = new BoxGeometry(r*1.34,r*.049,r*.154)
      this.add(slot.rotateY(.54).translate(0,r*.39,0),'soot')
    })
  }

  finish(name: string, cast = true, receive = true) {
    const group = new Group()
    group.name = name
    const owned: BufferGeometry[] = []
    for (const [material, items] of this.batches) {
      const geometry = items.length === 1 ? items[0] :
        mergeGeometries(items.map(g => g.index ? g.toNonIndexed() : g))
      const mesh = new Mesh(geometry,material)
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      mesh.name = name + '/' + material.name
      group.add(mesh)
      owned.push(geometry)
    }
    this.batches.clear()
    const release = retainPalette()
    releases.set(group, () => {
      for (const g of owned) g.dispose()
      release()
    })
    return group
  }
}
