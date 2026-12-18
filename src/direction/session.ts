import { analyzeTake } from './analysis.ts'
import { filmPlan } from '../cinema/filmPlan.ts'
import { makeTiming } from './time.ts'
import { poseAt } from '../cinema/filmPlan.ts'
import { download } from '../documents/format.ts'
import type { Take } from '../model.ts'
import type { CameraChoice, Workshop } from '../workshop.ts'
import { compile, fromAutomatic } from './compiler.ts'
import { alternatives, editDirection, regenerate } from './edit.ts'
import { plan } from './plan.ts'
import { projectFile, readProject, type Project } from './project.ts'
import { ensure, filmAt, takeAt } from './time.ts'
import { defaults, type Direction, type Edit, type Finding, type Preferences, type Range, type Style } from './types.ts'

interface History { project:Project; past:Project[]; future:Project[]; originals:Map<string,Direction> }
function history(project:Project):History {
  return {project,past:[],future:[],originals:new Map(project.directions.map(d=>[d.id,d]))}
}

/** Project identity follows the recorded pose buffer through Build / Watch.
 * Previewing never enters history or changes the accepted project. */
export class StudioSession {
  private books=new WeakMap<Float32Array,History>()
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
  private commit(project:Project) {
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
      h.past.push(h.project)
      if(h.past.length>80)h.past.shift()
      h.future=[]
      h.project=project
      if(!h.originals.has(selected.id))h.originals.set(selected.id,selected)
    }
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
  add(d:Direction) {
    ensure(!this.directions.some(a=>a.id===d.id),'This version already exists.')
    this.commit({directions:[...this.directions,d],active:d.id})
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
  async save(){
    const s=this.session
    try {
      const project=this.state!.project
      const name=this.active!.name
      const blob=await projectFile(s.take!,project)
      download(blob,name+'.rgdirection')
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
      const auto=await plan({take:s.take,style,preferences:prefs},job.signal)
      if(job.signal.aborted)return
      const next=fromAutomatic(crypto.randomUUID(),this.unique(style),style,prefs,auto)
      s.busy=''
      if(range)this.replace(regenerate(this.current,s.take,range,next))
      else this.add(next)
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
  async watch(choice:CameraChoice|Style){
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
      const existing=this.directions.find(d=>d.style===choice)
      if(existing)this.select(existing.id)
      else await this.generate(choice,defaults)
      if(this.enabled)s.clock.seek(filmAt(this.plan.timing,at))
    }
    if(playing)s.play()
    else s.sync()
  }
}
