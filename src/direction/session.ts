import { analyzeTake } from './analysis.ts'
import { filmPlan, poseAt } from '../cinema/filmPlan.ts'
import { download } from '../documents/format.ts'
import type { Take } from '../model.ts'
import type { CameraChoice, Workshop } from '../workshop.ts'
import { compile, fromAutomatic } from './compiler.ts'
import { alternatives, editDirection, regenerate } from './edit.ts'
import { plan } from './plan.ts'
import { projectFile, readProject, type Project } from './project.ts'
import { ensure, filmAt, makeTiming, takeAt } from './time.ts'
import { defaults, type Direction, type Edit, type Finding, type Preferences, type Range, type Style } from './types.ts'

interface History { project:Project; saved:Direction[]; past:Project[]; future:Project[]; originals:Map<string,Direction> }
function history(project:Project):History {
  return {project,saved:project.directions,past:[],future:[],originals:new Map(project.directions.map(d=>[d.id,d]))}
}

/** Project identity follows the recorded pose buffer through Build / Watch.
 * Previewing never enters history or changes the accepted project. */
export class StudioSession {
  private books=new WeakMap<Float32Array,History>()
  // Build temporarily detaches the studio, but edited recordings must remain
  // recoverable until their files have been saved or explicitly discarded.
  private unsaved=new Map<History,Take>()
  private pending?:()=>void
  private imported=new WeakSet<Float32Array>()
  private temporary?:Direction
  private job?:AbortController
  private session:Workshop
  private state?:History
  private active?:Direction
  private resolved?:ReturnType<typeof compile>
  open=false
  free=false
  revision=0
  loop?:Range
  findings:Finding[]=[]
  constructor(s:Workshop){this.session=s}
  get previewing(){return !!this.temporary}
  get enabled(){return !!this.active}
  get current(){return this.temporary??this.active!}
  get plan(){return this.resolved!}
  get directions(){return this.state?.project.directions??[]}
  get canUndo(){return !!this.state?.past.length&&!this.previewing}
  get canRedo(){return !!this.state?.future.length&&!this.previewing}
  get planning(){return !!this.job}
  get accepted(){return this.active}
  get time(){const now=this.session.clock.time(); return this.enabled?takeAt(this.plan.timing,now):now}
  pose(time:number) { return poseAt(this.plan.shots.findLast(s=>s.t<=time)??this.plan.shots[0],time) }
  /** Existing inspection and event tools operate on physical time. Temporarily
   * give them the original take, then restore the preceding studio exactly. */
  suspend(){
    if(!this.enabled)return
    const saved={active:this.active,resolved:this.resolved,open:this.open,free:this.free,loop:this.loop}
    const s=this.session,clock=s.clock,film=clock.time(),at=this.time
    s.stop()
    this.active=this.resolved=this.loop=undefined
    this.open=this.free=false
    clock.duration=s.take!.duration
    clock.seek(at)
    const revision=this.revision
    return ()=>{
      if(this.revision!==revision)return
      Object.assign(this,saved)
      clock.duration=this.plan.timing.duration
      clock.seek(film)
    }
  }
  reset(take?:Take) {
    this.cancel()
    this.loop=undefined
    this.active=this.temporary=this.resolved=undefined
    this.open=this.free=false
    this.state=take?this.books.get(take.samples):undefined
    this.revision++
    if(take&&this.imported.delete(take.samples)) {
      this.open=true
      this.showSelected()
    }
  }
  private showSelected() {
    const project=this.state!.project
    this.active=project.directions.find(d=>d.id===project.active)!
    this.temporary=undefined
    this.refresh()
  }
  private refresh(at=this.session.clock.time()) {
    const s=this.session,d=this.current
    this.resolved=compile(d,s.take!)
    this.findings=d.findings
    this.free=false
    this.loop=undefined
    this.revision++
    s.camera='Director'
    s.clock.duration=d.timing.duration
    s.clock.rate(1)
    s.clock.seek(at)
    s.sync()
  }
  private track(h:History){
    if(h.saved===h.project.directions)this.unsaved.delete(h)
    else this.unsaved.set(h,this.session.take!)
  }
  get dirty(){return this.unsaved.size>0}
  get nextUnsaved(){
    const entry=this.unsaved.entries().next().value
    if(!entry)return
    const [book,take]=entry
    return {take,name:book.project.directions.find(d=>d.id===book.project.active)!.name}
  }
  protect(next:()=>void) {
    if(!this.dirty)return false
    this.pending=next
    this.session.panelTo('keepDirection')
    return true
  }
  cancelLeave(){this.pending=undefined}
  async leave(save:boolean) {
    const next=this.pending,first=this.nextUnsaved
    if(!next||!first)return
    if(save)await this.save(first.take)
    else this.unsaved.delete(this.books.get(first.take.samples)!)
    if(this.pending!==next)return
    if(this.dirty){this.session.changed();return}
    this.session.panelTo(null)
    next()
  }
  private commit(project:Project,automatic=false) {
    const s=this.session
    ensure(!s.busy && !s.recording && !!s.take && s.watching && !s.siteTools.draft,'Finish the current operation before editing.')
    ensure(project.directions.length<=32,'Save a project with at most 32 directions.')
    const selected=project.directions.find(d=>d.id===project.active)!
    compile(selected,s.take)
    s.stop()
    if(!this.state) {
      this.state=history(project)
      this.books.set(s.take.samples,this.state)
    }else{
      const h=this.state
      if(automatic&&h.saved===h.project.directions)h.saved=project.directions
      h.past.push(h.project)
      if(h.past.length>80)h.past.shift()
      h.future=[]
      h.project=project
      if(!h.originals.has(selected.id))h.originals.set(selected.id,selected)
    }
    this.track(this.state)
    this.showSelected()
  }
  acceptAgent(d:Direction){
    const take=this.session.take!
    if(!this.state){
      const base=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
      this.add(fromAutomatic(crypto.randomUUID(),'Original edit','Documentary',defaults,
        {timing:makeTiming(take.duration),shots:base.shots,actions:analyzeTake(take),findings:[]}))
    }
    this.add(d)
    this.open=true
    this.session.seek(0)
  }
  add(d:Direction,automatic=false) {
    ensure(!this.directions.some(a=>a.id===d.id),'This version already exists.')
    this.commit({directions:[...this.directions,d],active:d.id},automatic)
  }
  private replace(d:Direction) {
    this.commit({directions:this.directions.map(a=>a.id===d.id?d:a),active:d.id})
  }
  undo() {if(this.canUndo)this.step(false)}
  redo() {if(this.canRedo)this.step(true)}
  private step(next:boolean) {
    const h=this.state!
    this.session.stop()
    ;(next?h.past:h.future).push(h.project)
    h.project=(next?h.future:h.past).pop()!
    this.track(h)
    this.showSelected()
  }
  restore(){this.replace(this.state!.originals.get(this.current.id)!)}
  duplicate(name?:string) {
    try{this.add({...this.current,id:crypto.randomUUID(),name:name??this.current.name.slice(0,70)+' copy'})}
    catch(e){this.session.warn(e)}
  }
  select(id:string){
    if(!this.state||!this.directions.some(a=>a.id===id))return
    this.session.stop()
    this.state.project={...this.state.project,active:id}
    this.showSelected()
  }
  apply(...edits:Edit[]) {
    try{
      ensure(!this.previewing,'Apply or close the preview first.')
      this.replace(editDirection(this.current,this.session.take!,edits))
      return true
    }catch(e){this.session.warn(e);return false}
  }
  setFree(on:boolean){
    this.session.stop()
    this.free=on
    this.session.sync()
  }
  capture(){
    const s=this.session
    if(s.stage)this.apply({op:'key',at:s.clock.time(),key:s.stage.view()})
  }
  alternatives(range:Range) {
    return alternatives(this.current,this.session.take!,range)
  }
  preview(d?:Direction) {
    this.session.stop()
    this.temporary=d
    this.refresh()
  }
  acceptPreview() {
    if(!this.temporary)return
    if(this.temporary.id===this.active?.id)this.replace(this.temporary)
    else this.select(this.temporary.id)
  }
  async save(take=this.session.take!){
    const s=this.session
    try {
      const book=this.books.get(take.samples)!
      const project=book.project
      const name=project.directions.find(d=>d.id===project.active)!.name
      const blob=await projectFile(take,project)
      download(blob,name+'.rgdirection')
      book.saved=project.directions
      if(book.project.directions===book.saved)this.unsaved.delete(book)
      s.toast('Saved all directions and the recording.')
    }catch(e){s.warn(e)}
  }
  async load(file:File){
    const s=this.session
    const revision=this.revision
    try{
      const {take,project}=await readProject(file)
      ensure(revision===this.revision&&!s.busy&&!s.recording,'The project changed. Open this file again.')
      this.books.set(take.samples,history(project))
      this.imported.add(take.samples)
      s.requestOpen(take)
    }catch(e){s.warn(e)}
  }
  cancel(){this.job?.abort();this.job=undefined}
  async audit(){
    const s=this.session
    if(!s.take||!this.enabled||s.busy)return
    s.stop()
    const job=this.job=new AbortController()
    s.busy='Checking the camera path…'
    s.changed()
    try {
      const findings=await plan({take:s.take,shots:this.plan.shots,timing:this.plan.timing},job.signal)
      if(!job.signal.aborted)this.findings=findings
    }catch(e){if(!job.signal.aborted)s.warn(e)}
    finally{if(this.job===job){this.job=undefined;s.busy='';s.changed()}}
  }
  async generate(style:Style,prefs:Preferences,range?:Range) {
    const s=this.session
    if(!s.take||!s.watching||s.busy||s.recording||s.siteTools.draft)return
    s.stop()
    const job=this.job=new AbortController()
    s.busy='Planning '+style+'…'
    s.changed()
    try{
      const preferences=range&&this.current.style==='One Take'?{...prefs,cuts:0}:prefs
      const auto=await plan({take:s.take,style,preferences},job.signal)
      if(job.signal.aborted)return
      const next=fromAutomatic(crypto.randomUUID(),this.unique(style),style,prefs,auto)
      s.busy=''
      if(range)this.replace(regenerate(this.current,s.take,range,next))
      else this.add(next,!this.open)
    }catch(e){if(!job.signal.aborted)s.warn(e)}
    finally{if(this.job===job){this.job=undefined;s.busy='';s.changed()}}
  }
  private unique(style:Style){
    let name:string=style
    for(let i=2;this.directions.some(d=>d.name===name);i++)name=style+' '+i
    return name
  }
  async enter() {
    const s=this.session
    if(s.busy||!s.watching||s.recording||s.siteTools.draft)return
    s.siteTools.presentation.restore(false,false)
    s.stop()
    if(!this.enabled){
      const time=s.clock.time()
      if(this.state)this.showSelected()
      else await this.generate('One Take',defaults)
      if(!this.enabled)return
      s.seek(filmAt(this.plan.timing,time))
    }
    this.open=true
    s.sync()
  }
  close() {
    this.session.stop()
    if(this.previewing)this.preview()
    this.free=this.open=false
    this.loop=undefined
    this.session.sync()
  }
  preset(d:Direction) {
    // A manually changed version can still own the original name. Reuse
    // the first untouched numbered replacement when switching back in Watch.
    return this.directions.find(option=>option.style===d.style &&
      (option.name===option.style || option.name.startsWith(option.style+' ') &&
        /^\d+$/.test(option.name.slice(option.style.length+1))) &&
      !option.setups.some(shot=>shot.manual||shot.locked) &&
      (option.style!=='One Take'||option.setups.length===1))?.id===d.id
  }
  async watch(choice:CameraChoice|Style|`version:${string}`){
    const s=this.session
    if(s.busy||s.recording)return
    const at=this.time,playing=s.clock.playing
    s.stop()
    s.siteTools.presentation.leave()
    if(choice==='Wide'||choice==='Free'||choice==='Director'){
      this.reset(s.take)
      s.camera=choice
      s.clock.duration=s.take!.duration
      s.clock.seek(at)
    }else{
      if(choice.startsWith('version:'))this.select(choice.slice(8))
      else {
        const existing=this.directions.find(d=>d.style===choice && this.preset(d))
        if(existing)this.select(existing.id)
        else await this.generate(choice as Style,defaults)
      }
      if(this.enabled)s.clock.seek(filmAt(this.plan.timing,at))
    }
    if(playing)s.play()
    else s.sync()
  }
}
