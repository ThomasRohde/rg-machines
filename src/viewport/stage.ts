import { compile } from '../direction/compiler'
import { download } from '../documents/format'
import { takeAt } from '../direction/time'
import { poseAt, type FilmPlan } from '../cinema/filmPlan'
import type { Format } from '../film'
import * as T from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Machine, Part, Take, V3, View } from '../model'
import type { PreparedExport } from '../site-tools/cinema'
import type { Workshop } from '../workshop'
import { dress } from '../art/studio'
import { createLens } from '../art/lens'
import { filmPlan, aspect } from '../cinema/filmPlan'
import { direct, thumbnailTimes } from '../cinema/director'
import { bounds, increments, units } from '../documents/placement'
import { playbackPoses } from '../documents/recording'
import { Sculpture, snapshot } from './sculpture'
import { blend, establish, framing, partView } from './views'
import { PointerTools } from './tools'
import { Annotations } from './annotations'
import { paintHandles } from './handles'

function nextFrame(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const id = requestAnimationFrame(() => {
      signal?.removeEventListener('abort',cancel)
      resolve()
    })
    function cancel() {
      cancelAnimationFrame(id)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort',cancel,{once:true})
  })
}
const values = (v: T.Vector3): V3 => [v.x,v.y,v.z]
interface Transition { start: number; from: View; to: View }

export class Stage {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(26,1,0.001,100)
  readonly model = new Sculpture()
  private annotations=new Annotations()
  readonly tools: PointerTools
  readonly controls: OrbitControls
  readonly renderer: T.WebGPURenderer
  private lens?: ReturnType<typeof createLens>
  private dead = false
  private frameId = 0
  private size: ResizeObserver
  private cleanStudio?: () => void
  private sceneReady: Promise<void> = Promise.resolve()
  private space?: Machine['space']
  private dirty = true
  private loading = false
  private preparing = false
  private transition?: Transition
  private draftView?:{view:View;overview:boolean;lastView?:View}
  private insertView?:{view:View;overview:boolean}
  private lastView?: View
  private restore?: View
  private overview = true
  private watchView?: View
  private grid?: T.GridHelper
  private gridStep = 0
  private measurePoints: T.Vector3[] = []
  private moving = false
  private lastFrame = 0
  private lastExposure = -1
  private frameTimes: number[] = []
  private filmstrips = new WeakMap<Float32Array,{scenery:boolean,frames:string[]}>()
  private wasWatching = false
  private wasOverview = false
  private currentDoc?: Machine
  private active = ''
  private pose?: View
  width = 1
  height = 1

  constructor(readonly session: Workshop, readonly canvas: HTMLCanvasElement, readonly host: HTMLElement) {
    this.renderer = new T.WebGPURenderer({
      antialias:true, alpha:true, canvas, powerPreference:'high-performance',
      forceWebGL:new URLSearchParams(location.search).get('gpu')==='gl',
    })
    this.scene.add(this.model.root,this.annotations.root)
    this.controls = new OrbitControls(this.camera,canvas)
    this.controls.zoomToCursor = true
    this.controls.enableDamping = false
    this.controls.minDistance = 0.008
    this.controls.maxDistance = 85
    this.controls.maxPolarAngle = Math.PI*0.499
    this.controls.rotateSpeed = 0.74
    this.controls.addEventListener('change',()=>this.invalidate())
    this.controls.addEventListener('start',()=>{
      this.session.siteTools.presentation.following=undefined
      this.transition = undefined
      this.overview = false
    })
    this.tools = new PointerTools(this)
    this.size = new ResizeObserver(()=>this.resize())
  }

