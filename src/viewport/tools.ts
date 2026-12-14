import * as T from 'three/webgpu'
import type { Stage } from './stage'
import type { Choice } from '../catalog/catalog'
import { kinds, type Part, type V3 } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { dropToSurface, landingMessage } from '../documents/drop'
import { connection, newPart, placementProblem, replaceParts, rotate, round, supportTop, translate } from '../documents/placement'
import { workshopSurfaces, workSurfaceHeight } from '../physics/surfaces'
import { handles, type AxisDrag } from './handles'

interface Gesture {
  x: number
  y: number
  id?: string
  start?: T.Vector3
  parts: Part[]
  pivot?: V3
  axis?: AxisDrag
  supported?: boolean
  lower?: boolean
  own: boolean
}

/** Route selection and editing before orbit controls. The authored document changes only on drop. */
export class PointerTools {
  private ray = new T.Raycaster()
  private plane = new T.Plane(new T.Vector3(0,1,0),0)
  private gesture?: Gesture
  private tap?:{x:number;y:number}
  private candidate?: Part[]
  private problem?: string
  private shelf?: Part
  private recipe?: Choice
  private controller = new AbortController()

  constructor(private stage: Stage) {
    const {canvas} = stage
    const opt = {capture:true,signal:this.controller.signal}
    canvas.addEventListener('pointerdown',this.down,opt)
    canvas.addEventListener('pointermove',this.move,opt)
    canvas.addEventListener('pointerup',this.up,opt)
    // On fast native drags Chromium can cancel the pointer over the destination
    // canvas just after dragstart. The shelf gesture belongs to dragend/drop.
    canvas.addEventListener('pointercancel',()=>{if(!this.shelf)this.cancel()},opt)
    canvas.addEventListener('dblclick',this.double,opt)
    canvas.addEventListener('dragover',this.dragOver,opt)
    canvas.addEventListener('dragleave',this.dragLeave,opt)
    canvas.addEventListener('drop',this.drop,opt)
    window.addEventListener('dragend',this.cancel,opt)
  }
  get dragging() { return !!this.candidate }
  get proposed() { return !this.shelf ? this.candidate : undefined }
  // During a drag D changes only the preview. Pointer-up is still the one
  // commit, and Escape still cancels the entire move.
  lowerDrag() {
    if (this.shelf) return true
    if (!this.gesture?.own) return false
    this.gesture.lower=true
    this.preview(this.candidate ?? this.gesture.parts,false,undefined,this.problem)
    return true
  }
  private locate(e: MouseEvent) {
    const {canvas,camera} = this.stage
    const box = canvas.getBoundingClientRect()
    this.ray.setFromCamera(new T.Vector2(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height),camera)
  }
  private pick(skip: string[] = []) {
    const {model,session} = this.stage
    const hit = this.ray.intersectObjects(model.getPickables(skip),true)[0]
    let o: T.Object3D | null = hit?.object
    while (o && !o.userData.part) o = o.parent
    const part = o && session.doc.parts.find(p => p.id===o.userData.part)
    return { point:hit?.point, part:part??undefined }
  }
  private floor(y: number) {
    this.plane.constant = -y
    return this.ray.ray.intersectPlane(this.plane,new T.Vector3()) ?? undefined
  }
  private wrapAngle(value: number, step: number) {
    return step ? Math.round(value/step)*step : value
  }
  private surface() {
    const space=this.stage.session.doc.space
    for (const {pos,size} of workshopSurfaces(space)) {
      const top=pos[1]+size[1]/2
      const p=this.floor(top)
      if (p && Math.abs(p.x-pos[0])<=size[0]/2 && Math.abs(p.z-pos[2])<=size[2]/2) return p
    }
  }
  private point(step: number, part?: Part) {
    const point = part?.kind==='support' ? this.floor(part.pos[1]+part.height) : this.surface()
    if (!point) return
    return new T.Vector3(round(this.wrapAngle(point.x,step)),round(point.y),round(this.wrapAngle(point.z,step)))
  }
  beginHandle(e: PointerEvent, index?: number) {
    const {session:s,canvas}=this.stage
    if(!e.isPrimary || e.button!==0 || !s.selected || s.busy || s.watching) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    const parts=s.editor.selected
    const axis=index===undefined ? undefined : handles(this.stage,parts).drags[index]
    this.gesture={x:e.clientX,y:e.clientY,own:true,parts,pivot:s.selected.pos,axis}
  }
  private down = (e: PointerEvent) => {
    const {session:s, canvas} = this.stage
    if (s.busy || s.watching || s.siteTools.draft || e.button!==0 || !e.isPrimary || e.ctrlKey || e.metaKey) return
    if (s.insert) {
      this.tap={x:e.clientX,y:e.clientY}
      return
    }
    this.locate(e)
    const {part,point} = this.pick()
    if (s.tool==='Measure') {
      const spot = point || this.surface()
      if (spot) this.stage.measure(spot)
      e.stopImmediatePropagation()
      return
    }
    const edit = part && (s.tool==='Move' || s.tool==='Rotate')
    if (edit) {
      e.stopImmediatePropagation()
      canvas.setPointerCapture(e.pointerId)
      if (!s.editor.ids.includes(part.id)) s.select(part.id,e.shiftKey)
    }
    const pivot = s.selected?.pos
    const other = s.doc.parts.filter(p=>!s.editor.ids.includes(p.id))
    const supported = !!pivot && Math.abs(pivot[1]-supportTop(other,pivot[0],pivot[2],s.doc.space))<.0001
    this.gesture = {
      x:e.clientX, y:e.clientY,id:part?.id,own:!!edit,parts:s.editor.selected,pivot,
      start:pivot && this.floor(pivot[1]),supported,
    }
  }
  private move = (e: PointerEvent) => {
    const {session:s, canvas} = this.stage
    const g = this.gesture
    if (!g || !e.isPrimary || !g.own || !g.pivot) return
    const dx=e.clientX-g.x, dy=e.clientY-g.y
    if (Math.hypot(dx,dy)<3 && !this.candidate) return
    const snap = s.snap && !e.altKey
    const step = snap ? this.stage.step : 0
    this.locate(e)
    if (g.axis) {
      const {x,y,index,metresPerPixel} = g.axis
      const delta:V3=[0,0,0]
      delta[index]=this.wrapAngle((dx*x+dy*y)*metresPerPixel,step)
      this.preview(translate(g.parts,delta),false)
    } else if (s.tool==='Rotate') {
      const rad = this.wrapAngle(dx * Math.PI/360, snap ? Math.PI/36 : 0)
      this.preview(rotate(g.parts, g.pivot,rad),false, Math.round(rad*180/Math.PI)+'°')
    } else if (e.shiftKey) {
      const m = 2 * this.stage.distance() * Math.tan(this.stage.camera.fov*Math.PI/360) / canvas.clientHeight
      this.preview(translate(g.parts,[0,this.wrapAngle(-dy*m,step),0]),false)
    } else {
      const support = this.pick(s.editor.ids).part
      if (support?.kind==='ramp' && g.parts.length===1 && mechanisms[g.parts[0].kind].rolls && snap) {
        const fit=connection(g.parts[0],support)!
        this.preview([fit.part],false,undefined,fit.problem)
        return
      }
      const y = support?.kind==='support' ? support.pos[1]+support.height
        : g.supported ? this.surface()?.y ?? g.pivot[1] : g.pivot[1]
      const now = this.floor(y)
      if (now && g.start) {
        const d = now.sub(g.start)
        this.preview(translate(g.parts,[this.wrapAngle(d.x,step),y-g.pivot[1],this.wrapAngle(d.z,step)]),false)
      }
    }
  }
  private up = (e: PointerEvent) => {
    const {session:s} = this.stage
    if (s.insert) {
      const from=this.tap
      this.tap=undefined
      if (!from || !s.insert.plan || Math.hypot(e.clientX-from.x,e.clientY-from.y)>4) return
      this.locate(e)
      const {part}=this.pick([s.insert.plan.part.id])
      if (s.snap && !e.altKey && part?.kind==='ramp') s.insert.point({track:part})
      else {
        const point=this.point(s.snap && !e.altKey ? this.stage.step : 0,part)
        s.insert.point(point ? {surface:point.toArray() as V3,on:part?.kind==='support' ? part : undefined} : {outside:true})
      }
      s.refreshInsert(false)
      return
    }
    const g = this.gesture
    this.gesture = undefined
    if (!g || s.busy || s.watching) return
    if (g.own) {
      e.stopImmediatePropagation()
      if (this.candidate && !this.problem) {
        const changed = this.candidate
        // A lift followed by D can land exactly where the gesture began.
        // Don't dirty the design or consume an undo step for a round trip.
        if (!g.lower || changed.some((p,i)=>p.yaw!==g.parts[i].yaw ||
            p.pos.some((v,j)=>Math.abs(v-g.parts[i].pos[j])>1e-10))) {
          s.change(editor=>editor.edit(changed))
        }
      } else if (this.problem) s.toast(this.problem)
      this.cancel()
    } else if (Math.hypot(e.clientX-g.x,e.clientY-g.y)<=4 && e.button===0) {
      s.select(g.id,e.shiftKey,e.altKey)
    }
  }
  private double = (e: MouseEvent) => {
    const {session:s} = this.stage
    if (s.watching || s.busy || s.insert || s.siteTools.draft || s.tool==='Measure') return
    this.locate(e)
    const {part} = this.pick()
    if (part) { s.select(part.id); s.quick=false; this.stage.focus() }
    else this.stage.fit()
  }
  private label(value: string) {
    const elem = this.stage.host.querySelector<HTMLElement>('[data-drag]')
    if (elem) {
      elem.hidden = !value
      elem.classList.toggle('invalid',!!this.problem)
      elem.textContent=value
    }
  }
  private preview(parts: Part[], append: boolean, value?: string, issue?:string) {
    const {session:s} = this.stage
    if (!append && this.gesture?.lower && !issue) {
      const result=dropToSurface(s.doc,parts)
      if ('parts' in result) parts=result.parts
      else if (!result.resting) issue=result.problem
      value=landingMessage(result)
    }
    const ids = parts.map(p=>p.id)
    const all = append ? [...s.doc.parts,...parts] : replaceParts(s.doc,parts).parts
    this.candidate = parts
    this.problem = issue || placementProblem(all,new Set(ids),s.doc.space)
    if (append && parts.some(p=>workSurfaceHeight(s.doc.space,p.pos[0],p.pos[2])===undefined))
      this.problem='Drop onto a work surface.'
    if (parts.some(p=>p.pos.some(n=>Math.abs(n)>60))) this.problem = 'Outside the working area.'
    this.stage.model.update(all,ids,append ? undefined : s.isolated, !!this.problem)
    this.label(this.problem || value || parts[0].pos.map((n,i)=>'XYZ'[i]+' '+ +(n*1000).toFixed(2)).join('    ')+' mm')
    this.stage.invalidate()
  }
  startShelf(choice: Choice) {
    const s = this.stage.session
    const part=s.catalog.sample(choice)
    this.recipe=choice
    this.shelf = newPart(part.kind,s.doc.parts,part)
  }
  private dragOver = (e: DragEvent) => {
    const {session:s} = this.stage
    if (!this.shelf || s.busy || s.watching) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect='copy'
    this.locate(e)
    const skip = [this.shelf.id]
    const {part} = this.pick(skip)
    if(part?.kind==='ramp' && mechanisms[this.shelf.kind].rolls && s.snap && !e.altKey) {
      const fit=connection(this.shelf,part)!
      this.preview([fit.part],true,undefined,fit.problem)
      return
    }
    const at = this.point(s.snap && !e.altKey ? this.stage.step : 0, part)
    if (!at) { this.dragLeave(); return }
    this.preview([{...this.shelf,pos:at.toArray() as V3}],true)
  }
  private dragLeave = () => {
    const {shelf,recipe} = this
    this.cancel()
    this.shelf = shelf
    this.recipe = recipe
  }
  private drop = (e: DragEvent) => {
    e.preventDefault()
    const {session:s} = this.stage
    if (!this.shelf || s.busy || s.watching) return
    this.dragOver(e)
    const [p] = this.candidate || []
    if (p && !this.problem && this.recipe && kinds.includes(p.kind)) s.addChoice(this.recipe,p)
    else s.toast(this.problem || 'Drop onto a work surface.')
    this.cancel()
  }
  cancel = () => {
    const {session:s} = this.stage
    if (this.candidate && !s.watching) this.stage.model.update(s.doc.parts,s.editor.ids,s.isolated,!!s.issue)
    this.gesture = undefined
    this.tap=undefined
    this.shelf = undefined
    this.recipe = undefined
    this.problem = undefined
    this.candidate = undefined
    this.label('')
    this.stage.invalidate()
  }
  dispose() {
    this.controller.abort()
  }
}
