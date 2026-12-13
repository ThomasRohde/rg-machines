import * as T from 'three/webgpu'
import { normalLocal, positionLocal, uniform } from 'three/tsl'
import type { BodySpec, Kind, Part, Take } from '../model'
import { kinds } from '../model'
import { bodies, makePart } from '../physics/layout'
import { makeBody, disposeBody } from '../art/parts'
import { dressThumbnail } from '../art/studio'
import { framing } from './views'

interface Piece { part: Part; groups: T.Group[] }
function sameMesh(a: Part, b: Part) {
  return a.kind===b.kind && a.profile===b.profile && a.length===b.length && a.width===b.width && a.height===b.height &&
    a.pivot===b.pivot && a.count===b.count && a.material===b.material && a.bend===b.bend && a.spacing===b.spacing
}
function pose(group: T.Group, spec: BodySpec) {
  group.position.set(...spec.pos)
  group.quaternion.set(...spec.rot)
}

function createGroups(p: Part) {
  return bodies(p).map(body => {
    const group = makeBody(p,body)
    group.userData = {...group.userData, key:body.key, part:p.id}
    pose(group,body)
    return group
  })
}

/** Only rebuild objects whose local geometry or finish has changed. */
export class Sculpture {
  readonly root = new T.Group()
  private parts = new Map<string,Piece>()
  private moving: T.Group[] = []
  private playing?: Take
  private outlines: T.Mesh[] = []
  private thickness = uniform(0.001)
  private highlight = new T.MeshBasicNodeMaterial({side:T.BackSide, color:0x16814d, depthWrite:false,toneMapped:false})
  private active = ''
  private nextPos = new T.Vector3()
  private nextRot = new T.Quaternion()

  constructor() {
    this.highlight.positionNode = positionLocal.add(normalLocal.mul(this.thickness))
  }
  update(parts: Part[], selected: string[], isolated?: string[], invalid=false) {
    const wanted = new Set(parts.map(p=>p.id))
    let changed = false
    for (const [id,piece] of this.parts) if (!wanted.has(id)) { this.remove(id,piece); changed=true }
    for (const part of parts) {
      let piece = this.parts.get(part.id)
      if (!piece || !sameMesh(piece.part,part)) {
        if (piece) this.remove(part.id,piece)
        const groups = createGroups(part)
        this.root.add(...groups)
        piece = {part,groups}
        this.parts.set(part.id,piece)
        changed = true
      } else if (this.playing || piece.part !== part) {
        const layout = bodies(part)
        piece.groups.forEach((g,i) => pose(g,layout[i]))
        piece.part = part
      }
      for (const g of piece.groups) g.visible = !isolated || isolated.includes(part.id)
    }
    this.playing = undefined
    const ae = selected.join(',')
    if (changed || ae !== this.active) this.outline(selected)
    this.highlight.color.set(invalid ? 0xc13e1e : 0x008045)
  }
  private outline(selected: string[]) {
    for (const shell of this.outlines) shell.removeFromParent()
    this.outlines = []
    this.active = selected.join(',')
    for (const id of selected) {
      for (const g of this.parts.get(id)?.groups ?? []) {
        const geometry: T.Mesh[] = []
        g.traverse(o=>{ if (o instanceof T.Mesh && o.geometry.getAttribute('normal')) geometry.push(o) })
        for (const source of geometry) {
          const shell = new T.Mesh(source.geometry, this.highlight)
          shell.raycast = () => {}
          shell.renderOrder = 20
          shell.receiveShadow = false
          shell.castShadow = false
          source.add(shell)
          this.outlines.push(shell)
        }
      }
    }
  }
  scaleOutline(distance: number) {
    this.thickness.value = Math.max(0.00005,Math.min(distance * 2.4,0.007))
  }
  getPickables(skip: string[] = []) {
    return this.root.children.filter(g=>g.visible && !skip.includes(g.userData.part))
  }
  private remove(id: string, piece: Piece) {
    for (const g of piece.groups) {
      g.removeFromParent()
      disposeBody(g)
    }
    this.parts.delete(id)
  }
  sample(take: Take, t: number) {
    if (this.playing !== take) {
      const byKey = new Map<string,T.Group>()
      for (const piece of this.parts.values()) {
        for (const g of piece.groups) byKey.set(g.userData.key,g)
      }
      this.moving = take.keys.map(k => byKey.get(k)!)
      this.playing = take
    }
    const {samples, fps} = take
    const stride = 7*this.moving.length
    const max = Math.round(take.duration*fps)
    const frame = Math.min(max,Math.max(0,t*fps))
    const i = Math.floor(frame)
    const u = frame - i
    let a = stride * i
    let b = stride * Math.min(max,i+1)
    for (const group of this.moving) {
      group.position.fromArray(samples,a).lerp(this.nextPos.fromArray(samples,b),u)
      group.quaternion.fromArray(samples,a+3).slerp(this.nextRot.fromArray(samples,b+3),u)
      a+=7; b+=7
    }
  }
  dispose() {
    this.outline([])
    for (const [id,p] of this.parts) this.remove(id,p)
    this.highlight.dispose()
  }
}

export function snapshot(renderer: T.WebGPURenderer, width: number, height: number, alpha=false) {
  const image = document.createElement('canvas')
  image.width = width
  image.height = height
  const ctx = image.getContext('2d',{alpha})!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(renderer.domElement,0,0,width,height)
  return image.toDataURL('image/webp',0.94)
}

export function shelfImages(renderer: T.WebGPURenderer) {
  const studio = new T.Scene()
  const camera = new T.PerspectiveCamera(26,1.8,0.0001,30)
  const remove = dressThumbnail(studio,renderer)
  const result: Partial<Record<Kind,string>> = {}
  renderer.setPixelRatio(1)
  renderer.setSize(504,280,false)
  renderer.setClearColor(0x000000,0)
  for (const kind of kinds) {
    const p = makePart(kind,'sample')
    if (kind==='domino') p.count=1
    if (kind==='ramp') { p.length=0.22; p.bend=0.01; p.height=0.07 }
    if (kind==='lever') p.angle=0.12
    if (kind==='weight') p.length=0.04
    if (kind==='pendulum') p.angle=0.28
    const groups = createGroups(p)
    const subject = new T.Group()
    subject.add(...groups)
    studio.add(subject)
    const box = new T.Box3().setFromObject(subject,true)
    const dir: [number,number,number] = kind==='domino' ? [-1,0.25,0.39] : kind==='ramp' ? [0.48,0.62,1] : [0.21,0.3,1]
    const view = framing(box,1.8,dir,25,kind==='marble'?0.85:kind==='bell'?0.86:0.99)
    camera.position.set(...view.eye)
    camera.fov = view.fov
    camera.updateProjectionMatrix()
    camera.lookAt(...view.target)
    renderer.render(studio,camera)
    result[kind] = snapshot(renderer,360,200,true)
    subject.removeFromParent()
    for (const g of groups) disposeBody(g)
  }
  remove()
  return result
}
