import { filmAt } from './direction/time'
import { StudioSession } from './direction/session'
import { electrical } from './props/power-layout'
import { wet } from './props/water-layout'
import type { Kind, Machine, Part, Take, V3 } from './model'
import type { Choice } from './catalog/catalog'
import { catalog as inventory } from './catalog/inventory'
import { Collection } from './catalog/collection'
import { Insertion } from './documents/insert'
import { landingMessage } from './documents/drop'
import { Editor } from './documents/editor'
import { designLink, machineFrom, movers, readLink } from './documents/format'
import { listEntries, readEntry, restoreDraft, saveEntry, writeDraft, type Entry } from './documents/library'
import { insertionIssue, newPart, openMounts, placementProblem, suggest, uid } from './documents/placement'
import { examples, exampleFor, type Example } from './collection/examples'
import { breakfast } from './physics/examples'
import { Transport } from './transport'
import { Soundtrack } from './cinema/sound'
import { Recorder } from './recorder'
import type { PreparedExport } from './site-tools/cinema'
import { SiteTools } from './webmcp'
import { runSimulation } from './simulation'
import type { Stage } from './viewport/stage'

export type Tool = 'Select' | 'Move' | 'Rotate' | 'Measure'
export type CameraChoice = 'Director' | 'Wide' | 'Free'
export type Panel = 'collection'|'kits'|'project'|'open'|'share'|'save'|'keep'|'views'|'viewName'|'help'|'settings'|'stats'|'replace'|'siteTools'|'draftChanges'|'exportReview'|'directionReview'|'keepDirection'|null

// A shared link has its own persistent tray in this browser. Keep the link
// itself and all physical parameters out of parts preferences.
async function sharedProject(hash:string) {
  if (!crypto.subtle) return
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(hash))
  return 'link-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}

export class Workshop {
  editor: Editor
  readonly studio = new StudioSession(this)
  readonly clock = new Transport()
  readonly sound = new Soundtrack()
  readonly recorder = new Recorder()
  readonly siteTools = new SiteTools(this)
  private readonly imported = new WeakSet<Float32Array>()
  stage?: Stage
  private listeners = new Set<() => void>()
  private revision = 0
  private timeout = 0
  private simulation?: AbortController
  private exporting?: AbortController
  private runId = 0
  private pendingOpen?: () => void
  private checkedDoc?: Machine
  private placementWarning?: string
  private gaps:Part[]=[]

