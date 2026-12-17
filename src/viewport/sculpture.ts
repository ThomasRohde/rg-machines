import * as T from 'three/webgpu'
import { normalLocal, positionLocal, uniform } from 'three/tsl'
import type { BodySpec, Part, Take } from '../model.ts'
import { crossing,fittedGrips,fittedTip } from '../props/curtain-layout.ts'
import { clocked } from '../props/gearing.ts'
import { dressLeads } from '../props/lead.ts'
import { bodies } from '../physics/layout.ts'
import { makeBody, disposeBody } from '../art/parts.ts'
import { animate, animated } from '../art/detail.ts'

interface Piece { part: Part; groups: T.Group[] }
function sameMesh(a: Part, b: Part) {
  return a.kind===b.kind && a.profile===b.profile && a.length===b.length && a.width===b.width && a.height===b.height &&
    a.angle===b.angle && a.pivot===b.pivot && a.count===b.count && a.material===b.material && a.bend===b.bend && a.spacing===b.spacing &&
    a.tune===b.tune && a.message===b.message && (a.kind!=='springscale'||a.mass===b.mass)
}
function pose(group: T.Group, spec: BodySpec) {
  group.position.set(...spec.pos)
  group.quaternion.set(...spec.rot)
}

export function createGroups(p: Part) {
  return bodies(p).map(body => {
    const group = makeBody(p,body)
    group.userData = {...group.userData, key:body.key, part:p.id}
    if(clocked(p))group.userData.rotor=p
    if(p.kind==='waterwheel'||p.kind==='trolley'||p.kind==='stage'||p.kind==='clapper'||crossing(p))group.userData.eyeOwner=p
    if(p.kind==='measure'||p.kind==='weight')group.userData.tow={kind:p.kind,height:p.height,length:p.length}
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
  private lookup = new Map<string,T.Group>()
  private details:{part:Part;group:T.Group}[]=[]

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
    this.lookup.clear()
    this.details=[]
    const leads=dressLeads(parts)
    for (const {part,groups} of this.parts.values()) for(const group of groups){
      this.lookup.set(group.userData.key,group)
      if(part.kind==='cord'||part.kind==='clapper')group.userData.routing=parts
      if(part.kind==='clapper')group.userData.grips=fittedGrips(part,parts)
      if(crossing(part)||part.kind==='stage')group.userData.fitted=fittedTip(part,parts)
      if(part.kind==='lead')group.userData.lead=leads.get(part.id)
      if(animated(group)) this.details.push({part,group})
    }
    this.animate()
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
        g.traverse(o=>{ if (o instanceof T.Mesh && !o.userData.effect && o.geometry.getAttribute('normal')) geometry.push(o) })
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
      this.moving = take.keys.map(k => this.lookup.get(k)!)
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
    this.animate(take,t)
  }
  private animate(take?:Take,t=0) {
    // WebGPU and WebGL 2 guarantee 16 texture slots in a fragment
    // shader. Each transmitted shadow requires two. Leave eight for
    // the window, wood, glass and environment. Unlit lamps spend none.
    // The film workers trace every beam and read no shadow maps.
    let shadows=4
    for(const {part,group} of this.details){
      animate(group,part,this.lookup,take,t)
      const spot=group.userData.spot as T.SpotLight|undefined
      if(!spot)continue
      spot.castShadow=spot.visible&&group.visible&&shadows>0
      if(spot.castShadow)shadows--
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