  async mount() {
    await this.renderer.init()
    if (this.dead) return
    this.lens = createLens(this.scene,this.camera,this.renderer)
    this.size.observe(this.host)
    this.session.stage = this
    this.sync()
    await this.sceneReady
    if (this.dead) return
    this.resize()
    this.fit(false)
    if (this.backend==='WebGPU') {
      this.showScenery()
      await this.renderer.compileAsync(this.scene,this.camera)
      if (this.dead) return
    }
    this.render()
    // A submitted WebGPU frame can still be building its pipelines. Finish
    // this first scene before enabling editing. Never wait during playback.
    await this.graphicsBackend.device?.queue.onSubmittedWorkDone()
    await nextFrame()
    if (this.dead) return
    this.session.ready = true
    this.session.changed()
    this.invalidate()
    this.frameId = requestAnimationFrame(this.tick)
  }

  get backend() {
    return 'isWebGPUBackend' in this.renderer.backend && this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
  }
  private get graphicsBackend() {
    return this.renderer.backend as unknown as {
      device?: {
        queue:{onSubmittedWorkDone():Promise<void>}
        adapterInfo?:{vendor?:string;architecture?:string;description?:string;device?:string}
      }
      gl?: WebGL2RenderingContext
    }
  }
  get adapter() {
    // Report the renderer's own device, which can differ from another adapter
    // requested by a diagnostic canvas on a dual-GPU laptop.
    const backend=this.graphicsBackend
    const info=backend.device?.adapterInfo
    if(info) return [info.vendor,info.architecture,info.device,info.description].filter(Boolean).join(' · ')
    const gl=backend.gl
    const id=gl?.getExtension('WEBGL_debug_renderer_info')
    return gl && id ? String(gl.getParameter(id.UNMASKED_RENDERER_WEBGL)) : ''
  }
  get performance() {
    const times = [...this.frameTimes].sort((a,b)=>a-b)
    const average = times.reduce((a,b)=>a+b,0)/times.length
    return {frames:times.length,mean:average||0,fps:average>0 ? 1000/average : 0,p95:times[Math.floor(times.length*0.95)]??0,
      backend:this.backend, adapter:this.adapter, size:this.canvas.width+' × '+this.canvas.height}
  }