  mode: 'build' | 'watch' = 'build'
  tool: Tool = 'Select'
  panel: Panel = null
  collectionIndex = 0
  selectedKit = ''
  inspector = false
  quick = true
  snap = true
  grid = false
  scenery = true
  isolated?: string[]
  busy = ''
  error = ''
  notice = ''
  ready = false
  take?: Take
  private takeSource?: Machine
  private lastSuccess?: Take
  private preparedSpace?: Machine['space']
  private suspended?: {take?:Take;source?:Machine}
  camera: CameraChoice = 'Director'
  muted = false
  recording = false
  link = ''
  library: Entry[] = []
  libraryError = ''
  frames: string[] = []
  private sharedHash = ''
  private protectDraft=false
  readonly parts = new Collection()
  insert?:Insertion
  private insertFocus?:HTMLElement
  constructor(doc: Machine, unsaved = false, readonly catalog = inventory) {
    this.editor = new Editor(doc,unsaved)
    this.selectOpeningPart()
  }
  static async start() {
    let restored = null, warning = ''
    try { restored = restoreDraft() }
    catch { warning = 'Local draft unavailable. Use design files to save your work.' }
    const app = new Workshop(restored?.doc ?? breakfast(),restored?.dirty)
    app.protectDraft=!!warning
    app.parts.restore(()=>localStorage)
    app.parts.useProject(restored?.project ?? (restored ? 'draft' : 'table'))
    if (location.hash) await app.openSharedLink()
    if (warning) app.toast(warning,7000)
    return app
  }
  private setHash(hash:string) {
    this.sharedHash=hash
    if(location.hash!==hash) history.replaceState(null,'',location.pathname+location.search+hash)
  }
  openSharedLink = async () => {
    const hash=location.hash
    if (hash===this.sharedHash) return
    const key=hash.startsWith('#example=') ? hash.slice(9) : ''
    const example=exampleFor(key)?.build
    if (!hash.startsWith('#m=') && !example) { this.sharedHash=''; return }
    try {
      const value=example ? example() : await readLink(hash)
      const project=example ? key : await sharedProject(hash)
      if (hash!==location.hash) return
      if (this.recording || this.busy) {
        this.setHash(this.sharedHash)
        this.toast('Finish the current run before opening a link.')
        return
      }
      if (this.clock.playing) this.stop()
      if (this.hasChanges||this.studio.dirty) this.setHash(this.sharedHash)
      this.requestOpen(value,hash,project)
    } catch {
      if (hash!==location.hash) return
      this.setHash(this.sharedHash)
      this.toast('This shared link is invalid. Your work is unchanged.')
    }
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  snapshot = () => this.revision
  changed() {
    this.revision++
    for (const listener of this.listeners) listener()
  }
  sync() {
    this.siteTools.presentation.checkMachine()
    this.stage?.sync()
    this.changed()
  }
  toast(message: string, ms=4000) {
    window.clearTimeout(this.timeout)
    this.notice = message
    if (message) this.timeout = window.setTimeout(() => { this.notice = ''; this.changed() },ms)
    this.changed()
  }
  warn(e: unknown) {
    this.toast(e instanceof Error ? e.message : 'That action could not be completed.', 6000)
  }
  get doc() { return this.editor.doc }
  get issue() {
    if (this.doc!==this.checkedDoc) {
      this.placementWarning=placementProblem(this.doc.parts,undefined,this.doc.space)
      this.gaps=openMounts(this.doc)
      this.checkedDoc=this.doc
    }
    return this.placementWarning
  }
  get floating() {
    if(this.issue) return
    return this.gaps.find(p=>p===this.selected) ?? this.gaps[0]
  }
  get current() { return this.mode === 'watch' && this.take ? this.take.machine : this.siteTools.draft?.doc ?? this.doc }
  takeOrigin(take: Take) { return this.imported.has(take.samples) ? 'imported' : 'simulation' }
  get currentTake() {
    if (!this.take || !this.takeSource) return
    if (this.takeSource===this.doc) return this.take
    // Saving a view or renaming a project changes no physical input.
    if (this.doc.parts===this.takeSource.parts && this.doc.duration===this.takeSource.duration &&
        this.doc.space===this.takeSource.space) return {...this.take,machine:this.doc}
  }
  get canSimulate() { return movers(this.doc)>0 || this.doc.parts.some(wet) || this.doc.parts.some(electrical) }
  get selected() { return this.editor.primary }
  get watching() { return this.mode==='watch' }
  get earlierTake() { return this.watching && !!this.suspended && !this.siteTools.draft }
  get canReview() { return !!this.lastSuccess && this.currentTake?.samples!==this.lastSuccess.samples }
  reviewLastSuccess() {
    if (!this.lastSuccess || !this.canReview || this.busy) return
    this.suspended={take:this.take,source:this.takeSource}
    this.unlock()
    void this.present(this.lastSuccess,false)
  }
  get isShared() { return this.sharedHash.startsWith('#m=') }
  get hasChanges() { return this.editor.hasChanges }
  get grouped() {
    return !!this.selected?.group && this.editor.selected.every(p=>p.group === this.selected?.group)
  }
  private draft() {
    try {
      writeDraft(this.doc,this.hasChanges,this.parts.project,this.protectDraft)
      this.protectDraft=false
      if (this.sharedHash) this.setHash('')
    } catch { this.toast('Autosave unavailable. Export a design file to keep these edits.') }
  }
  private selectOpeningPart() {
    this.editor.select(this.doc.parts.find(p => p.kind==='lever' && this.doc.space==='table')?.id)
  }
  select(id?: string, toggle=false, single=false) {
    this.siteTools.presentation.leave()
    this.editor.select(id,toggle,single)
    this.quick = this.tool==='Select'
    if (id && this.isolated && !this.isolated.includes(id)) this.isolated = undefined
    this.sync()
  }
  change(action: (e: Editor)=>void, reveal = false) {
    if (this.watching || this.busy || this.insert || this.siteTools.draft) return
    const before = this.doc
    const selection=this.editor.ids
    try { action(this.editor) } catch (e) { this.warn(e); return }
    if (before === this.doc) {
      if (selection!==this.editor.ids) this.sync()
      return
    }
    if (this.isolated && this.editor.ids.some(id=>!this.isolated?.includes(id))) this.isolated = undefined
    if (this.isolated && !this.doc.parts.some(p=>this.isolated?.includes(p.id))) this.isolated = undefined
    this.draft()
    this.sync()
    if (reveal) this.stage?.reveal(this.editor.selected)
  }
  startInsert(choice?:Choice) {
    if (!this.ready || this.insert || this.siteTools.draft || this.watching || this.busy || this.panel || !this.stage) return
    this.siteTools.presentation.restore()
    this.stage.tools.cancel()
    this.insertFocus=document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.insert=new Insertion(this.catalog,this.doc,this.selected,this.stage.centre(),this.snap,choice)
    this.stage.beginInsert()
    this.changed()
  }
  refreshInsert(frame=true) {
    this.stage?.previewInsert(frame)
    this.changed()
  }
  finishInsert(place=false) {
    const trial=this.insert
    if (!trial || (place && !trial.ready)) return
    this.insert=undefined
    this.sound.stop()
    this.stage?.endInsert()
    if (place && trial.plan && trial.choice && trial.doc===this.doc) {
      this.parts.expanded=false
      this.inspector=false
      this.addChoice(trial.choice,trial.plan.part)
    }
    const focus=this.insertFocus
    this.insertFocus=undefined
    this.changed()
    requestAnimationFrame(()=>{
      if (this.insert || this.panel || this.watching) return
      const target=!place && focus?.isConnected && focus!==document.body ? focus : this.stage?.canvas
      target?.focus({preventScroll:true})
    })
  }
  audition(choice:Choice) {
    if (this.muted) { this.toast('Unmute sound in Watch to hear a sample.'); return }
    void this.sound.audition(this.catalog.sample(choice)).catch(()=>this.toast('Sound preview unavailable.'))
  }
  browse(expanded=true) {
    this.parts.expanded=expanded
    if (expanded) this.inspector=false
    this.changed()
  }
  addChoice(choice:Choice, placed?:Part, familiar=false) {
    if (!this.catalog.has(choice)) { this.toast('This part is no longer available.'); return }
    const recipe=this.catalog.sample(choice)
    const plan=placed ? {part:placed,problem:insertionIssue(this.doc,placed)} :
      suggest(this.doc,newPart(recipe.kind,this.doc.parts,recipe),this.selected,this.stage?.centre(),this.snap,familiar,!familiar)
    const {part:p,problem}=plan
    if (problem && !placed && !familiar) {this.startInsert(choice);return}
    if (problem) { this.toast(problem+' Try a different surface.');return }
    const before=this.doc
    this.add(p.kind,p)
    if (this.doc!==before) {
      this.parts.remember(familiar ? this.catalog.placedChoice(choice,p) : choice)
      this.stage?.canvas.focus({preventScroll:true})
      this.changed()
    }
  }
  add(kind: Kind, part?: Part) {
    this.isolated = undefined
    this.quick = true
    this.tool = 'Select'
    this.change(e => e.add(kind,part,this.stage?.centre(),this.snap),true)
  }
  modify(p: Part, patch: Partial<Part>, combine?: string) {
    this.change(e=>e.modify(p,patch,combine))
  }
  shift(delta: V3) { this.change(e => e.shift(delta)) }
  drop() {
    if (this.insert) {
      const problem=this.insert.drop()
      if (problem) this.toast(problem,2200)
      else this.refreshInsert()
      return
    }
    if (this.stage?.tools.lowerDrag()) return
    this.change(e=>this.toast(landingMessage(e.drop()),2200),true)
  }
  setTool(tool: Tool) {
    this.tool = tool
    this.quick = tool==='Select'
    this.stage?.clearMeasure()
    this.sync()
  }
  setInspector(show = !this.inspector) {
    if (show) this.parts.expanded=false
    this.inspector = show
    if (!show) this.quick = false
    this.sync()
  }
  panelTo(panel: Panel,kit='') {
    if(this.panel==='keepDirection'&&panel!=='keepDirection')this.studio.cancelLeave()
    if(this.panel==='directionReview'&&panel!=='directionReview') {
      this.panel=null
      this.siteTools.director.clear()
    }
    if(panel!=='exportReview')this.siteTools.pendingExport=undefined
    this.selectedKit=kit
    this.panel = panel
    this.changed()
  }
  async showLibrary() {
    this.libraryError = ''
    this.panelTo('open')
    try { this.library = await listEntries() }
    catch { this.libraryError = 'Browser storage is unavailable. You can still open a file.' }
    this.changed()
  }
  async save(name: string, asTake: boolean) {
    try {
      name = name.trim().slice(0,80)
      if (!name) return
      if (asTake) {
        if (!this.take) return
        await saveEntry(name,this.take)
      } else {
        const original = this.doc
        const doc = original.name===name ? original : {...original,name}
        const entry=await saveEntry(name,doc)
        if (this.doc!==original) return
        if (doc!==original) this.change(e => e.commit(doc))
        if (this.doc===doc) {
          this.parts.useProject(entry.id,true)
          this.editor.markSaved()
          this.draft()
        }
      }
      this.panelTo(null)
      this.toast(asTake ? 'Take saved in your library.' : 'Design saved in your library.')
    } catch { this.toast('Storage unavailable or full. Export a file instead.') }
  }
  async share() {
    this.siteTools.presentation.restore(false,false)
    this.link = ''
    this.panelTo('share')
    try { this.link = await designLink(this.current,location.href) }
    catch { this.link = 'file' }
    this.changed()
  }
  async openEntry(entry: Entry) {
    try { this.requestOpen(await readEntry(entry),'',entry.id) }
    catch (e) { this.warn(e) }
  }
  newDesign(space: Machine['space']) {
    this.requestOpen({version:1,name:space==='room'?'Untitled room':'Untitled machine',parts:[],views:[],duration:space==='room'?24:6,space})
  }
  example(key:Example) { this.requestOpen(examples[key](),'',key) }
  requestOpen(value: Machine | Take, hash='', project?:string) {
    if(this.studio.protect(()=>this.requestOpen(value,hash,project)))return
    const load = () => {
      try { this.load(value,hash,project) } catch (e) { this.warn(e) }
    }
    if (this.insert) this.finishInsert()
    if (!this.hasChanges) { load(); return }
    this.pendingOpen = load
    this.panelTo('replace')
  }
  async replace(keep: boolean) {
    if (keep) {
      try {
        const entry=await saveEntry(this.doc.name, this.doc)
        this.parts.useProject(entry.id,true)
      }
      catch { this.toast('Could not save your design. Export it first.'); return }
    }
    this.pendingOpen?.()
    this.pendingOpen = undefined
  }
  private load(value: Machine | Take, hash: string, project?:string) {
    const take = 'samples' in value ? value : undefined
    const doc = machineFrom(take ? take.machine : value)
    this.siteTools.stop()
    if (take) this.imported.add(take.samples)
    this.abort()
    this.sound.stop()
    this.clock.reset()
    this.studio.reset()
    this.editor = new Editor(doc)
    this.parts.useProject(project ?? uid())
    this.mode = 'build'
    this.inspector = false
    this.isolated = undefined
    this.quick = true
    this.grid = false
    this.tool = 'Select'
    this.selectOpeningPart()
    this.take = this.takeSource = this.lastSuccess = this.suspended = undefined
    this.panel = null
    if (hash) this.setHash(hash)
    else this.draft()
    this.sync()
    this.stage?.resetView()
    if (take) void this.present(take,false)
  }
  abort() {
    this.studio.cancel()
    this.runId++
    this.recorder.cancel()
    this.exporting?.abort()
    this.simulation?.abort()
    this.simulation = undefined
    this.busy = ''
    this.changed()
  }
  cancelBusy() {
    if(this.siteTools.director.running){this.siteTools.director.cancel();return}
    if(this.studio.planning){this.abort();return}
    if (this.exporting) {
      this.exporting.abort()
      this.busy='Canceling film…'
      this.changed()
    } else if (this.watching && this.frames.length) this.abort()
    else if (this.watching) this.build()
    else this.abort()
  }
  async film(local=false,approved?:PreparedExport) {
    if (!this.take || !this.watching || this.recording || this.busy || !this.stage || this.siteTools.draft) return
    if(approved&&(approved!==this.siteTools.pendingExport||this.panel!=='exportReview'||!this.siteTools.enabled||
      (approved.direction && this.studio.revision!==approved.studioRevision)||
      this.siteTools.level!=='prepare'||approved.takeId!==this.siteTools.recording()?.takeId||local!==(approved.format==='rgfilm')))return
    this.siteTools.pendingExport=undefined
    this.siteTools.presentation.restore(false,false)
    this.stop()
    this.panel=null
    const exportJob=this.exporting=new AbortController()
    const progress=(label:string)=>{ this.busy=label; this.changed() }
    progress('Preparing film…')
    try {
      await this.stage.exportFilm(this.take,exportJob.signal,progress,local,approved)
      this.toast(local ? 'Local film script downloaded.' : 'Film downloaded.')
    } catch (e) {
      if (!exportJob.signal.aborted) this.warn(e)
    } finally {
      this.exporting=undefined
      this.busy=''
      this.changed()
    }
  }
  private unlock() {
    void this.sound.unlock().catch(()=>this.toast('Sound unavailable. Playback can continue silently.'))
  }
  run(autoplay=true,direct=false) {
    if (this.busy || !this.ready || this.watching || this.insert || this.siteTools.draft) return
    if (!this.canSimulate) { this.toast('Add a moving part such as a marble or pendulum to run.'); return }
    const issue = this.issue
    if (issue) { this.toast(issue+' Adjust the parts before running.'); return }
    this.unlock()
    this.panel = null
    if (!autoplay && this.currentTake) { void this.present(this.currentTake,false,direct); return }
    if(this.studio.protect(()=>this.run(autoplay,direct)))return
    const id = ++this.runId
    this.busy = 'Simulating…'
    this.changed()
    const task=this.simulation=new AbortController()
    void runSimulation(this.doc,task.signal).then(take=>{
      if (id!==this.runId) return
      this.simulation=undefined
      this.busy=''
      void this.present(take,autoplay,direct)
    },error=>{
      if (id!==this.runId) return
      this.abort()
      this.warn(error)
    })
  }
  previewDraft(autoplay=true) {
    const draft=this.siteTools.draft
    if (!draft?.current || draft.running || this.watching || this.busy) return
    this.suspended={take:this.take,source:this.takeSource}
    if(autoplay)this.unlock()
    return this.present(draft.current.take,autoplay)
  }
  acceptDraft() {
    const draft=this.siteTools.draft
    if (!draft?.proposed || !draft.current || draft.running || draft.stale || this.busy ||
        this.watching || this.insert || this.panel) return
    if(this.studio.protect(()=>this.acceptDraft()))return
    this.siteTools.draft=undefined
    this.isolated=undefined
    this.change(e=>e.commit(draft.doc,[]))
    if (this.doc!==draft.doc) { this.siteTools.draft=draft; this.sync(); return }
    this.take=draft.current.take
    this.takeSource=this.doc
    this.stage?.resetView()
    this.toast('Machine accepted. Undo restores the previous design.')
  }
  async present(take: Take, autoplay: boolean, direct=false) {
    this.siteTools.presentation.leave()
    const id = ++this.runId
    this.mode = 'watch'
    this.camera = 'Director'
    this.take = take
    if (!this.suspended) {
      this.takeSource = this.doc
      if (take.hits.some(h=>h.type==='bell'||h.type==='chime'||h.type==='signal')) this.lastSuccess=take
    }
    this.frames = []
    this.clock.reset(take)
    this.studio.reset(take)
    this.busy = 'Framing shots…'
    this.panel = null
    this.stage?.clearMeasure()
    this.sync()
    try {
      const frames = await this.stage?.prepare(take)
      if (id!==this.runId) return
      this.frames = frames ?? []
      // Changing studios replaces the shadow maps, scenery and filmstrip.
      // Composite the release frame before starting either of the clocks.
      const cold = this.preparedSpace!==take.machine.space
      if (cold || autoplay) {
        this.changed()
        for (let i=0;i<(cold ? 4 : 2);i++) {
          await new Promise(resolve=>requestAnimationFrame(resolve))
          if (id!==this.runId) return
        }
        this.preparedSpace=take.machine.space
      }
      this.busy = ''
      if(direct)await this.studio.enter()
      else if(autoplay&&!this.siteTools.draft&&!this.studio.enabled)await this.studio.watch('One Take')
      if(id!==this.runId)return
      if (autoplay && !document.hidden) this.play()
      else this.sync()
    } catch (e) { this.build(); this.warn(e) }
  }
  build() {
    this.siteTools.director.clear()
    this.siteTools.presentation.leave()
    this.abort()
    this.stop()
    this.mode = 'build'
    if(this.suspended) {
      this.take=this.suspended.take
      this.takeSource=this.suspended.source
      this.suspended=undefined
    }
    this.clock.reset()
    this.studio.reset()
    this.panel = null
    this.sync()
  }
  play() {
    if (!this.take || this.busy || !this.watching) return
    this.unlock()
    const loop=this.studio.loop
    if(loop&&(this.clock.time()<loop.start || this.clock.time()>=loop.end))this.clock.seek(loop.start)
    this.clock.play()
    this.sound.play(this.take,this.clock.time(),this.clock.speed,this.studio.plan?.timing)
    this.sync()
  }
  stop() {
    this.recorder.finish()
    this.clock.pause()
    this.sound.stop()
    this.sync()
  }
  toggle() {
    if (!this.watching) this.run()
    else if (this.clock.playing) this.stop()
    else this.play()
  }
  seekTake(t:number){this.seek(this.studio.enabled?filmAt(this.studio.plan.timing,t):t)}
  seek(time: number) {
    if (this.recording || this.busy) return
    const range=this.siteTools.presentation.range
    if(range&&(time<range.start||time>range.end))this.siteTools.presentation.range=undefined
    this.clock.seek(time)
    if (this.clock.playing && this.take) this.sound.play(this.take,time,this.clock.speed,this.studio.plan?.timing)
    this.sync()
  }
  rate(speed: number) {
    if (this.recording) return
    this.clock.rate(speed)
    if (this.clock.playing && this.take) this.sound.play(this.take,this.clock.time(),speed,this.studio.plan?.timing)
    this.changed()
  }
  mute() {
    this.muted = !this.muted
    this.sound.setMuted(this.muted)
    this.changed()
  }
  async record() {
    if (this.recording) { this.stop(); return }
    if (this.busy || !this.take || !this.stage) return
    this.siteTools.presentation.restore(false,false)
    this.stop()
    this.seek(0)
    this.stage.renderForCapture()
    const id=++this.runId
    this.busy='Preparing recording…'
    this.changed()
    try {
      await this.sound.unlock()
      if(id!==this.runId) return
      await this.recorder.begin(this.stage.canvas,this.sound.stream(), this.take.machine.name, error => {
        this.recording = false
        if(id!==this.runId) return
        this.toast(error || 'Recording downloaded.')
      })
      if (id!==this.runId) { this.recorder.finish(); return }
      this.busy=''
      this.recording = true
      this.play()
    } catch (e) {
      if (id===this.runId) { this.busy=''; this.warn(e) }
    }
  }
  dispose() {
    this.siteTools.stop()
    this.abort()
    this.recorder.finish()
    this.sound.dispose()
    window.clearTimeout(this.timeout)
    this.listeners.clear()
  }
}