  private screen?:Element
  private rectangle=''
  layout(){
    const area=this.host.querySelector('#studio-screen')
    if(this.screen!==area){
      if(this.screen)this.size.unobserve(this.screen)
      this.screen=area??undefined
      if(area)this.size.observe(area)
    }
    const rect=area?.getBoundingClientRect()
    const signature=rect?[rect.left,rect.top,rect.width,rect.height].join(','):this.session.studio.enabled?'watch':''
    if(signature!==this.rectangle){this.rectangle=signature;this.resize()}
  }
  private resize() {
    if (this.dead || this.preparing) return
    this.width = Math.max(1,this.host.clientWidth)
    this.height = Math.max(1,this.host.clientHeight)
    const area=this.host.querySelector('#studio-screen')?.getBoundingClientRect()
    const css=this.canvas.style
    if(area||this.session.studio.enabled){
      const host=this.host.getBoundingClientRect()
      const box=area??host
      this.width=Math.max(1,Math.min(box.width,box.height*aspect))
      this.height=this.width/aspect
      css.left=(box.left-host.left+(box.width-this.width)/2)+'px'
      css.top=(box.top-host.top+(box.height-this.height)/2)+'px'
      css.width=this.width+'px'
      css.height=this.height+'px'
    }else{
      css.left=css.top=css.width=css.height=''
    }
    this.camera.aspect = this.width/this.height
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.8,Math.sqrt(4_000_000/(this.width*this.height))))
    this.renderer.setSize(this.width,this.height,false)
    this.watchView = establish(this.session.current,this.camera.aspect,true)
    if (this.session.insert) this.previewInsert(true)
    else if (this.overview && !this.session.watching) this.fit(false)
    this.invalidate()
  }
  beginInsert() {
    this.insertView={view:this.view(),overview:this.overview}
    this.transition=undefined
    this.overview=false
    this.previewInsert(true)
  }
  previewInsert(frame:boolean) {
    const s=this.session
    const plan=s.insert?.plan
    if (!plan) {
      this.model.update(s.doc.parts,s.editor.ids,s.isolated,!!s.issue)
      this.invalidate()
      return
    }
    const p=plan.part
    this.model.update([...s.doc.parts,p],[p.id],undefined,!!plan.problem)
    if (frame) {
      // Frame the actual body in the free portion of the scene. The object and
      // its surroundings use the same camera and keep their authored scale.
      const picker=this.host.closest('main')?.querySelector('.insert')?.getBoundingClientRect()
      const x=picker && picker.width<this.width ? Math.min(this.width*.52,picker.right+16) : 0
      const aspect=(this.width-x)/this.height
      const box=bounds([p])
      const centre=box.getCenter(new T.Vector3())
      box.expandByPoint(centre.clone().add(new T.Vector3(.112,.055,.05)))
      box.expandByPoint(centre.clone().sub(new T.Vector3(.112,.055,.05)))
      const view=framing(box,aspect,[.36,.58,1],29,1.52)
      const eye=new T.Vector3(...view.eye), target=new T.Vector3(...view.target)
      const right=new T.Vector3(0,1,0).cross(eye.clone().sub(target)).normalize()
      const offset=-x/this.height*eye.distanceTo(target)*Math.tan(view.fov*Math.PI/360)
      this.setView({...view,eye:values(eye.addScaledVector(right,offset)),target:values(target.addScaledVector(right,offset))})
    }
    this.invalidate()
  }
  endInsert() {
    const s=this.session
    this.model.update(s.doc.parts,s.editor.ids,s.isolated,!!s.issue)
    if (this.insertView) {
      this.overview=this.insertView.overview
      this.setView(this.insertView.view)
      this.insertView=undefined
    }
    this.invalidate()
  }
  sync() {
    const s = this.session
    const doc = s.current
    if (s.siteTools.draft && !this.draftView) {
      this.draftView={view:this.view(),overview:this.overview,lastView:this.lastView}
      this.overview=true
    } else if (!s.siteTools.draft && this.draftView) {
      this.transition=undefined
      this.lastView=this.draftView.lastView
      this.overview=this.draftView.overview
      this.setView(this.draftView.view)
      this.draftView=undefined
    }
    if (doc.space !== this.space) {
      this.space = doc.space
      this.loading = true
      this.sceneReady = this.sceneReady.then(async () => {
        if (this.dead) return
        this.cleanStudio?.()
        this.cleanStudio = await dress(this.scene,doc.space,this.renderer)
        this.loading = false
        this.invalidate()
      })
    }
    const sw = this.wasWatching !== s.watching
    if (sw) {
      this.transition = undefined
      if (s.watching) {
        this.restore = this.view()
        this.wasOverview = this.overview
      } else {
        this.overview = this.wasOverview
        if (this.restore) this.setView(this.restore)
        if (this.overview) this.fit(false)
        this.restore = undefined
      }
      this.wasWatching = s.watching
    }
    this.controls.enabled = !s.watching || s.camera === 'Free' || s.studio.free
    const guide=s.siteTools.presentation
    this.annotations.set(guide.marks)
    const selected=guide.selection??(s.watching || s.siteTools.draft ? [] : s.editor.ids)
    const isolated=guide.isolate??(guide.selection||s.watching||s.siteTools.draft?undefined:s.isolated)
    const active = selected.join(',') + '/' + (isolated?.join(',') ?? '')
    if (sw || doc !== this.currentDoc || this.active!==active) {
      this.model.update(doc.parts,selected,isolated,!s.watching && !s.siteTools.draft && !!s.issue)
      this.active = active
      this.currentDoc = doc
      this.watchView = establish(doc,this.camera.aspect,true)
      if (s.siteTools.draft && !s.watching && this.overview) this.fit(false)
    }
    this.invalidate()
  }
  invalidate() { this.dirty = true }

  private tick = (now: number) => {
    if (this.dead) return
    this.frameId = requestAnimationFrame(this.tick)
    const s = this.session
    if (this.preparing || this.loading) return
    if (this.transition) {
      const {start,from,to} = this.transition
      const u = Math.max(0, Math.min(1,(now-start)/355))
      this.setView(blend(from,to, u*u*(3-2*u)))
      if (u===1) this.transition = undefined
      this.dirty = true
    }
    if (s.clock.playing && !document.hidden) {
      if (this.moving && now>this.lastFrame) this.frameTimes.push(now-this.lastFrame)
      if (this.frameTimes.length>12000) this.frameTimes.shift()
      this.lastFrame = now
      s.siteTools.presentation.advance()
      const loop=s.studio.loop
      if(loop&&s.clock.time()>=loop.end)s.seek(loop.start)
      if (s.clock.playing && s.clock.time() >= s.clock.duration) s.stop()
    }
    this.moving = s.clock.playing
    if(s.studio.open)this.layout()
    if (this.dirty || this.moving) {
      try { this.render() }
      catch (e) {
        this.session.error = e instanceof Error ? e.message : 'The 3D view could not render.'
        this.session.changed()
        cancelAnimationFrame(this.frameId)
        console.error(e)
      }
    }
  }

  private render(frame?: {time:number,view:View,directed:boolean,focus?:number}) {
    let focus=frame?.focus
    const s = this.session
    if (s.watching && s.take) {
      const t = frame?.time ?? s.studio.time
      this.model.sample(playbackPoses(s.take),t)
      const following=s.siteTools.presentation.following
      if (frame) this.setView(frame.view,false)
      else if(s.studio.enabled){
        if(!s.studio.free){
          const pose=s.studio.pose(s.clock.time())
          this.setView(pose,false)
          focus=pose.focus
        }
      }
      else if(following&&s.camera==='Free')this.setView(following.view(t),false)
      else if (s.camera==='Director') this.setView(direct(s.take,t,this.camera.aspect),false)
      else if (s.camera==='Wide') this.setView(this.watchView!,false)
      if(!frame) s.sound.listen(this.view())
    }
    const d = this.distance()
    this.camera.near = Math.max(0.00015,d/1300)
    this.camera.far = Math.max(35,d*5)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    const watching = s.watching
    this.showScenery()
    const pixel=2*d*Math.tan(this.camera.fov*Math.PI/360)/this.height
    this.annotations.root.visible=!frame&&!this.preparing&&!s.recording
    this.annotations.scale(pixel)
    this.model.scaleOutline(pixel)
    this.updateGrid()
    this.lastExposure = this.renderer.info.frame
    if (watching && (frame?.directed??(s.camera==='Director')) && this.lens) this.lens.render(focus??d)
    else this.renderer.render(this.scene,this.camera)
    if (!watching && !s.siteTools.draft) this.overlays()
    this.dirty = false
  }

  private showScenery() {
    const s = this.session
    for (const o of this.scene.children) if (o.userData.scenery) {
      o.visible = s.scenery && (s.watching || !!s.siteTools.draft || !s.isolated)
    }
  }

  async prepare(take: Take) {
    await this.sceneReady
    await nextFrame()
    if (!this.session.watching || this.dead || take!==this.session.take) return []
    this.frameTimes = []
    this.moving = false
    // Reopening an unchanged recording needs no extra renders. The sample
    // buffer survives renames and bookmarks, and dies with the recording.
    const saved=this.filmstrips.get(take.samples)
    if (saved && saved.scenery===this.session.scenery) {
      this.render()
      return saved.frames
    }
    this.preparing = true
    const frames: string[] = []
    const camera = new T.PerspectiveCamera(29,2.6,0.00035,150)
    try {
      this.annotations.root.visible=false
      if (this.grid) this.grid.visible = false
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(520,200,false)
      for (const t of thumbnailTimes(take)) {
        const view = direct(take,t,2.6)
        this.model.sample(playbackPoses(take),t)
        camera.position.set(...view.eye)
        camera.lookAt(...view.target)
        camera.near=Math.max(.00015,camera.position.distanceTo(new T.Vector3(...view.target))/1300)
        camera.fov=view.fov
        camera.updateProjectionMatrix()
        this.showScenery()
        this.renderer.render(this.scene,camera)
        frames.push(snapshot(this.renderer,416,160))
      }
    } finally {
      this.preparing = false
      this.resize()
      this.render()
    }
    this.filmstrips.set(take.samples,{scenery:this.session.scenery,frames})
    return frames
  }

  // Three caches the shadow map by animation frame and camera. A fast
  // encoder can ask for the next pose before that cache has expired.
  // Wait only on a collision. Keep the actual movie clock sample-based.
  private async drawExposure(plan:FilmPlan,time:number,signal:AbortSignal) {
    if (this.lastExposure === this.renderer.info.frame) await nextFrame(signal)
    signal.throwIfAborted()
    const shot=plan.shots.findLast(s=>time>=s.t)??plan.shots[0]
    const view=poseAt(shot,time)
    this.render({time:plan.timing?takeAt(plan.timing,time):time,view,directed:plan.camera==='Director',focus:view.focus})
  }

  private async offscreen<R>(size:Format,run:()=>Promise<R>) {
    if(this.preparing)throw new Error('The preview is busy.')
    const saved=this.view()
    this.preparing=true
    try {
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(size.width,size.height,false)
      this.camera.aspect=aspect
      return await run()
    } finally {
      this.preparing=false
      if(!this.dead) {
        this.resize()
        this.setView(saved,false)
        this.render()
      }
    }
  }

  async storyboard(plan:FilmPlan,times:number[],signal:AbortSignal) {
    return this.offscreen({width:640,height:360,frameRate:24},async()=>{
      const images:string[]=[]
      for(const time of times) {
        await this.drawExposure(plan,time,signal)
        images.push(snapshot(this.renderer,480,270))
      }
      return images
    })
  }
  async movie(plan:FilmPlan,signal:AbortSignal,progress:(label:string)=>void,format?:Format,clip?:{start:number;end:number}) {
    const {encodeFilm,hd}=await import('../film')
    signal.throwIfAborted()
    const take=this.session.take!
    const {view,speed,muted,timing}=plan
    return this.offscreen(format??hd,()=>encodeFilm({canvas:this.canvas,take,timing,speed,muted:!!clip||muted,view,signal,progress,format,
      ...clip,draw:time=>this.drawExposure(plan,time,signal)}))
  }
  async exportFilm(take:Take, signal:AbortSignal, progress:(label:string)=>void, local=false,approved?:PreparedExport) {
    const s=this.session, free=this.view()
    const choices=approved?.choices??{camera:s.camera,speed:s.clock.speed,muted:s.muted,scenery:s.scenery}
    const {camera}=choices
    signal.throwIfAborted()
    const plan:FilmPlan=approved?.direction ? {...compile(approved.direction,take),...choices} :
      s.studio.enabled && !approved ?
      {...s.studio.plan,muted:s.muted,scenery:s.scenery} :
      filmPlan(take,choices,camera==='Wide' ? establish(take.machine,aspect,true) : approved?.free??free)
    if (local) {
      const {exportScript}=await import('../exportScript')
      return exportScript(take,plan,signal,progress)
    }
    const blob=await this.movie(plan,signal,progress)
    download(blob,take.machine.name+(blob.type==='video/mp4'?'.mp4':'.webm'))
  }

  renderForCapture(){ this.render() }
  saveView(){return {view:this.view(),overview:this.overview,lastView:this.lastView}}
  restoreView(saved:ReturnType<Stage['saveView']>){
    this.transition=undefined
    this.overview=saved.overview
    this.lastView=saved.lastView
    this.setView(saved.view,false)
  }
  guideView(view:View){
    this.transition=undefined
    this.overview=false
    this.setView(view,false)
  }
  view(): View {
    return {eye:values(this.camera.position), target:values(this.controls.target), fov:this.camera.fov}
  }
  centre(): V3 { return values(this.controls.target) }
  distance() { return this.camera.position.distanceTo(this.controls.target) }
  get step() { return increments(this.distance()) }
  private setView(view: View, update=true) {
    this.camera.position.set(...view.eye)
    this.controls.target.set(...view.target)
    this.camera.fov = view.fov
    this.camera.updateProjectionMatrix()
    if (update) this.controls.update()
    else this.camera.lookAt(this.controls.target)
    this.invalidate()
  }
  private go(view: View, instant=false, fromFit=false) {
    const from = this.view()
    if (!instant) this.lastView = from
    this.overview = fromFit
    if (!instant && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.transition = {start:performance.now(),from,to:view}
    } else { this.transition = undefined; this.setView(view) }
    this.session.changed()
  }
  get previous() { return !!this.lastView }
  resetView() {
    this.lastView = this.pose = undefined
    this.clearMeasure()
    this.fit(false)
  }
  recall(view: View) { this.go(view) }
  back() { if (this.lastView) this.go(this.lastView) }
  fit(animate=true) {
    this.go(establish(this.session.current,this.camera.aspect),!animate,true)
  }
  face(position: 'Top'|'Front'|'Right') {
    const box = bounds(this.session.doc.parts)
    if (box.isEmpty()) box.setFromCenterAndSize(new T.Vector3(),new T.Vector3(1,.2,.4))
    const direction: V3 = position==='Top' ? [0,1,0.00001] : position==='Front' ? [0,0.018,1] : [1,0.05,0]
    this.go(framing(box,this.camera.aspect,direction))
  }
  focus(parts=this.session.editor.selected) {
    if (parts.length) this.go(partView(parts,this.camera.aspect))
  }
  reveal(parts: Part[]) {
    const point = bounds(parts).getCenter(new T.Vector3()).project(this.camera)
    if (Math.abs(point.x)>.88 || Math.abs(point.y)>.82 || point.z>=1) this.fit()
  }
  isolate() {
    const s = this.session
    if (s.isolated) {
      s.isolated = undefined
      if (this.pose) this.go(this.pose)
      this.pose = undefined
    } else if (s.editor.ids.length) {
      this.pose = this.view()
      s.isolated = s.editor.ids
      this.focus()
    }
    s.sync()
  }

  private updateGrid() {
    const visible = !this.session.watching && !this.session.siteTools.draft && this.session.grid
    if (!visible) { if (this.grid) this.grid.visible = false; return }
    const step = this.step
    if (this.gridStep!==step) {
      this.grid?.removeFromParent()
      this.grid?.dispose()
      this.grid = new T.GridHelper(step*160,160,0x18452d,0x483e34)
      this.grid.material.transparent = true
      this.grid.material.opacity = 0.24
      this.grid.material.depthWrite = false
      this.gridStep = step
      this.scene.add(this.grid)
    }
    const target = this.controls.target
    const sy = this.session.selected?.pos[1] ?? 0
    this.grid!.position.set(Math.round(target.x/step)*step,sy+0.0002, Math.round(target.z/step)*step)
    this.grid!.visible = true
    const label = this.host.querySelector<HTMLElement>('[data-grid]')
    if (label) label.textContent = units(step)
  }

  private project(p: T.Vector3) {
    const v = p.clone().project(this.camera)
    return {x:(1+v.x)*this.width/2, y:(1-v.y)*this.height/2, visible:v.z>0 && v.z<=1 && Math.abs(v.x)<1 && Math.abs(v.y)<1}
  }
  private overlays() {
    if (this.session.insert) {
      const plan=this.session.insert.plan
      const label=this.host.querySelector<HTMLElement>('[data-trial]')
      if (plan && label) {
        const box=bounds([plan.part])
        const point=box.getCenter(new T.Vector3())
        point.y=box.min.y
        const at=this.project(point)
        label.style.visibility=at.visible ? 'visible' : 'hidden'
        label.style.left=Math.max(label.offsetWidth/2+8,Math.min(this.width-label.offsetWidth/2-8,at.x))+'px'
        label.style.top=Math.min(this.height-label.offsetHeight-16,at.y+25)+'px'
      }
      return
    }
    if (this.session.selected && (this.session.tool==='Move' || this.session.tool==='Rotate'))
      paintHandles(this,this.tools.proposed ?? this.session.editor.selected)
    const panel = this.host.querySelector<HTMLElement>('[data-quick]')
    if (panel && this.session.selected) {
      const box = bounds(this.session.editor.selected)
      const point = box.getCenter(new T.Vector3())
      point.y = box.max.y
      const to = this.project(point)
      const w = panel.offsetWidth
      const h = panel.offsetHeight
      const tools=this.host.querySelector<HTMLElement>('.tools')
      const horizontal=tools && tools.offsetWidth>tools.offsetHeight
      const x = Math.max(horizontal?12:72, Math.min(this.width-w-18,to.x - w*(this.width<650?.76:1.04)))
      const status = this.host.querySelector<HTMLElement>('.build-status')
      const top = status?.offsetHeight ? status.offsetTop + status.offsetHeight + 10 : 14
      // On phones the tools run across the bottom. Keep the extra drop row
      // reachable without putting the card over the move and snap controls.
      const bottom = horizontal ? tools.offsetTop-10 : this.height-16
      const above = to.y > h + top + 12 || (to.y+60+h>bottom && to.y>(top+bottom)/2)
      const y = above ? Math.max(top,Math.min(this.width<600 ? 18 : this.height*0.085,to.y - h - 76))
        : Math.max(top,Math.min(bottom-h,to.y+60))
      panel.style.visibility = to.visible && !this.tools.dragging ? 'visible' : 'hidden'
      panel.style.transform = 'translate('+Math.round(x)+'px,'+Math.round(y)+'px)'
      const line = this.host.querySelector<SVGLineElement>('[data-leader]')
      if (line) {
        line.style.visibility = panel.style.visibility
        line.setAttribute('x1',String(x+Math.max(14,Math.min(w-14,to.x-x+32))))
        line.setAttribute('y1',String(above ? y+h : y))
        line.setAttribute('x2',String(to.x))
        line.setAttribute('y2',String(to.y))
      }
    }
    const readout = this.host.querySelector<HTMLDivElement>('[data-distance]')
    const line = this.host.querySelector<SVGLineElement>('[data-rule]')
    if (line && readout) {
      const [a,b] = this.measurePoints
      line.style.visibility = readout.style.visibility = a ? 'visible':'hidden'
      if (a) {
        const from = this.project(a), to = this.project(b??a)
        line.setAttribute('x1',String(from.x)); line.setAttribute('y1',String(from.y))
        line.setAttribute('x2',String(to.x)); line.setAttribute('y2',String(to.y))
        readout.style.left = (to.x+from.x)*0.5+'px'
        readout.style.top = (to.y+from.y)*0.5+'px'
        readout.textContent = b ? units(b.distanceTo(a)) : 'Select end point'
      }
    }
    const cube = this.host.querySelector<HTMLElement>('[data-cube]')
    if (cube) {
      const az = this.controls.getAzimuthalAngle()
      const el = Math.PI/2-this.controls.getPolarAngle()
      cube.style.transform='rotateX('+(-el-0.2)+'rad) rotateY('+(-az+0.12)+'rad)'
    }
  }
  measure(point: T.Vector3) {
    if (this.measurePoints.length===1) this.measurePoints.push(point.clone())
    else this.measurePoints = [point.clone()]
    this.invalidate()
  }
  clearMeasure() { this.measurePoints=[]; this.invalidate() }

  dispose() {
    this.dead = true
    cancelAnimationFrame(this.frameId)
    this.size.disconnect()
    this.tools.dispose()
    this.controls.dispose()
    this.grid?.dispose()
    this.annotations.dispose()
    this.model.dispose()
    this.cleanStudio?.()
    this.lens?.dispose()
    this.renderer.dispose()
  }
}
